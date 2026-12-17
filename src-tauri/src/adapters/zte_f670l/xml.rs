use std::collections::{HashMap, HashSet};
use std::fmt;

use quick_xml::Reader;
use quick_xml::events::Event;

use crate::error::RouterError;
use crate::models::{
    BandSteeringConfig, ConnectedDevice, DeviceInterface, LanPortStatus, NearbyWifiNetwork,
    ParentalControlAction, ParentalControlRule, PortForwardingProtocol, PortForwardingRule,
    RouterInfo, WanConnectionStatus, WifiBand, WifiNetwork, WifiRadioSchedule, WifiRadioState,
    WlanMacFilterMode, WlanMacFilterPolicy, WlanMacFilterRule,
};

use super::crypto;

type InstanceMap = HashMap<String, String>;

/// Parsed representation of a ZTE F670L `<ajax_response_xml_root>` XML payload.
///
/// Security invariant: Custom `Debug` implementation omits raw `ParaValue` contents
/// and `root_text` so secrets (`KeyPassphrase`, `login_token`, `_sessionTOKEN`) are
/// never printed in logs or panic traces.
#[derive(Default)]
struct ZteXmlDocument {
    error_str: Option<String>,
    objects: HashMap<String, Vec<InstanceMap>>,
    encoded_fields: HashSet<String>,
    root_text: String,
}

impl fmt::Debug for ZteXmlDocument {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        let object_counts: HashMap<&str, usize> = self
            .objects
            .iter()
            .map(|(k, v)| (k.as_str(), v.len()))
            .collect();
        f.debug_struct("ZteXmlDocument")
            .field("error_str", &self.error_str)
            .field("object_counts", &object_counts)
            .field("encoded_fields", &self.encoded_fields)
            .field("has_root_text", &!self.root_text.trim().is_empty())
            .finish()
    }
}

impl ZteXmlDocument {
    fn instances(&self, object_name: &str) -> &[InstanceMap] {
        self.objects
            .get(object_name)
            .map(Vec::as_slice)
            .unwrap_or(&[])
    }
}

/// Core generic parser for ZTE F670L `<OBJ_*><Instance><ParaName>...</ParaName><ParaValue>...</ParaValue></Instance></OBJ_*>` XML.
///
/// Reused by every endpoint parser so XML traversal, entity unescaping, and error extraction live in one place.
fn parse_zte_xml(xml: &str) -> Result<ZteXmlDocument, RouterError> {
    let mut reader = Reader::from_str(xml);
    reader.config_mut().trim_text(false);

    let mut doc = ZteXmlDocument::default();
    let mut depth: usize = 0;

    let mut current_object: Option<String> = None;
    let mut current_instance: Option<InstanceMap> = None;
    let mut pending_para_name: Option<String> = None;

    let mut active_leaf: Option<LeafKind> = None;
    let mut text_buf = String::new();

    loop {
        match reader.read_event() {
            Ok(Event::Start(e)) => {
                depth += 1;
                let tag = decode_tag_name(e.name().as_ref())?;
                text_buf.clear();

                match depth {
                    2 => match tag.as_str() {
                        "IF_ERRORSTR" => active_leaf = Some(LeafKind::ErrorStr),
                        "encode" => active_leaf = Some(LeafKind::Encode),
                        _ if tag.starts_with("OBJ_") || tag.starts_with("ID_") => {
                            current_object = Some(tag);
                        }
                        _ => {}
                    },
                    3 if current_object.is_some() && tag == "Instance" => {
                        current_instance = Some(HashMap::new());
                        pending_para_name = None;
                    }
                    4 if current_instance.is_some() => match tag.as_str() {
                        "ParaName" => active_leaf = Some(LeafKind::ParaName),
                        "ParaValue" => active_leaf = Some(LeafKind::ParaValue),
                        _ => {}
                    },
                    _ => {}
                }
            }
            Ok(Event::Empty(e)) => {
                let tag = decode_tag_name(e.name().as_ref())?;
                if depth == 3
                    && tag == "ParaValue"
                    && let (Some(inst), Some(name)) =
                        (current_instance.as_mut(), pending_para_name.take())
                {
                    inst.insert(name, String::new());
                } else if depth == 2
                    && tag == "Instance"
                    && let Some(obj_name) = current_object.as_ref()
                {
                    doc.objects
                        .entry(obj_name.clone())
                        .or_default()
                        .push(HashMap::new());
                }
            }
            Ok(Event::Text(e)) => {
                let unescaped = e
                    .unescape()
                    .map_err(|_| RouterError::ParseError("Invalid XML character entity.".into()))?;
                if active_leaf.is_some() {
                    text_buf.push_str(&unescaped);
                } else if depth == 1 {
                    doc.root_text.push_str(&unescaped);
                }
            }
            Ok(Event::CData(e)) => {
                let text = String::from_utf8_lossy(e.as_ref());
                if active_leaf.is_some() {
                    text_buf.push_str(&text);
                } else if depth == 1 {
                    doc.root_text.push_str(&text);
                }
            }
            Ok(Event::End(e)) => {
                let tag = decode_tag_name(e.name().as_ref())?;
                match depth {
                    4 => {
                        if let Some(leaf) = active_leaf.take() {
                            match leaf {
                                LeafKind::ParaName => {
                                    pending_para_name = Some(std::mem::take(&mut text_buf));
                                }
                                LeafKind::ParaValue => {
                                    if let (Some(inst), Some(name)) =
                                        (current_instance.as_mut(), pending_para_name.take())
                                    {
                                        inst.insert(name, std::mem::take(&mut text_buf));
                                    } else {
                                        text_buf.clear();
                                    }
                                }
                                _ => text_buf.clear(),
                            }
                        }
                    }
                    3 => {
                        if tag == "Instance" {
                            if let (Some(obj_name), Some(inst)) =
                                (current_object.as_ref(), current_instance.take())
                            {
                                doc.objects.entry(obj_name.clone()).or_default().push(inst);
                            }
                            pending_para_name = None;
                        }
                    }
                    2 => {
                        if let Some(leaf) = active_leaf.take() {
                            match leaf {
                                LeafKind::ErrorStr => {
                                    doc.error_str = Some(text_buf.trim().to_string());
                                    text_buf.clear();
                                }
                                LeafKind::Encode => {
                                    for part in text_buf.split(',') {
                                        let field = part.trim();
                                        if !field.is_empty() {
                                            doc.encoded_fields.insert(field.to_string());
                                        }
                                    }
                                    text_buf.clear();
                                }
                                _ => text_buf.clear(),
                            }
                        } else if current_object.as_deref() == Some(tag.as_str()) {
                            current_object = None;
                        }
                    }
                    _ => {}
                }
                depth = depth.saturating_sub(1);
            }
            Ok(Event::Eof) => break,
            Err(_) => {
                return Err(RouterError::ParseError(
                    "Malformed XML returned by router.".into(),
                ));
            }
            _ => {}
        }
    }

    Ok(doc)
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum LeafKind {
    ErrorStr,
    Encode,
    ParaName,
    ParaValue,
}

fn decode_tag_name(raw: &[u8]) -> Result<String, RouterError> {
    std::str::from_utf8(raw)
        .map(str::to_string)
        .map_err(|_| RouterError::ParseError("Invalid UTF-8 XML tag name.".into()))
}

fn check_doc_error(doc: &ZteXmlDocument) -> Result<(), RouterError> {
    if let Some(err_str) = doc.error_str.as_deref() {
        if err_str.eq_ignore_ascii_case("SessionTimeout") {
            return Err(RouterError::SessionExpired);
        }
        if !err_str.is_empty() && !err_str.eq_ignore_ascii_case("SUCC") {
            return Err(RouterError::ParseError(format!(
                "Router returned error status: {err_str}"
            )));
        }
    }
    Ok(())
}

fn non_empty(inst: &InstanceMap, key: &str) -> Option<String> {
    inst.get(key)
        .map(|s| s.trim())
        .filter(|s| !s.is_empty())
        .map(str::to_string)
}

fn parse_opt<T: std::str::FromStr>(inst: &InstanceMap, key: &str) -> Option<T> {
    inst.get(key)?.trim().parse::<T>().ok()
}

fn parse_ap_index(ap_ref: &str) -> Option<u8> {
    let ap_segment = ap_ref.split('.').find(|seg| seg.starts_with("AP"))?;
    ap_segment.strip_prefix("AP")?.parse::<u8>().ok()
}

fn parse_rate_mbps(raw: Option<&String>) -> Option<u32> {
    let value: u32 = raw?.trim().parse().ok()?;
    if value == 0 {
        return None;
    }
    if value >= 1000 {
        Some(value / 1000)
    } else {
        Some(value)
    }
}

fn format_security_mode(inst: &InstanceMap) -> String {
    let beacon = inst.get("BeaconType").map(String::as_str).unwrap_or("None");
    let wpa_enc = inst.get("WPAEncryptType").map(String::as_str).unwrap_or("");
    let i11_enc = inst.get("11iEncryptType").map(String::as_str).unwrap_or("");
    let wep_auth = inst.get("WEPAuthMode").map(String::as_str).unwrap_or("");

    match beacon {
        "None" | "" => "Open".into(),
        "Basic" => {
            if wep_auth == "SharedAuthentication" {
                "WEP-Shared".into()
            } else {
                "WEP".into()
            }
        }
        "WPA" => match wpa_enc {
            "AESEncryption" => "WPA-PSK-AES".into(),
            "TKIPEncryption" => "WPA-PSK-TKIP".into(),
            "TKIPandAESEncryption" => "WPA-PSK-TKIP/AES".into(),
            _ => "WPA-PSK".into(),
        },
        "11i" => match i11_enc {
            "AESEncryption" => "WPA2-PSK-AES".into(),
            "TKIPEncryption" => "WPA2-PSK-TKIP".into(),
            "TKIPandAESEncryption" => "WPA2-PSK-TKIP/AES".into(),
            _ => "WPA2-PSK".into(),
        },
        "WPAand11i" => match i11_enc {
            "AESEncryption" => "WPA/WPA2-PSK-AES".into(),
            "TKIPEncryption" => "WPA/WPA2-PSK-TKIP".into(),
            "TKIPandAESEncryption" => "WPA/WPA2-PSK-TKIP/AES".into(),
            _ => "WPA/WPA2-PSK".into(),
        },
        "WPA3" => "WPA3-SAE".into(),
        "11iandWPA3" => "WPA2/WPA3-SAE".into(),
        "WPAand11iandWPA3" => "WPA/WPA2/WPA3-PSK/SAE".into(),
        other => other.to_string(),
    }
}

/// Parses the one-time numeric challenge token from `/?_type=loginData&_tag=login_token`.
pub(super) fn parse_login_token(xml: &str) -> Result<String, RouterError> {
    let doc = parse_zte_xml(xml)?;
    check_doc_error(&doc)?;
    let token = doc.root_text.trim();
    if token.is_empty() {
        return Err(RouterError::ParseError(
            "Missing login token in router response.".into(),
        ));
    }
    Ok(token.to_string())
}

/// Returns `true` when the router XML or JSON response reports `SessionTimeout`.
pub(super) fn is_session_timeout(body: &str) -> bool {
    let trimmed = body.trim_start();
    if trimmed.starts_with('{') {
        return serde_json::from_str::<serde_json::Value>(trimmed)
            .ok()
            .and_then(|v| {
                v.get("IF_ERRORSTR")
                    .and_then(|s| s.as_str())
                    .map(str::to_string)
            })
            .is_some_and(|s| s.eq_ignore_ascii_case("SessionTimeout"));
    }

    parse_zte_xml(body)
        .ok()
        .and_then(|doc| doc.error_str)
        .is_some_and(|s| s.eq_ignore_ascii_case("SessionTimeout"))
}

/// Returns `true` when the XML response includes `<encode>{field_name}</encode>`.
pub(super) fn is_field_encoded(xml: &str, field_name: &str) -> bool {
    parse_zte_xml(xml)
        .ok()
        .is_some_and(|doc| doc.encoded_fields.contains(field_name))
}

/// Validates `<IF_ERRORSTR>` in any ZTE XML response (or `IF_ERRORSTR` in JSON endpoints such as
/// `isolation_model.lua`), returning `SessionExpired` on timeout or `ParseError` on any non-`SUCC` error status.
pub(super) fn check_xml_error(body: &str) -> Result<(), RouterError> {
    let trimmed = body.trim_start();
    if trimmed.starts_with('{') {
        let val: serde_json::Value = serde_json::from_str(trimmed)
            .map_err(|_| RouterError::ParseError("Malformed JSON returned by router.".into()))?;
        if let Some(err_str) = val.get("IF_ERRORSTR").and_then(serde_json::Value::as_str) {
            if err_str.eq_ignore_ascii_case("SessionTimeout") {
                return Err(RouterError::SessionExpired);
            }
            if !err_str.is_empty() && !err_str.eq_ignore_ascii_case("SUCC") {
                return Err(RouterError::ParseError(format!(
                    "Router returned error status: {err_str}"
                )));
            }
        }
        return Ok(());
    }

    let doc = parse_zte_xml(body)?;
    check_doc_error(&doc)
}

/// Parses wired LAN clients from `accessdev_landevs_lua.lua` (`OBJ_ACCESSDEV_ID`).
pub(super) fn parse_lan_devices(xml: &str) -> Result<Vec<ConnectedDevice>, RouterError> {
    let doc = parse_zte_xml(xml)?;
    check_doc_error(&doc)?;

    let mut devices = Vec::new();
    for inst in doc.instances("OBJ_ACCESSDEV_ID") {
        let mac = non_empty(inst, "MACAddress")
            .map(|m| m.to_ascii_uppercase())
            .unwrap_or_default();
        let ip = non_empty(inst, "IPAddress").unwrap_or_default();
        if mac.is_empty() && ip.is_empty() {
            continue;
        }

        let id = if !mac.is_empty() {
            mac.clone()
        } else {
            ip.clone()
        };

        devices.push(ConnectedDevice {
            id,
            hostname: non_empty(inst, "HostName").unwrap_or_else(|| "Unknown Device".into()),
            ip_address: ip,
            ipv6_address: non_empty(inst, "IPV6Address"),
            mac_address: mac,
            interface: DeviceInterface::Lan,
            ssid_index: None,
            ssid_name: None,
            lan_port: non_empty(inst, "AliasName"),
            active: true,
            signal_strength: None,
            tx_rate_mbps: None,
            rx_rate_mbps: None,
            current_mode: None,
            channel_width: None,
            snr: None,
            noise: None,
            mcs: None,
            connect_time: None,
            link_time_seconds: None,
            rx_bytes: None,
            tx_bytes: None,
            rx_packets: None,
            tx_packets: None,
        });
    }

    Ok(devices)
}

/// Parses wireless clients from `wlan_client_stat_lua.lua` (`OBJ_WLAN_AD_ID` + `OBJ_WLANAP_ID`).
///
/// Maps `DEV.WIFI.AP1..4` to `DeviceInterface::Wifi24g` and `DEV.WIFI.AP5..8` to `DeviceInterface::Wifi5g`.
pub(super) fn parse_wlan_clients(xml: &str) -> Result<Vec<ConnectedDevice>, RouterError> {
    let doc = parse_zte_xml(xml)?;
    check_doc_error(&doc)?;

    let ap_essids: HashMap<&str, &str> = doc
        .instances("OBJ_WLANAP_ID")
        .iter()
        .filter_map(|inst| {
            let inst_id = inst.get("_InstID")?.trim();
            let essid = inst.get("ESSID")?.trim();
            if inst_id.is_empty() || essid.is_empty() {
                None
            } else {
                Some((inst_id, essid))
            }
        })
        .collect();

    let mut devices = Vec::new();
    for inst in doc.instances("OBJ_WLAN_AD_ID") {
        let mac = non_empty(inst, "MACAddress")
            .map(|m| m.to_ascii_uppercase())
            .unwrap_or_default();
        let ip = non_empty(inst, "IPAddress").unwrap_or_default();
        if mac.is_empty() && ip.is_empty() {
            continue;
        }

        let ap_ref = non_empty(inst, "AliasName")
            .or_else(|| {
                inst.get("_InstID")
                    .and_then(|id| id.rsplit_once('.').map(|(prefix, _)| prefix.to_string()))
            })
            .unwrap_or_default();

        let ssid_index = parse_ap_index(&ap_ref);
        let interface = match ssid_index {
            Some(5..=8) => DeviceInterface::Wifi5g,
            _ => DeviceInterface::Wifi24g,
        };
        let ssid_name = ap_essids.get(ap_ref.as_str()).map(|s| (*s).to_string());

        let signal_strength = inst.get("RSSI").and_then(|s| s.trim().parse::<i32>().ok());

        let id = if !mac.is_empty() {
            mac.clone()
        } else {
            ip.clone()
        };

        devices.push(ConnectedDevice {
            id,
            hostname: non_empty(inst, "HostName").unwrap_or_else(|| "Unknown Device".into()),
            ip_address: ip,
            ipv6_address: non_empty(inst, "IPV6Address"),
            mac_address: mac,
            interface,
            ssid_index,
            ssid_name,
            lan_port: None,
            active: true,
            signal_strength,
            tx_rate_mbps: parse_rate_mbps(inst.get("TxRate")),
            rx_rate_mbps: parse_rate_mbps(inst.get("RxRate")),
            current_mode: non_empty(inst, "CurrentMode"),
            channel_width: non_empty(inst, "BAND"),
            snr: parse_opt::<i32>(inst, "SNR"),
            noise: parse_opt::<i32>(inst, "NOISE"),
            mcs: parse_opt::<u16>(inst, "MCS"),
            connect_time: non_empty(inst, "ConnectTime"),
            link_time_seconds: parse_opt::<u64>(inst, "LinkTime"),
            rx_bytes: parse_opt::<u64>(inst, "RXBytes"),
            tx_bytes: parse_opt::<u64>(inst, "TXBytes"),
            rx_packets: parse_opt::<u64>(inst, "RXPackets"),
            tx_packets: parse_opt::<u64>(inst, "TXPackets"),
        });
    }

    Ok(devices)
}

/// Parses Wi-Fi SSID slots from `wlan_wlansssidconf_lua.lua`
/// (`OBJ_WLANAP_ID` + `OBJ_WLANSETTING_ID` + `OBJ_WLANPSK_ID`), using the active
/// `_sessionTmpToken` to decode `<encode>KeyPassphrase</encode>` fields via ZTE's exact
/// `getDecodeValue` algorithm (AES-256-CBC ZeroPadding with `SHA256(token)` and
/// `SHA256(reverse(token))[..16]`).
///
/// Maps `DEV.WIFI.RD1` -> `WifiBand::Band24g` and `DEV.WIFI.RD2` -> `WifiBand::Band5g`.
/// Gracefully falls back to standard Base64 UTF-8 ASCII decoding (for older firmware variants)
/// and finally to raw plaintext if the passphrase is already unencoded.
pub(super) fn parse_wifi_networks_with_token(
    xml: &str,
    session_token: Option<&str>,
) -> Result<Vec<WifiNetwork>, RouterError> {
    let doc = parse_zte_xml(xml)?;
    check_doc_error(&doc)?;

    let passphrase_encoded = doc.encoded_fields.contains("KeyPassphrase");
    let radio_bands = radio_band_map(&doc);

    let psk_by_ap: HashMap<&str, (&str, Option<String>)> = doc
        .instances("OBJ_WLANPSK_ID")
        .iter()
        .filter_map(|inst| {
            let psk_id = inst.get("_InstID")?.trim();
            let (ap_id, _) = psk_id.rsplit_once('.')?;
            let passphrase = inst
                .get("KeyPassphrase")
                .map(String::as_str)
                .filter(|p| !p.is_empty())
                .map(|raw| decode_passphrase_field(raw, passphrase_encoded, session_token));
            Some((ap_id, (psk_id, passphrase)))
        })
        .collect();

    let mut networks = Vec::new();
    for inst in doc.instances("OBJ_WLANAP_ID") {
        let Some(id) = non_empty(inst, "_InstID") else {
            continue;
        };

        let wlan_view = inst.get("WLANViewName").map(|s| s.trim()).unwrap_or("");
        let band = radio_bands.get(wlan_view).copied().unwrap_or_else(|| {
            if wlan_view == "DEV.WIFI.RD2" || matches!(parse_ap_index(&id), Some(5..=8)) {
                WifiBand::Band5g
            } else {
                WifiBand::Band24g
            }
        });

        let (psk_id, password) = psk_by_ap
            .get(id.as_str())
            .map(|(pid, pass)| (Some((*pid).to_string()), pass.clone()))
            .unwrap_or((None, None));

        let vap_isolation_enabled = non_empty(inst, "VapIsolationEnable").map(|v| v == "1");
        let max_clients = parse_opt::<u16>(inst, "MaxUserNum").filter(|&n| n > 0);

        networks.push(WifiNetwork {
            id,
            psk_id,
            alias: non_empty(inst, "Alias"),
            band,
            ssid: inst.get("ESSID").cloned().unwrap_or_default(),
            enabled: inst.get("Enable").map(String::as_str) == Some("1"),
            security_mode: format_security_mode(inst),
            password,
            hidden: inst.get("ESSIDHideEnable").map(String::as_str) == Some("1"),
            vap_isolation_enabled,
            max_clients,
        });
    }

    Ok(networks)
}

fn decode_passphrase_field(raw: &str, encoded: bool, session_token: Option<&str>) -> String {
    if !encoded {
        return raw.to_string();
    }

    if let Some(token) = session_token
        && let Some(decoded) = crypto::decode_get_value(raw, token)
    {
        return decoded;
    }

    if let Some(decoded) = crypto::try_decode_base64_ascii(raw) {
        return decoded;
    }

    raw.to_string()
}

/// Parses MAC-based parental control rules from `firewall_parentctrl_lua.lua`
/// (`<OBJ_PARENT_CONTROL_ID>`).
pub(super) fn parse_parental_controls(xml: &str) -> Result<Vec<ParentalControlRule>, RouterError> {
    let doc = parse_zte_xml(xml)?;
    check_doc_error(&doc)?;

    let mut rules = Vec::new();
    for inst in doc.instances("OBJ_PARENT_CONTROL_ID") {
        let Some(id) = non_empty(inst, "_InstID") else {
            continue;
        };

        let mac_address = non_empty(inst, "ChildId")
            .or_else(|| non_empty(inst, "MACAddress"))
            .map(|m| m.to_ascii_uppercase())
            .unwrap_or_default();
        if mac_address.is_empty() {
            continue;
        }

        let name = non_empty(inst, "Name").unwrap_or_else(|| "Unnamed Rule".into());
        let enabled = inst.get("Enable").map(|s| s.trim()) == Some("1");
        let days_mask = inst
            .get("Week")
            .and_then(|v| v.trim().parse::<u8>().ok())
            .map(|v| v & 0b0111_1111)
            .filter(|&v| v > 0)
            .unwrap_or(127);

        let start_h = parse_bounded_u8(inst.get("StartHour"), 23).unwrap_or(0);
        let start_m = parse_bounded_u8(inst.get("StartMin"), 59).unwrap_or(0);
        let end_h = parse_bounded_u8(inst.get("EndHour"), 23).unwrap_or(23);
        let end_m = parse_bounded_u8(inst.get("EndMin"), 59).unwrap_or(59);

        let action = match inst.get("FilterMode").map(|s| s.trim()) {
            Some("BlackList") => ParentalControlAction::UrlBlacklist,
            Some("WhiteList") => ParentalControlAction::UrlWhitelist,
            _ => ParentalControlAction::BlockInternet,
        };

        rules.push(ParentalControlRule {
            id,
            name,
            mac_address,
            enabled,
            days_mask,
            start_time: format!("{start_h:02}:{start_m:02}"),
            end_time: format!("{end_h:02}:{end_m:02}"),
            action,
        });
    }

    Ok(rules)
}

fn parse_bounded_u8(raw: Option<&String>, max: u8) -> Option<u8> {
    raw?.trim().parse::<u8>().ok().filter(|&v| v <= max)
}

/// Parses router hardware/firmware metadata and uptime seconds from `devmgr_statusmgr_lua.lua`.
pub(super) fn parse_router_status(
    xml: &str,
    gateway_url: &str,
) -> Result<(RouterInfo, Option<u64>), RouterError> {
    let doc = parse_zte_xml(xml)?;
    check_doc_error(&doc)?;

    let dev_info = doc.instances("OBJ_DEVINFO_ID").first();
    let model = dev_info
        .and_then(|inst| non_empty(inst, "ModelName"))
        .unwrap_or_else(|| "ZTE F670L".into());
    let firmware_version = dev_info.and_then(|inst| non_empty(inst, "SoftwareVer"));
    let hardware_version = dev_info.and_then(|inst| non_empty(inst, "HardwareVer"));

    let serial_number = dev_info.and_then(|inst| {
        let sn = non_empty(inst, "SerialNumber")?;
        match non_empty(inst, "ManuFacturerOui") {
            Some(oui) if !sn.starts_with(&oui) => Some(format!("{oui}-{sn}")),
            _ => Some(sn),
        }
    });

    let uptime_seconds = extract_uptime_seconds(&doc);

    Ok((
        RouterInfo {
            model,
            gateway_url: gateway_url.to_string(),
            firmware_version,
            hardware_version,
            serial_number,
        },
        uptime_seconds,
    ))
}

/// Tuple of `(uptime_seconds, cpu_usage_percent, memory_usage_percent)` parsed from `devmgr_statusmgr_lua.lua`.
pub(super) type RouterMetrics = (Option<u64>, Option<u8>, Option<u8>);

/// Parses `(uptime_seconds, cpu_usage_percent, memory_usage_percent)` from `devmgr_statusmgr_lua.lua`.
pub(super) fn parse_router_metrics(xml: &str) -> Result<RouterMetrics, RouterError> {
    let doc = parse_zte_xml(xml)?;
    check_doc_error(&doc)?;

    let uptime_seconds = extract_uptime_seconds(&doc);

    let (cpu_usage, mem_usage) = if let Some(inst) = doc.instances("OBJ_CPUMEMUSAGE_ID").first() {
        let mut cpu_samples = Vec::new();
        for (key, val) in inst {
            if key.starts_with("CpuUsage")
                && let Ok(parsed) = val.trim().trim_end_matches('%').parse::<u16>()
            {
                cpu_samples.push(parsed.min(100));
            }
        }
        let cpu = if cpu_samples.is_empty() {
            None
        } else {
            let sum: u32 = cpu_samples.iter().map(|&v| u32::from(v)).sum();
            Some((sum / cpu_samples.len() as u32) as u8)
        };
        let mem = inst
            .get("MemUsage")
            .and_then(|v| v.trim().trim_end_matches('%').parse::<u8>().ok())
            .map(|v| v.min(100));
        (cpu, mem)
    } else {
        (None, None)
    };

    Ok((uptime_seconds, cpu_usage, mem_usage))
}

fn extract_uptime_seconds(doc: &ZteXmlDocument) -> Option<u64> {
    let inst = doc.instances("OBJ_POWERONTIME_ID").first()?;
    inst.get("PowerOnTime")
        .or_else(|| inst.get("PoweronTime"))
        .and_then(|v| v.trim().parse::<u64>().ok())
}

fn radio_band_map(doc: &ZteXmlDocument) -> HashMap<&str, WifiBand> {
    doc.instances("OBJ_WLANSETTING_ID")
        .iter()
        .filter_map(|inst| {
            let radio_id = inst.get("_InstID")?.trim();
            if radio_id.is_empty() {
                return None;
            }
            let band_raw = inst.get("Band").map(|s| s.trim()).unwrap_or("");
            let band = if band_raw.contains("5G") || radio_id == "DEV.WIFI.RD2" {
                WifiBand::Band5g
            } else {
                WifiBand::Band24g
            };
            Some((radio_id, band))
        })
        .collect()
}

/// Parses per-SSID WLAN MAC filter policies from `wlan_macfilteraclpolicy_lua.lua`
/// (`OBJ_WLANSETTING_ID` + `OBJ_WLANAP_ID`).
pub(super) fn parse_wlan_mac_filter_policies(
    xml: &str,
) -> Result<Vec<WlanMacFilterPolicy>, RouterError> {
    let doc = parse_zte_xml(xml)?;
    check_doc_error(&doc)?;

    let radio_bands = radio_band_map(&doc);
    let mut policies = Vec::new();

    for inst in doc.instances("OBJ_WLANAP_ID") {
        let Some(ssid_id) = non_empty(inst, "_InstID") else {
            continue;
        };
        let wlan_view = inst.get("WLANViewName").map(|s| s.trim()).unwrap_or("");
        let band = radio_bands.get(wlan_view).copied().unwrap_or_else(|| {
            if wlan_view == "DEV.WIFI.RD2" || matches!(parse_ap_index(&ssid_id), Some(5..=8)) {
                WifiBand::Band5g
            } else {
                WifiBand::Band24g
            }
        });
        let alias = non_empty(inst, "Alias").unwrap_or_else(|| {
            parse_ap_index(&ssid_id)
                .map(|idx| format!("SSID{idx}"))
                .unwrap_or_else(|| ssid_id.clone())
        });
        let mode = match inst.get("ACLPolicy").map(|s| s.trim()) {
            Some(v) if v.eq_ignore_ascii_case("Ban") => WlanMacFilterMode::Ban,
            Some(v) if v.eq_ignore_ascii_case("Allow") => WlanMacFilterMode::Allow,
            _ => WlanMacFilterMode::Disabled,
        };

        policies.push(WlanMacFilterPolicy {
            ssid_id,
            alias,
            band,
            mode,
        });
    }

    Ok(policies)
}

/// Parses WLAN MAC filter entries from `wlan_macfilterrule_lua.lua` (`OBJ_ACLCFG_ID`).
pub(super) fn parse_wlan_mac_filter_rules(
    xml: &str,
    policies: &[WlanMacFilterPolicy],
) -> Result<Vec<WlanMacFilterRule>, RouterError> {
    let doc = parse_zte_xml(xml)?;
    check_doc_error(&doc)?;

    let alias_by_ssid: HashMap<&str, &str> = policies
        .iter()
        .map(|p| (p.ssid_id.as_str(), p.alias.as_str()))
        .collect();

    let mut rules = Vec::new();
    for inst in doc.instances("OBJ_ACLCFG_ID") {
        let Some(id) = non_empty(inst, "_InstID") else {
            continue;
        };
        let mac_address = non_empty(inst, "MACAddress")
            .map(|m| m.to_ascii_uppercase())
            .unwrap_or_default();
        if mac_address.is_empty() {
            continue;
        }
        let ssid_id = non_empty(inst, "Interface").unwrap_or_default();
        let ssid_alias = alias_by_ssid
            .get(ssid_id.as_str())
            .map(|s| (*s).to_string())
            .unwrap_or_else(|| {
                parse_ap_index(&ssid_id)
                    .map(|idx| format!("SSID{idx}"))
                    .unwrap_or_else(|| ssid_id.clone())
            });
        let name = non_empty(inst, "Name").unwrap_or_else(|| "Unnamed Rule".into());

        rules.push(WlanMacFilterRule {
            id,
            name,
            ssid_id,
            ssid_alias,
            mac_address,
        });
    }

    Ok(rules)
}

/// Parsed snapshot of `wlan_wlanbasiconoff_lua.lua` (`OBJ_WLANTIMECFG_ID`, `OBJ_WLANTIME_ID`, `OBJ_WLANSETTING_ID`).
#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) struct WlanBasicOnOffRaw {
    pub(super) timer_enable: String,
    pub(super) time_start_hour: String,
    pub(super) time_start_min: String,
    pub(super) time_end_hour: String,
    pub(super) time_end_min: String,
    pub(super) radio_schedule: Option<WifiRadioSchedule>,
    pub(super) radios: Vec<WifiRadioState>,
}

/// Parses Wi-Fi radio power states and schedule parameters from `wlan_wlanbasiconoff_lua.lua`.
pub(super) fn parse_wlan_basic_onoff(xml: &str) -> Result<WlanBasicOnOffRaw, RouterError> {
    let doc = parse_zte_xml(xml)?;
    check_doc_error(&doc)?;

    let time_cfg_inst = doc.instances("OBJ_WLANTIMECFG_ID").first();
    let timer_enable = time_cfg_inst
        .and_then(|inst| non_empty(inst, "TimerEnable"))
        .unwrap_or_else(|| "0".into());

    let time_inst = doc.instances("OBJ_WLANTIME_ID").first();
    let time_start_hour = time_inst
        .and_then(|inst| non_empty(inst, "TimeStartHour"))
        .unwrap_or_else(|| "6".into());
    let time_start_min = time_inst
        .and_then(|inst| non_empty(inst, "TimeStartMin"))
        .unwrap_or_else(|| "0".into());
    let time_end_hour = time_inst
        .and_then(|inst| non_empty(inst, "TimeEndHour"))
        .unwrap_or_else(|| "0".into());
    let time_end_min = time_inst
        .and_then(|inst| non_empty(inst, "TimeEndMin"))
        .unwrap_or_else(|| "0".into());

    let radio_schedule = if time_cfg_inst.is_some() || time_inst.is_some() {
        let start_h = parse_bounded_u8(Some(&time_start_hour), 23).unwrap_or(6);
        let start_m = parse_bounded_u8(Some(&time_start_min), 59).unwrap_or(0);
        let end_h = parse_bounded_u8(Some(&time_end_hour), 23).unwrap_or(0);
        let end_m = parse_bounded_u8(Some(&time_end_min), 59).unwrap_or(0);
        Some(WifiRadioSchedule {
            enabled: timer_enable.trim() == "1",
            start_time: format!("{start_h:02}:{start_m:02}"),
            end_time: format!("{end_h:02}:{end_m:02}"),
        })
    } else {
        None
    };

    let mut radios = Vec::new();
    for inst in doc.instances("OBJ_WLANSETTING_ID") {
        let Some(id) = non_empty(inst, "_InstID") else {
            continue;
        };
        let band_raw = inst.get("Band").map(|s| s.trim()).unwrap_or("");
        let band = if band_raw.contains("5G") || id == "DEV.WIFI.RD2" {
            WifiBand::Band5g
        } else {
            WifiBand::Band24g
        };
        let enabled = inst.get("RadioStatus").map(|s| s.trim()) == Some("1");
        radios.push(WifiRadioState { id, band, enabled });
    }

    Ok(WlanBasicOnOffRaw {
        timer_enable,
        time_start_hour,
        time_start_min,
        time_end_hour,
        time_end_min,
        radio_schedule,
        radios,
    })
}

/// Single synced SSID pair slot parsed from `wlan_BandSteering_lua.lua` (`OBJ_SPLIT_BSWLANCONF_ID`).
#[derive(Clone, PartialEq, Eq)]
pub(super) struct BandSteeringSlotRaw {
    pub(super) ssid_id: String,
    pub(super) essid: String,
    pub(super) passphrase: String,
}

impl fmt::Debug for BandSteeringSlotRaw {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("BandSteeringSlotRaw")
            .field("ssid_id", &self.ssid_id)
            .field("essid", &self.essid)
            .field("passphrase", &"[REDACTED]")
            .finish()
    }
}

/// Parsed snapshot of `wlan_BandSteering_lua.lua`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) struct BandSteeringRaw {
    pub(super) inst_id: String,
    pub(super) ssid_sync: u8,
    pub(super) load_enable: String,
    pub(super) rssi_lmt_24g: String,
    pub(super) rssi_lmt_5g: String,
    pub(super) slots: Vec<BandSteeringSlotRaw>,
}

impl BandSteeringRaw {
    /// Converts the parsed XML snapshot into the normalized [`BandSteeringConfig`] model.
    pub(super) fn to_config(&self) -> BandSteeringConfig {
        BandSteeringConfig {
            enabled: (self.ssid_sync & 1) != 0,
            load_balance_enabled: self.load_enable.trim() == "1",
            rssi_limit_24g: self.rssi_lmt_24g.trim().parse::<i32>().unwrap_or(-60),
            rssi_limit_5g: self.rssi_lmt_5g.trim().parse::<i32>().unwrap_or(-75),
        }
    }
}

/// Parses Band Steering / SSIDSync settings from `wlan_BandSteering_lua.lua`.
pub(super) fn parse_band_steering(
    xml: &str,
    session_token: Option<&str>,
) -> Result<BandSteeringRaw, RouterError> {
    let doc = parse_zte_xml(xml)?;
    check_doc_error(&doc)?;

    let split_inst = doc.instances("OBJ_SPLIT_BANDSTEERING_ID").first();
    let inst_id = split_inst
        .and_then(|inst| non_empty(inst, "_InstID"))
        .unwrap_or_else(|| "IGD".into());
    let ssid_sync = split_inst
        .and_then(|inst| inst.get("SSIDSync"))
        .and_then(|v| v.trim().parse::<u8>().ok())
        .unwrap_or(0);

    let multi_inst = doc.instances("OBJ_MULTIAP_BANDSTEER_ID").first();
    let load_enable = multi_inst
        .and_then(|inst| non_empty(inst, "BsLoadEnable"))
        .unwrap_or_else(|| "0".into());
    let rssi_lmt_24g = multi_inst
        .and_then(|inst| non_empty(inst, "BsRssiLmt24G"))
        .unwrap_or_else(|| "-60".into());
    let rssi_lmt_5g = multi_inst
        .and_then(|inst| non_empty(inst, "BsRssiLmt5G"))
        .unwrap_or_else(|| "-75".into());

    let encoded_sync_pass = doc.encoded_fields.contains("SyncKeyPassphrase");
    let mut slots = Vec::new();
    for inst in doc.instances("OBJ_SPLIT_BSWLANCONF_ID") {
        let Some(ssid_id) = non_empty(inst, "_InstID") else {
            continue;
        };
        let essid = inst.get("SyncEssid").cloned().unwrap_or_default();
        let passphrase = inst
            .get("SyncKeyPassphrase")
            .map(String::as_str)
            .filter(|s| !s.is_empty())
            .map(|raw| decode_passphrase_field(raw, encoded_sync_pass, session_token))
            .unwrap_or_default();
        slots.push(BandSteeringSlotRaw {
            ssid_id,
            essid,
            passphrase,
        });
    }

    Ok(BandSteeringRaw {
        inst_id,
        ssid_sync,
        load_enable,
        rssi_lmt_24g,
        rssi_lmt_5g,
        slots,
    })
}

/// Parsed snapshot of `isolation_model.lua` (`OBJ_ISOLATIONALL_ID`).
#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) struct IsolationRaw {
    pub(super) inst_id: String,
    pub(super) enabled: bool,
}

/// Parses `isolation_model.lua` response (either JSON or XML).
///
/// Returns `Ok(None)` when the firmware reports `FAIL` or omits `OBJ_ISOLATIONALL_ID`
/// (as observed on standard PLDT accounts where global SSID isolation is disabled/unavailable).
pub(super) fn parse_isolation_status(body: &str) -> Result<Option<IsolationRaw>, RouterError> {
    let trimmed = body.trim_start();
    if trimmed.starts_with('{') {
        let val: serde_json::Value = serde_json::from_str(trimmed)
            .map_err(|_| RouterError::ParseError("Malformed JSON in isolation response.".into()))?;
        if let Some(err_str) = val.get("IF_ERRORSTR").and_then(serde_json::Value::as_str) {
            if err_str.eq_ignore_ascii_case("SessionTimeout") {
                return Err(RouterError::SessionExpired);
            }
            if !err_str.eq_ignore_ascii_case("SUCC") {
                return Ok(None);
            }
        }
        let Some(inst) = val
            .get("OBJ_ISOLATIONALL_ID")
            .and_then(|o| o.get("Instance"))
            .and_then(|i| i.as_array())
            .and_then(|arr| arr.first())
        else {
            return Ok(None);
        };
        let inst_id = inst
            .get("_InstID")
            .and_then(serde_json::Value::as_str)
            .unwrap_or("")
            .trim()
            .to_string();
        let enabled = match inst.get("IsolationEnable") {
            Some(serde_json::Value::String(s)) => s.trim() == "1",
            Some(serde_json::Value::Number(n)) => n.as_u64() == Some(1),
            Some(serde_json::Value::Bool(b)) => *b,
            _ => false,
        };
        return Ok(Some(IsolationRaw { inst_id, enabled }));
    }

    let doc = parse_zte_xml(body)?;
    if let Some(err_str) = doc.error_str.as_deref() {
        if err_str.eq_ignore_ascii_case("SessionTimeout") {
            return Err(RouterError::SessionExpired);
        }
        if !err_str.is_empty() && !err_str.eq_ignore_ascii_case("SUCC") {
            return Ok(None);
        }
    }
    let Some(inst) = doc.instances("OBJ_ISOLATIONALL_ID").first() else {
        return Ok(None);
    };
    let inst_id = non_empty(inst, "_InstID").unwrap_or_default();
    let enabled = inst.get("IsolationEnable").map(|s| s.trim()) == Some("1");
    Ok(Some(IsolationRaw { inst_id, enabled }))
}

/// Per-radio WPS configuration entry parsed from `wlan_wps_lua.lua` (`OBJ_WLANSETTING_ID` + `OBJ_WPS_ID`).
#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) struct WpsEntryRaw {
    pub(super) radio_id: String,
    pub(super) wps_inst_id: String,
    pub(super) enabled: bool,
    pub(super) wps_mode: String,
}

/// Parses WPS status entries across radios from `wlan_wps_lua.lua`.
pub(super) fn parse_wps_entries(xml: &str) -> Result<Vec<WpsEntryRaw>, RouterError> {
    let doc = parse_zte_xml(xml)?;
    check_doc_error(&doc)?;

    let radios = doc.instances("OBJ_WLANSETTING_ID");
    let wps_list = doc.instances("OBJ_WPS_ID");
    let mut entries = Vec::new();

    for (idx, wps_inst) in wps_list.iter().enumerate() {
        let Some(wps_inst_id) = non_empty(wps_inst, "_InstID") else {
            continue;
        };
        let radio_id = radios
            .get(idx)
            .and_then(|r| non_empty(r, "_InstID"))
            .unwrap_or_else(|| {
                if matches!(parse_ap_index(&wps_inst_id), Some(5..=8)) {
                    "DEV.WIFI.RD2".into()
                } else {
                    "DEV.WIFI.RD1".into()
                }
            });
        let enabled = wps_inst.get("Enable").map(|s| s.trim()) == Some("1");
        let wps_mode = non_empty(wps_inst, "WPSMode").unwrap_or_else(|| "0".into());

        entries.push(WpsEntryRaw {
            radio_id,
            wps_inst_id,
            enabled,
            wps_mode,
        });
    }

    Ok(entries)
}

/// Parses neighboring Wi-Fi access points from `wlan_sta_wlan_profile_lua.lua` (`OBJ_WLANGETNEBAP_ID`).
///
/// Results are sorted by strongest signal (`rssi` descending, `None` last).
pub(super) fn parse_nearby_wifi_networks(
    xml: &str,
    band: WifiBand,
) -> Result<Vec<NearbyWifiNetwork>, RouterError> {
    let doc = parse_zte_xml(xml)?;
    check_doc_error(&doc)?;

    let mut networks = Vec::new();
    for inst in doc.instances("OBJ_WLANGETNEBAP_ID") {
        let bssid = non_empty(inst, "MacAddr")
            .or_else(|| non_empty(inst, "MACAddress"))
            .map(|m| m.to_ascii_uppercase())
            .unwrap_or_default();
        let ssid = inst
            .get("Essid")
            .map(|s| s.trim().to_string())
            .unwrap_or_default();
        if bssid.is_empty() && ssid.is_empty() {
            continue;
        }
        let channel = inst
            .get("Channel")
            .and_then(|v| v.trim().parse::<u16>().ok())
            .filter(|&ch| ch > 0);
        let rssi = inst
            .get("Signal")
            .or_else(|| inst.get("RSSI"))
            .and_then(|v| v.trim().parse::<i32>().ok());
        let security_mode = non_empty(inst, "AuthMode").unwrap_or_else(|| "Unknown".into());

        networks.push(NearbyWifiNetwork {
            ssid,
            bssid,
            band,
            channel,
            rssi,
            security_mode,
        });
    }

    networks.sort_by(|a, b| match (a.rssi, b.rssi) {
        (Some(ra), Some(rb)) => rb.cmp(&ra),
        (Some(_), None) => std::cmp::Ordering::Less,
        (None, Some(_)) => std::cmp::Ordering::Greater,
        (None, None) => a.ssid.cmp(&b.ssid),
    });

    Ok(networks)
}

fn clean_net_value(inst: &InstanceMap, key: &str) -> Option<String> {
    let val = non_empty(inst, key)?;
    if val.eq_ignore_ascii_case("NULL") || val == "0.0.0.0" || val == "::" {
        None
    } else {
        Some(val)
    }
}

fn format_wan_status_label(raw: Option<&str>) -> String {
    match raw.map(str::trim) {
        Some("Connected") => "Connected".into(),
        Some("Demand") => "Idle".into(),
        Some("Connecting") => "Connecting".into(),
        Some("Authenticating") => "Authenticating".into(),
        Some("PendingDisconnect") => "Pending Disconnect".into(),
        Some("Disconnecting") => "Disconnecting".into(),
        Some("Unconfigured") | Some("") | None => "Disconnected".into(),
        Some(other) => other.to_string(),
    }
}

fn format_wan_connection_type(inst: &InstanceMap) -> String {
    let mode = inst.get("mode").map(|s| s.trim()).unwrap_or("");
    if mode.eq_ignore_ascii_case("bridge") {
        return "Bridge".into();
    }

    let link_mode = inst.get("linkMode").map(|s| s.trim()).unwrap_or("");
    let base = if link_mode.eq_ignore_ascii_case("PPP") {
        non_empty(inst, "TransType").unwrap_or_else(|| "PPPoE".into())
    } else {
        non_empty(inst, "Addressingtype").unwrap_or_else(|| "IP".into())
    };

    let ip_mode = match inst.get("IpMode").map(|s| s.trim()) {
        Some("Both") => Some("IPv4/v6"),
        Some("IPv4") => Some("IPv4"),
        Some("IPv6") => Some("IPv6"),
        _ => None,
    };

    match ip_mode {
        Some(ver) => format!("{base} ({ver})"),
        None => base,
    }
}

/// Parses WAN internet connection status from `wan_internetstatus_lua.lua` (`ID_WAN_COMFIG`).
pub(super) fn parse_wan_connections(xml: &str) -> Result<Vec<WanConnectionStatus>, RouterError> {
    let doc = parse_zte_xml(xml)?;
    check_doc_error(&doc)?;

    let mut connections = Vec::new();
    for inst in doc.instances("ID_WAN_COMFIG") {
        let Some(id) = non_empty(inst, "_InstID") else {
            continue;
        };
        let name = non_empty(inst, "WANCName").unwrap_or_else(|| id.clone());
        let ip_mode = inst.get("IpMode").map(|s| s.trim()).unwrap_or("");

        let raw_status = if ip_mode.eq_ignore_ascii_case("IPv6") {
            non_empty(inst, "ConnStatus6").or_else(|| non_empty(inst, "LLAStatus"))
        } else {
            non_empty(inst, "ConnStatus")
                .or_else(|| non_empty(inst, "ConnStatus6"))
                .or_else(|| non_empty(inst, "LLAStatus"))
        };
        let status = format_wan_status_label(raw_status.as_deref());

        let ip_address = clean_net_value(inst, "IPAddress");
        let ipv6_address = clean_net_value(inst, "Gua1")
            .or_else(|| clean_net_value(inst, "Gua2"))
            .or_else(|| clean_net_value(inst, "LLA"));
        let gateway = clean_net_value(inst, "GateWay")
            .or_else(|| clean_net_value(inst, "Gateway6"))
            .or_else(|| clean_net_value(inst, "RemoteLLA"));

        let mut dns_servers = Vec::new();
        for key in ["DNS1", "DNS2", "DNS3", "Dns1v6", "Dns2v6", "Dns3v6"] {
            if let Some(dns) = clean_net_value(inst, key)
                && !dns_servers.contains(&dns)
            {
                dns_servers.push(dns);
            }
        }

        let uptime_seconds = inst
            .get("UpTime")
            .and_then(|v| v.trim().parse::<u64>().ok())
            .filter(|&secs| secs > 0)
            .or_else(|| {
                inst.get("UpTimeV6")
                    .and_then(|v| v.trim().parse::<u64>().ok())
                    .filter(|&secs| secs > 0)
            });

        let connection_type = format_wan_connection_type(inst);

        connections.push(WanConnectionStatus {
            id,
            name,
            status,
            ip_address,
            ipv6_address,
            gateway,
            dns_servers,
            uptime_seconds,
            connection_type,
        });
    }

    Ok(connections)
}

/// Parses physical Ethernet LAN port telemetry from `status_lan_info_lua.lua`
/// (`OBJ_PON_PORT_BASIC_STATUS_ID`).
///
/// Verified against live ZTE F670L JS (`prime_localNetStatus`):
/// - `Status == 0` => Linked (`Up`); `1` => `NoLink`, `2` => `Error`, `3` => `Disabled`.
/// - `Speed`: `1 => 10`, `2 => 100`, `3 => 1000`, `4 => 2500`, `5 => 5000`, `6 => 10000` Mbps.
/// - `Duplex`: `0 => Auto`, `1 => Half`, `2 => Full`.
pub(super) fn parse_lan_ports(xml: &str) -> Result<Vec<LanPortStatus>, RouterError> {
    let doc = parse_zte_xml(xml)?;
    check_doc_error(&doc)?;

    let mut ports = Vec::new();
    for (idx, inst) in doc
        .instances("OBJ_PON_PORT_BASIC_STATUS_ID")
        .iter()
        .enumerate()
    {
        let Some(id) = non_empty(inst, "_InstID") else {
            continue;
        };

        let name = id
            .rsplit_once("IF")
            .and_then(|(_, num)| num.parse::<u32>().ok())
            .map(|num| format!("LAN{num}"))
            .unwrap_or_else(|| format!("LAN{}", idx + 1));

        let linked = inst.get("Status").map(|s| s.trim()) == Some("0");

        let speed_mbps = if linked {
            match inst.get("Speed").and_then(|v| v.trim().parse::<u8>().ok()) {
                Some(1) => Some(10),
                Some(2) => Some(100),
                Some(3) => Some(1000),
                Some(4) => Some(2500),
                Some(5) => Some(5000),
                Some(6) => Some(10000),
                _ => None,
            }
        } else {
            None
        };

        let duplex = if linked {
            match inst.get("Duplex").and_then(|v| v.trim().parse::<u8>().ok()) {
                Some(0) => Some("Auto".into()),
                Some(1) => Some("Half".into()),
                Some(2) => Some("Full".into()),
                _ => None,
            }
        } else {
            None
        };

        let rx_bytes = inst
            .get("InBytes")
            .and_then(|v| v.trim().parse::<u64>().ok())
            .unwrap_or(0);
        let tx_bytes = inst
            .get("OutBytes")
            .and_then(|v| v.trim().parse::<u64>().ok())
            .unwrap_or(0);
        let rx_packets = inst
            .get("InPkts")
            .and_then(|v| v.trim().parse::<u64>().ok())
            .unwrap_or(0);
        let tx_packets = inst
            .get("OutPkts")
            .and_then(|v| v.trim().parse::<u64>().ok())
            .unwrap_or(0);

        ports.push(LanPortStatus {
            id,
            name,
            linked,
            speed_mbps,
            duplex,
            rx_bytes,
            tx_bytes,
            rx_packets,
            tx_packets,
        });
    }

    Ok(ports)
}

/// Router user account entry parsed from `devauth_accountmgr_lua.lua` (`OBJ_USERINFO_ID`).
///
/// Security invariant: Custom `Debug` implementation redacts `keyword` when non-empty.
#[derive(Clone, PartialEq, Eq)]
pub(super) struct AccountUserRaw {
    pub(super) inst_id: String,
    pub(super) username: String,
    pub(super) right: String,
    pub(super) enable: String,
    pub(super) keyword: String,
}

impl fmt::Debug for AccountUserRaw {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        let keyword_display = if self.keyword.is_empty() {
            ""
        } else {
            "[REDACTED]"
        };
        f.debug_struct("AccountUserRaw")
            .field("inst_id", &self.inst_id)
            .field("username", &self.username)
            .field("right", &self.right)
            .field("enable", &self.enable)
            .field("keyword", &keyword_display)
            .finish()
    }
}

/// Parses router user account entries from `devauth_accountmgr_lua.lua` (`OBJ_USERINFO_ID`).
pub(super) fn parse_account_users(xml: &str) -> Result<Vec<AccountUserRaw>, RouterError> {
    let doc = parse_zte_xml(xml)?;
    check_doc_error(&doc)?;

    let mut users = Vec::new();
    for inst in doc.instances("OBJ_USERINFO_ID") {
        let Some(inst_id) = non_empty(inst, "_InstID") else {
            continue;
        };
        let username = non_empty(inst, "Username").unwrap_or_default();
        let right = non_empty(inst, "Right").unwrap_or_else(|| "2".into());
        let enable = non_empty(inst, "Enable").unwrap_or_else(|| "1".into());
        let keyword = inst.get("Keyword").cloned().unwrap_or_default();

        users.push(AccountUserRaw {
            inst_id,
            username,
            right,
            enable,
            keyword,
        });
    }

    Ok(users)
}

/// Parses NAT port forwarding rules from `firewall_portforwarding_lua.lua` (`OBJ_FWPM_ID`).
///
/// Handles empty `<OBJ_FWPM_ID></OBJ_FWPM_ID>` containers cleanly and falls back to `Description`
/// when `Alias` is blank.
pub(super) fn parse_port_forwarding_rules(
    xml: &str,
) -> Result<Vec<PortForwardingRule>, RouterError> {
    let doc = parse_zte_xml(xml)?;
    check_doc_error(&doc)?;

    let mut rules = Vec::new();
    for inst in doc.instances("OBJ_FWPM_ID") {
        let Some(id) = non_empty(inst, "_InstID") else {
            continue;
        };

        let name = non_empty(inst, "Alias")
            .or_else(|| non_empty(inst, "Description"))
            .unwrap_or_else(|| "Unnamed Rule".into());
        let enabled = inst.get("Enable").map(|s| s.trim()) == Some("1");
        let protocol = match inst.get("Protocol").map(|s| s.trim()) {
            Some(v) if v.eq_ignore_ascii_case("UDP") => PortForwardingProtocol::Udp,
            Some(v)
                if v.eq_ignore_ascii_case("BOTH")
                    || v.eq_ignore_ascii_case("TCP AND UDP")
                    || v.eq_ignore_ascii_case("TCP/UDP") =>
            {
                PortForwardingProtocol::Both
            }
            _ => PortForwardingProtocol::Tcp,
        };

        let internal_client = non_empty(inst, "InternalClient").unwrap_or_default();
        let external_port_start = parse_opt::<u16>(inst, "ExternalPort").unwrap_or(0);
        let external_port_end = parse_opt::<u16>(inst, "ExternalPortEndRange")
            .filter(|&p| p > 0)
            .unwrap_or(external_port_start);
        let internal_port_start =
            parse_opt::<u16>(inst, "InternalPort").unwrap_or(external_port_start);
        let internal_port_end = parse_opt::<u16>(inst, "InternalPortEndRange")
            .filter(|&p| p > 0)
            .unwrap_or(internal_port_start);

        let remote_host_start = non_empty(inst, "RemoteHost").unwrap_or_else(|| "0.0.0.0".into());
        let remote_host_end =
            non_empty(inst, "RemoteHostEndRange").unwrap_or_else(|| "0.0.0.0".into());

        let interface_id = non_empty(inst, "Interface");
        let all_interface = match inst.get("AllInterface").map(|s| s.trim()) {
            Some("0") => false,
            Some("1") => true,
            _ => interface_id.is_none(),
        };

        rules.push(PortForwardingRule {
            id,
            name,
            enabled,
            protocol,
            internal_client,
            external_port_start,
            external_port_end,
            internal_port_start,
            internal_port_end,
            remote_host_start,
            remote_host_end,
            all_interface,
            interface_id,
        });
    }

    Ok(rules)
}

#[cfg(test)]
mod tests {
    use super::*;

    const FIXTURE_LOGIN_TOKEN: &str = include_str!("fixtures/login_token.xml");
    const FIXTURE_SESSION_TIMEOUT: &str = include_str!("fixtures/session_timeout.xml");
    const FIXTURE_LAN_DEVICES: &str = include_str!("fixtures/lan_devices.xml");
    const FIXTURE_WLAN_CLIENTS: &str = include_str!("fixtures/wlan_clients.xml");
    const FIXTURE_WLAN_SSID_CONF: &str = include_str!("fixtures/wlan_ssid_conf.xml");
    const FIXTURE_ROUTER_STATUS: &str = include_str!("fixtures/router_status.xml");
    const FIXTURE_PARENT_CONTROL: &str = include_str!("fixtures/parent_control.xml");
    const FIXTURE_WLAN_MAC_FILTER_POLICY: &str =
        include_str!("fixtures/wlan_mac_filter_policy.xml");
    const FIXTURE_WLAN_MAC_FILTER_RULES: &str = include_str!("fixtures/wlan_mac_filter_rules.xml");
    const FIXTURE_WLAN_BASIC_ONOFF: &str = include_str!("fixtures/wlan_basic_onoff.xml");
    const FIXTURE_WLAN_BAND_STEERING: &str = include_str!("fixtures/wlan_band_steering.xml");
    const FIXTURE_WLAN_WPS: &str = include_str!("fixtures/wlan_wps.xml");
    const FIXTURE_WLAN_SCAN_AP: &str = include_str!("fixtures/wlan_scan_ap.xml");
    const FIXTURE_WAN_INTERNET_STATUS: &str = include_str!("fixtures/wan_internet_status.xml");
    const FIXTURE_LAN_PORT_STATUS: &str = include_str!("fixtures/lan_port_status.xml");
    const FIXTURE_ACCOUNT_MGR: &str = include_str!("fixtures/account_mgr.xml");
    const FIXTURE_PORT_FORWARDING: &str = include_str!("fixtures/port_forwarding.xml");

    #[test]
    fn parses_login_token_fixture() {
        let token = parse_login_token(FIXTURE_LOGIN_TOKEN).expect("should parse login token");
        assert_eq!(token, "12345678");
    }

    #[test]
    fn rejects_empty_login_token() {
        let err = parse_login_token("<ajax_response_xml_root>   </ajax_response_xml_root>")
            .expect_err("empty token must error");
        assert!(matches!(err, RouterError::ParseError(_)));
    }

    #[test]
    fn detects_session_timeout_and_xml_errors() {
        assert!(is_session_timeout(FIXTURE_SESSION_TIMEOUT));
        assert!(!is_session_timeout(FIXTURE_LAN_DEVICES));

        assert_eq!(
            check_xml_error(FIXTURE_SESSION_TIMEOUT),
            Err(RouterError::SessionExpired)
        );
        assert_eq!(check_xml_error(FIXTURE_LAN_DEVICES), Ok(()));

        let generic_err_xml = "<ajax_response_xml_root><IF_ERRORSTR>InvalidParam</IF_ERRORSTR></ajax_response_xml_root>";
        assert!(matches!(
            check_xml_error(generic_err_xml),
            Err(RouterError::ParseError(msg)) if msg.contains("InvalidParam")
        ));
    }

    #[test]
    fn parses_lan_devices_fixture() {
        let devices = parse_lan_devices(FIXTURE_LAN_DEVICES).expect("should parse LAN devices");
        assert_eq!(devices.len(), 2);

        assert_eq!(devices[0].hostname, "Workstation-LAN");
        assert_eq!(devices[0].ip_address, "192.168.1.10");
        assert_eq!(devices[0].mac_address, "02:00:00:00:01:01");
        assert_eq!(devices[0].ipv6_address, None);
        assert_eq!(devices[0].interface, DeviceInterface::Lan);
        assert_eq!(devices[0].lan_port.as_deref(), Some("LAN1"));
        assert!(devices[0].active);

        assert_eq!(devices[1].hostname, "Mesh-Node-1");
        assert_eq!(devices[1].lan_port.as_deref(), Some("LAN2"));
    }

    #[test]
    fn parses_wlan_clients_fixture_and_maps_bands() {
        let clients = parse_wlan_clients(FIXTURE_WLAN_CLIENTS).expect("should parse WLAN clients");
        assert_eq!(clients.len(), 3);

        // 2.4 GHz client on AP1
        assert_eq!(clients[0].hostname, "Phone-24G");
        assert_eq!(clients[0].interface, DeviceInterface::Wifi24g);
        assert_eq!(clients[0].ssid_index, Some(1));
        assert_eq!(clients[0].ssid_name.as_deref(), Some("HomeWiFi"));
        assert_eq!(clients[0].signal_strength, Some(-65));
        assert_eq!(clients[0].tx_rate_mbps, Some(150));
        assert_eq!(clients[0].rx_rate_mbps, Some(81));
        assert_eq!(
            clients[0].ipv6_address.as_deref(),
            Some("fe80::200:ff:fe00:201")
        );
        assert_eq!(clients[0].current_mode.as_deref(), Some("11n"));
        assert_eq!(clients[0].channel_width.as_deref(), Some("40MHz"));
        assert_eq!(clients[0].snr, Some(32));
        assert_eq!(clients[0].noise, Some(-97));
        assert_eq!(clients[0].mcs, Some(7));
        assert_eq!(
            clients[0].connect_time.as_deref(),
            Some("2026/01/15 Thu 08:16:01")
        );
        assert_eq!(clients[0].link_time_seconds, Some(53));
        assert_eq!(clients[0].rx_bytes, Some(741_226));
        assert_eq!(clients[0].tx_bytes, Some(8_476_427));
        assert_eq!(clients[0].rx_packets, Some(2_907));
        assert_eq!(clients[0].tx_packets, Some(8_858));

        // 5 GHz client on AP5
        assert_eq!(clients[1].hostname, "Laptop-5G");
        assert_eq!(clients[1].interface, DeviceInterface::Wifi5g);
        assert_eq!(clients[1].ssid_index, Some(5));
        assert_eq!(clients[1].ssid_name.as_deref(), Some("HomeWiFi_5G"));
        assert_eq!(clients[1].signal_strength, Some(-52));
        assert_eq!(clients[1].tx_rate_mbps, Some(292));
        assert_eq!(clients[1].rx_rate_mbps, Some(234));
        assert_eq!(clients[1].current_mode.as_deref(), Some("11ac"));
        assert_eq!(clients[1].channel_width.as_deref(), Some("80MHz"));
        assert_eq!(clients[1].snr, Some(44));
        assert_eq!(clients[1].noise, Some(-96));
        assert_eq!(clients[1].mcs, Some(9));
        assert_eq!(
            clients[1].connect_time.as_deref(),
            Some("2026/01/15 Thu 05:32:10")
        );
        assert_eq!(clients[1].link_time_seconds, Some(9_831));
        assert_eq!(clients[1].rx_bytes, Some(55_440_307));
        assert_eq!(clients[1].tx_bytes, Some(198_165_845));
        assert_eq!(clients[1].rx_packets, Some(134_072));
        assert_eq!(clients[1].tx_packets, Some(196_832));

        // Empty hostname falls back cleanly
        assert_eq!(clients[2].hostname, "Unknown Device");
        assert_eq!(clients[2].interface, DeviceInterface::Wifi5g);
        assert_eq!(clients[2].signal_strength, Some(-78));
        assert_eq!(clients[2].ipv6_address, None);
        assert_eq!(clients[2].current_mode.as_deref(), Some("11ac"));
        assert_eq!(clients[2].channel_width.as_deref(), Some("80MHz"));
        assert_eq!(clients[2].snr, Some(14));
        assert_eq!(clients[2].noise, Some(-92));
        assert_eq!(clients[2].mcs, Some(6));
        assert_eq!(clients[2].link_time_seconds, Some(74));
        assert_eq!(clients[2].rx_bytes, Some(1_398));
        assert_eq!(clients[2].tx_bytes, Some(4_120));
        assert_eq!(clients[2].rx_packets, Some(15));
        assert_eq!(clients[2].tx_packets, Some(9));
    }

    #[test]
    fn parses_wifi_networks_fixture() {
        let networks = parse_wifi_networks_with_token(FIXTURE_WLAN_SSID_CONF, None)
            .expect("should parse Wi-Fi networks");
        assert_eq!(networks.len(), 3);

        // AP1 -> 2.4G enabled, visible
        assert_eq!(networks[0].id, "DEV.WIFI.AP1");
        assert_eq!(networks[0].psk_id.as_deref(), Some("DEV.WIFI.AP1.PSK1"));
        assert_eq!(networks[0].alias.as_deref(), Some("SSID1"));
        assert_eq!(networks[0].band, WifiBand::Band24g);
        assert_eq!(networks[0].ssid, "HomeWiFi");
        assert!(networks[0].enabled);
        assert!(!networks[0].hidden);
        assert_eq!(networks[0].security_mode, "WPA2-PSK-AES");
        assert_eq!(networks[0].password.as_deref(), Some("ExamplePass24G!"));
        assert_eq!(networks[0].vap_isolation_enabled, Some(false));
        assert_eq!(networks[0].max_clients, Some(32));

        // AP2 -> 2.4G disabled, WPA/WPA2 mixed
        assert_eq!(networks[1].id, "DEV.WIFI.AP2");
        assert_eq!(networks[1].band, WifiBand::Band24g);
        assert!(!networks[1].enabled);
        assert_eq!(networks[1].security_mode, "WPA/WPA2-PSK-TKIP/AES");
        assert_eq!(networks[1].password.as_deref(), Some("GuestPass1234!"));
        assert_eq!(networks[1].vap_isolation_enabled, Some(false));
        assert_eq!(networks[1].max_clients, Some(32));

        // AP5 -> 5G enabled, hidden
        assert_eq!(networks[2].id, "DEV.WIFI.AP5");
        assert_eq!(networks[2].psk_id.as_deref(), Some("DEV.WIFI.AP5.PSK1"));
        assert_eq!(networks[2].band, WifiBand::Band5g);
        assert_eq!(networks[2].ssid, "HomeWiFi_5G");
        assert!(networks[2].enabled);
        assert!(networks[2].hidden);
        assert_eq!(networks[2].password.as_deref(), Some("ExamplePass5G!"));
        assert_eq!(networks[2].vap_isolation_enabled, Some(false));
        assert_eq!(networks[2].max_clients, Some(32));

        assert!(is_field_encoded(FIXTURE_WLAN_SSID_CONF, "KeyPassphrase"));
        assert!(is_field_encoded(FIXTURE_WLAN_SSID_CONF, "WEPKey"));
        assert!(!is_field_encoded(FIXTURE_WLAN_SSID_CONF, "ESSID"));
    }

    #[test]
    fn decodes_aes_session_encoded_and_plaintext_wifi_passphrases() {
        let session_token = "st9876543210abcdef";
        let reversed_iv: String = session_token.chars().rev().collect();
        let enc_24g = crypto::encode_para_value("ExamplePass24G!", session_token, &reversed_iv)
            .expect("AES encode 2.4G pass");
        let enc_5g = crypto::encode_para_value("ExamplePass5G!", session_token, &reversed_iv)
            .expect("AES encode 5G pass");

        let aes_xml = format!(
            "<ajax_response_xml_root><IF_ERRORSTR>SUCC</IF_ERRORSTR>\
            <OBJ_WLANAP_ID>\
                <Instance><ParaName>_InstID</ParaName><ParaValue>DEV.WIFI.AP1</ParaValue><ParaName>WLANViewName</ParaName><ParaValue>DEV.WIFI.RD1</ParaValue><ParaName>Enable</ParaName><ParaValue>1</ParaValue><ParaName>ESSID</ParaName><ParaValue>HomeWiFi</ParaValue><ParaName>BeaconType</ParaName><ParaValue>11i</ParaValue><ParaName>11iEncryptType</ParaName><ParaValue>AESEncryption</ParaValue></Instance>\
                <Instance><ParaName>_InstID</ParaName><ParaValue>DEV.WIFI.AP5</ParaValue><ParaName>WLANViewName</ParaName><ParaValue>DEV.WIFI.RD2</ParaValue><ParaName>Enable</ParaName><ParaValue>1</ParaValue><ParaName>ESSID</ParaName><ParaValue>HomeWiFi_5G</ParaValue><ParaName>BeaconType</ParaName><ParaValue>11i</ParaValue><ParaName>11iEncryptType</ParaName><ParaValue>AESEncryption</ParaValue></Instance>\
            </OBJ_WLANAP_ID>\
            <OBJ_WLANPSK_ID>\
                <Instance><ParaName>_InstID</ParaName><ParaValue>DEV.WIFI.AP1.PSK1</ParaValue><ParaName>KeyPassphrase</ParaName><ParaValue>{enc_24g}</ParaValue></Instance>\
                <Instance><ParaName>_InstID</ParaName><ParaValue>DEV.WIFI.AP5.PSK1</ParaValue><ParaName>KeyPassphrase</ParaName><ParaValue>{enc_5g}</ParaValue></Instance>\
            </OBJ_WLANPSK_ID>\
            <encode>WEPKey,KeyPassphrase</encode>\
            </ajax_response_xml_root>"
        );

        assert!(is_field_encoded(&aes_xml, "KeyPassphrase"));
        assert!(is_field_encoded(&aes_xml, "WEPKey"));

        let decoded_nets = parse_wifi_networks_with_token(&aes_xml, Some(session_token))
            .expect("should decrypt AES-encoded passphrases");
        assert_eq!(decoded_nets[0].password.as_deref(), Some("ExamplePass24G!"));
        assert_eq!(decoded_nets[1].password.as_deref(), Some("ExamplePass5G!"));

        // Plaintext passphrase when <encode> is absent (or plaintext fallback when present)
        let plain_xml = "<ajax_response_xml_root><IF_ERRORSTR>SUCC</IF_ERRORSTR>\
            <OBJ_WLANAP_ID><Instance><ParaName>_InstID</ParaName><ParaValue>DEV.WIFI.AP1</ParaValue><ParaName>WLANViewName</ParaName><ParaValue>DEV.WIFI.RD1</ParaValue><ParaName>Enable</ParaName><ParaValue>1</ParaValue><ParaName>ESSID</ParaName><ParaValue>HomeWiFi</ParaValue></Instance></OBJ_WLANAP_ID>\
            <OBJ_WLANPSK_ID><Instance><ParaName>_InstID</ParaName><ParaValue>DEV.WIFI.AP1.PSK1</ParaValue><ParaName>KeyPassphrase</ParaName><ParaValue>PlainPass!123</ParaValue></Instance></OBJ_WLANPSK_ID>\
            </ajax_response_xml_root>";
        let plain_nets = parse_wifi_networks_with_token(plain_xml, Some(session_token))
            .expect("should parse plaintext passphrases");
        assert_eq!(plain_nets[0].password.as_deref(), Some("PlainPass!123"));
    }

    #[test]
    fn parses_parental_controls_fixture_and_empty_list() {
        let rules = parse_parental_controls(FIXTURE_PARENT_CONTROL)
            .expect("should parse parental control rules");
        assert_eq!(rules.len(), 3);

        assert_eq!(rules[0].id, "IGD.PCTRL1");
        assert_eq!(rules[0].name, "Kids Tablet");
        assert_eq!(rules[0].mac_address, "02:00:00:00:03:01");
        assert!(rules[0].enabled);
        assert_eq!(rules[0].days_mask, 127);
        assert_eq!(rules[0].start_time, "00:00");
        assert_eq!(rules[0].end_time, "23:59");
        assert_eq!(rules[0].action, ParentalControlAction::BlockInternet);

        assert_eq!(rules[1].id, "IGD.PCTRL2");
        assert_eq!(rules[1].name, "Game Console");
        assert!(!rules[1].enabled);
        assert_eq!(rules[1].days_mask, 62);
        assert_eq!(rules[1].start_time, "21:30");
        assert_eq!(rules[1].end_time, "23:59");

        assert_eq!(rules[2].id, "IGD.PCTRL3");
        assert_eq!(rules[2].days_mask, 65);
        assert_eq!(rules[2].start_time, "08:00");
        assert_eq!(rules[2].end_time, "17:00");
        assert_eq!(rules[2].action, ParentalControlAction::UrlBlacklist);

        let empty_xml = "<ajax_response_xml_root><IF_ERRORSTR>SUCC</IF_ERRORSTR><OBJ_PARENT_CONTROL_ID></OBJ_PARENT_CONTROL_ID></ajax_response_xml_root>";
        assert!(parse_parental_controls(empty_xml).unwrap().is_empty());
    }

    #[test]
    fn parses_router_status_and_metrics_fixture() {
        let (info, uptime) = parse_router_status(FIXTURE_ROUTER_STATUS, "https://192.168.1.1")
            .expect("should parse router status");
        assert_eq!(info.model, "F670L");
        assert_eq!(info.gateway_url, "https://192.168.1.1");
        assert_eq!(info.firmware_version.as_deref(), Some("V9.0.10P1N1"));
        assert_eq!(info.hardware_version.as_deref(), Some("V9.0"));
        assert_eq!(info.serial_number.as_deref(), Some("000000-ZTEG00000000"));
        assert_eq!(uptime, Some(93784));

        let (m_uptime, cpu, mem) =
            parse_router_metrics(FIXTURE_ROUTER_STATUS).expect("should parse router metrics");
        assert_eq!(m_uptime, Some(93784));
        assert_eq!(cpu, Some(10));
        assert_eq!(mem, Some(41));
    }

    #[test]
    fn propagates_session_timeout_across_all_parsers() {
        assert_eq!(
            parse_lan_devices(FIXTURE_SESSION_TIMEOUT),
            Err(RouterError::SessionExpired)
        );
        assert_eq!(
            parse_wlan_clients(FIXTURE_SESSION_TIMEOUT),
            Err(RouterError::SessionExpired)
        );
        assert_eq!(
            parse_wifi_networks_with_token(FIXTURE_SESSION_TIMEOUT, None),
            Err(RouterError::SessionExpired)
        );
        assert_eq!(
            parse_router_status(FIXTURE_SESSION_TIMEOUT, "https://192.168.1.1"),
            Err(RouterError::SessionExpired)
        );
        assert_eq!(
            parse_parental_controls(FIXTURE_SESSION_TIMEOUT),
            Err(RouterError::SessionExpired)
        );
        assert_eq!(
            parse_wlan_mac_filter_policies(FIXTURE_SESSION_TIMEOUT),
            Err(RouterError::SessionExpired)
        );
        assert_eq!(
            parse_wlan_mac_filter_rules(FIXTURE_SESSION_TIMEOUT, &[]),
            Err(RouterError::SessionExpired)
        );
        assert_eq!(
            parse_wlan_basic_onoff(FIXTURE_SESSION_TIMEOUT),
            Err(RouterError::SessionExpired)
        );
        assert_eq!(
            parse_band_steering(FIXTURE_SESSION_TIMEOUT, None),
            Err(RouterError::SessionExpired)
        );
        assert_eq!(
            parse_isolation_status(FIXTURE_SESSION_TIMEOUT),
            Err(RouterError::SessionExpired)
        );
        assert_eq!(
            parse_wps_entries(FIXTURE_SESSION_TIMEOUT),
            Err(RouterError::SessionExpired)
        );
        assert_eq!(
            parse_nearby_wifi_networks(FIXTURE_SESSION_TIMEOUT, WifiBand::Band24g),
            Err(RouterError::SessionExpired)
        );
        assert_eq!(
            parse_wan_connections(FIXTURE_SESSION_TIMEOUT),
            Err(RouterError::SessionExpired)
        );
        assert_eq!(
            parse_lan_ports(FIXTURE_SESSION_TIMEOUT),
            Err(RouterError::SessionExpired)
        );
        assert_eq!(
            parse_account_users(FIXTURE_SESSION_TIMEOUT),
            Err(RouterError::SessionExpired)
        );
        assert_eq!(
            parse_port_forwarding_rules(FIXTURE_SESSION_TIMEOUT),
            Err(RouterError::SessionExpired)
        );
    }

    #[test]
    fn parses_wlan_mac_filter_policies_and_rules_fixtures() {
        let policies = parse_wlan_mac_filter_policies(FIXTURE_WLAN_MAC_FILTER_POLICY)
            .expect("should parse MAC filter policies");
        assert_eq!(policies.len(), 3);
        assert_eq!(policies[0].ssid_id, "DEV.WIFI.AP1");
        assert_eq!(policies[0].alias, "SSID1");
        assert_eq!(policies[0].band, WifiBand::Band24g);
        assert_eq!(policies[0].mode, WlanMacFilterMode::Ban);
        assert_eq!(policies[1].mode, WlanMacFilterMode::Disabled);
        assert_eq!(policies[2].ssid_id, "DEV.WIFI.AP5");
        assert_eq!(policies[2].band, WifiBand::Band5g);
        assert_eq!(policies[2].mode, WlanMacFilterMode::Allow);

        let rules = parse_wlan_mac_filter_rules(FIXTURE_WLAN_MAC_FILTER_RULES, &policies)
            .expect("should parse MAC filter rules");
        assert_eq!(rules.len(), 2);
        assert_eq!(rules[0].id, "DEV.ACL1");
        assert_eq!(rules[0].name, "Guest-Phone-24G");
        assert_eq!(rules[0].ssid_id, "DEV.WIFI.AP1");
        assert_eq!(rules[0].ssid_alias, "SSID1");
        assert_eq!(rules[0].mac_address, "02:00:00:00:04:01");
        assert_eq!(rules[1].ssid_alias, "SSID5");
    }

    #[test]
    fn parses_wifi_advanced_fixtures_and_isolation_json_xml() {
        let onoff =
            parse_wlan_basic_onoff(FIXTURE_WLAN_BASIC_ONOFF).expect("should parse radio on/off");
        assert_eq!(onoff.timer_enable, "0");
        assert_eq!(onoff.time_start_hour, "6");
        assert_eq!(
            onoff.radio_schedule,
            Some(WifiRadioSchedule {
                enabled: false,
                start_time: "06:00".into(),
                end_time: "00:00".into(),
            })
        );
        assert_eq!(onoff.radios.len(), 2);
        assert_eq!(onoff.radios[0].id, "DEV.WIFI.RD1");
        assert_eq!(onoff.radios[0].band, WifiBand::Band24g);
        assert!(onoff.radios[0].enabled);
        assert_eq!(onoff.radios[1].id, "DEV.WIFI.RD2");
        assert_eq!(onoff.radios[1].band, WifiBand::Band5g);
        assert!(!onoff.radios[1].enabled);

        let bs = parse_band_steering(FIXTURE_WLAN_BAND_STEERING, None)
            .expect("should parse band steering");
        assert_eq!(bs.inst_id, "IGD");
        assert_eq!(bs.ssid_sync, 1);
        assert_eq!(bs.load_enable, "0");
        assert_eq!(bs.rssi_lmt_24g, "-60");
        assert_eq!(bs.rssi_lmt_5g, "-75");
        assert_eq!(
            bs.to_config(),
            BandSteeringConfig {
                enabled: true,
                load_balance_enabled: false,
                rssi_limit_24g: -60,
                rssi_limit_5g: -75,
            }
        );
        assert_eq!(bs.slots.len(), 2);
        assert_eq!(bs.slots[0].essid, "HomeWiFi");
        assert_eq!(bs.slots[0].passphrase, "ExamplePass24G!");
        let slot_debug = format!("{:?}", bs.slots[0]);
        assert!(!slot_debug.contains("ExamplePass24G!"));
        assert!(slot_debug.contains("[REDACTED]"));

        // JSON isolation FAIL (graceful None), SUCC, and SessionTimeout
        let fail_json =
            r#"{"IF_ERRORPARAM":"SUCC","IF_ERRORTYPE":-1,"IF_ERRORSTR":"FAIL","IF_ERRORID":-1}"#;
        assert_eq!(parse_isolation_status(fail_json).unwrap(), None);
        assert!(check_xml_error(fail_json).is_err());

        let succ_json = r#"{"IF_ERRORPARAM":"SUCC","IF_ERRORSTR":"SUCC","OBJ_ISOLATIONALL_ID":{"Instance":[{"_InstID":"IGD","IsolationEnable":"1"}]}}"#;
        let iso = parse_isolation_status(succ_json).unwrap().unwrap();
        assert_eq!(iso.inst_id, "IGD");
        assert!(iso.enabled);
        assert_eq!(check_xml_error(succ_json), Ok(()));

        let timeout_json = r#"{"IF_ERRORSTR":"SessionTimeout"}"#;
        assert!(is_session_timeout(timeout_json));
        assert_eq!(
            parse_isolation_status(timeout_json),
            Err(RouterError::SessionExpired)
        );

        let wps = parse_wps_entries(FIXTURE_WLAN_WPS).expect("should parse WPS entries");
        assert_eq!(wps.len(), 2);
        assert_eq!(wps[0].radio_id, "DEV.WIFI.RD1");
        assert_eq!(wps[0].wps_inst_id, "DEV.WIFI.AP1.WPS");
        assert!(!wps[0].enabled);
        assert_eq!(wps[1].radio_id, "DEV.WIFI.RD2");
        assert_eq!(wps[1].wps_inst_id, "DEV.WIFI.AP5.WPS");
        assert!(wps[1].enabled);
    }

    #[test]
    fn parses_nearby_wifi_networks_sorted_by_rssi() {
        let nets = parse_nearby_wifi_networks(FIXTURE_WLAN_SCAN_AP, WifiBand::Band24g)
            .expect("should parse surrounding Wi-Fi scan");
        assert_eq!(nets.len(), 3);
        // Sorted descending by RSSI (-49, -65, -78)
        assert_eq!(nets[0].ssid, "Neighbor_Strong");
        assert_eq!(nets[0].rssi, Some(-49));
        assert_eq!(nets[0].channel, Some(6));
        assert_eq!(nets[0].security_mode, "WPA2/WPA3-SAE");
        assert_eq!(nets[1].ssid, "");
        assert_eq!(nets[1].bssid, "02:00:00:00:08:03");
        assert_eq!(nets[1].rssi, Some(-65));
        assert_eq!(nets[2].ssid, "Neighbor_Slow");
        assert_eq!(nets[2].rssi, Some(-78));
    }

    #[test]
    fn parses_wan_connections_and_lan_port_telemetry_fixtures() {
        let wans =
            parse_wan_connections(FIXTURE_WAN_INTERNET_STATUS).expect("should parse WAN status");
        assert_eq!(wans.len(), 2);
        assert_eq!(wans[0].id, "IGD.WD1.WCD1.WCIP1");
        assert_eq!(wans[0].name, "1_INTERNET_R_VID_100");
        assert_eq!(wans[0].status, "Connected");
        assert_eq!(wans[0].ip_address.as_deref(), Some("198.51.100.42"));
        assert_eq!(wans[0].ipv6_address.as_deref(), Some("2001:db8::42"));
        assert_eq!(wans[0].gateway.as_deref(), Some("198.51.100.1"));
        assert_eq!(
            wans[0].dns_servers,
            vec!["1.1.1.1", "8.8.8.8", "2001:4860:4860::8888"]
        );
        assert_eq!(wans[0].uptime_seconds, Some(86_400));
        assert_eq!(wans[0].connection_type, "DHCP (IPv4/v6)");

        assert_eq!(wans[1].status, "Disconnected");
        assert_eq!(wans[1].ip_address, None);
        assert_eq!(wans[1].gateway, None);
        assert!(wans[1].dns_servers.is_empty());
        assert_eq!(wans[1].uptime_seconds, None);
        assert_eq!(wans[1].connection_type, "PPPoE (IPv4)");

        let ports = parse_lan_ports(FIXTURE_LAN_PORT_STATUS).expect("should parse LAN ports");
        assert_eq!(ports.len(), 4);
        // Port 1: Status=1 => Unplugged
        assert_eq!(ports[0].name, "LAN1");
        assert!(!ports[0].linked);
        assert_eq!(ports[0].speed_mbps, None);
        assert_eq!(ports[0].duplex, None);
        // Port 2: Status=0, Speed=3, Duplex=2 => 1000 Mbps Full
        assert_eq!(ports[1].name, "LAN2");
        assert!(ports[1].linked);
        assert_eq!(ports[1].speed_mbps, Some(1000));
        assert_eq!(ports[1].duplex.as_deref(), Some("Full"));
        assert_eq!(ports[1].rx_bytes, 19_828_507_928);
        assert_eq!(ports[1].tx_bytes, 99_729_915_558);
        assert_eq!(ports[1].rx_packets, 58_807_038);
        assert_eq!(ports[1].tx_packets, 93_522_900);
        // Port 3: Status=0, Speed=2, Duplex=1 => 100 Mbps Half
        assert_eq!(ports[2].name, "LAN3");
        assert!(ports[2].linked);
        assert_eq!(ports[2].speed_mbps, Some(100));
        assert_eq!(ports[2].duplex.as_deref(), Some("Half"));
    }

    #[test]
    fn parses_account_mgr_fixture_and_detects_encoded_password_fields() {
        let users = parse_account_users(FIXTURE_ACCOUNT_MGR).expect("should parse account users");
        assert_eq!(users.len(), 1);
        assert_eq!(users[0].inst_id, "IGD.AU2");
        assert_eq!(users[0].username, "admin");
        assert_eq!(users[0].right, "2");
        assert_eq!(users[0].enable, "1");
        assert!(is_field_encoded(FIXTURE_ACCOUNT_MGR, "Password"));
        assert!(is_field_encoded(FIXTURE_ACCOUNT_MGR, "NewPassword"));
    }

    #[test]
    fn handles_malformed_xml_without_leaking_payload() {
        let bad = "<ajax_response_xml_root><OBJ_WLANPSK_ID><ParaValue>SuperSecret</OBJ_WLANPSK_ID>";
        let err = parse_wifi_networks_with_token(bad, None).expect_err("malformed XML should fail");
        let msg = err.to_string();
        assert!(!msg.contains("SuperSecret"));
    }

    #[test]
    fn debug_redacts_xml_document_values_and_account_keyword() {
        let doc = parse_zte_xml(
            "<ajax_response_xml_root>99887766<OBJ_WLANPSK_ID><Instance><ParaName>KeyPassphrase</ParaName><ParaValue>TopSecretWifiPass!</ParaValue></Instance></OBJ_WLANPSK_ID></ajax_response_xml_root>",
        )
        .expect("should parse XML");
        let doc_debug = format!("{doc:?}");
        assert!(!doc_debug.contains("TopSecretWifiPass!"));
        assert!(!doc_debug.contains("99887766"));
        assert!(doc_debug.contains("OBJ_WLANPSK_ID"));

        let user = AccountUserRaw {
            inst_id: "IGD.AU2".into(),
            username: "admin".into(),
            right: "2".into(),
            enable: "1".into(),
            keyword: "SecretAccountKeyword!".into(),
        };
        let user_debug = format!("{user:?}");
        assert!(!user_debug.contains("SecretAccountKeyword!"));
        assert!(user_debug.contains("[REDACTED]"));
    }

    #[test]
    fn parses_radio_schedule_guest_wifi_and_band_steering_edge_cases() {
        // LAN devices leave wireless telemetry fields as None
        let lan = parse_lan_devices(FIXTURE_LAN_DEVICES).expect("should parse LAN devices");
        assert_eq!(lan[0].current_mode, None);
        assert_eq!(lan[0].channel_width, None);
        assert_eq!(lan[0].snr, None);
        assert_eq!(lan[0].noise, None);
        assert_eq!(lan[0].mcs, None);
        assert_eq!(lan[0].connect_time, None);
        assert_eq!(lan[0].link_time_seconds, None);
        assert_eq!(lan[0].rx_bytes, None);
        assert_eq!(lan[0].tx_bytes, None);
        assert_eq!(lan[0].rx_packets, None);
        assert_eq!(lan[0].tx_packets, None);

        // Active radio sleep schedule with non-zero minutes
        let active_sched_xml = "<ajax_response_xml_root><IF_ERRORSTR>SUCC</IF_ERRORSTR>\
            <OBJ_WLANTIMECFG_ID><Instance><ParaName>TimerEnable</ParaName><ParaValue>1</ParaValue></Instance></OBJ_WLANTIMECFG_ID>\
            <OBJ_WLANTIME_ID><Instance><ParaName>TimeStartHour</ParaName><ParaValue>23</ParaValue><ParaName>TimeStartMin</ParaName><ParaValue>30</ParaValue><ParaName>TimeEndHour</ParaName><ParaValue>6</ParaValue><ParaName>TimeEndMin</ParaName><ParaValue>15</ParaValue></Instance></OBJ_WLANTIME_ID>\
            <OBJ_WLANSETTING_ID><Instance><ParaName>_InstID</ParaName><ParaValue>DEV.WIFI.RD1</ParaValue><ParaName>Band</ParaName><ParaValue>2.4GHz</ParaValue><ParaName>RadioStatus</ParaName><ParaValue>1</ParaValue></Instance></OBJ_WLANSETTING_ID>\
            </ajax_response_xml_root>";
        let active_onoff = parse_wlan_basic_onoff(active_sched_xml).expect("active schedule");
        assert_eq!(
            active_onoff.radio_schedule,
            Some(WifiRadioSchedule {
                enabled: true,
                start_time: "23:30".into(),
                end_time: "06:15".into(),
            })
        );

        // Missing schedule objects yield None cleanly
        let no_sched_xml = "<ajax_response_xml_root><IF_ERRORSTR>SUCC</IF_ERRORSTR>\
            <OBJ_WLANSETTING_ID><Instance><ParaName>_InstID</ParaName><ParaValue>DEV.WIFI.RD1</ParaValue><ParaName>Band</ParaName><ParaValue>2.4GHz</ParaValue><ParaName>RadioStatus</ParaName><ParaValue>1</ParaValue></Instance></OBJ_WLANSETTING_ID>\
            </ajax_response_xml_root>";
        let no_sched = parse_wlan_basic_onoff(no_sched_xml).expect("no schedule xml");
        assert_eq!(no_sched.radio_schedule, None);

        // Guest Wi-Fi isolation enabled + custom max clients
        let guest_xml = "<ajax_response_xml_root><IF_ERRORSTR>SUCC</IF_ERRORSTR>\
            <OBJ_WLANAP_ID><Instance><ParaName>_InstID</ParaName><ParaValue>DEV.WIFI.AP2</ParaValue><ParaName>WLANViewName</ParaName><ParaValue>DEV.WIFI.RD1</ParaValue><ParaName>Enable</ParaName><ParaValue>1</ParaValue><ParaName>ESSID</ParaName><ParaValue>GuestNet</ParaValue><ParaName>VapIsolationEnable</ParaName><ParaValue>1</ParaValue><ParaName>MaxUserNum</ParaName><ParaValue>12</ParaValue></Instance></OBJ_WLANAP_ID>\
            </ajax_response_xml_root>";
        let guest_nets = parse_wifi_networks_with_token(guest_xml, None).expect("guest wifi");
        assert_eq!(guest_nets[0].vap_isolation_enabled, Some(true));
        assert_eq!(guest_nets[0].max_clients, Some(12));

        // Band steering config with load balance enabled and custom RSSI bounds
        let bs_xml = "<ajax_response_xml_root><IF_ERRORSTR>SUCC</IF_ERRORSTR>\
            <OBJ_SPLIT_BANDSTEERING_ID><Instance><ParaName>_InstID</ParaName><ParaValue>IGD</ParaValue><ParaName>SSIDSync</ParaName><ParaValue>0</ParaValue></Instance></OBJ_SPLIT_BANDSTEERING_ID>\
            <OBJ_MULTIAP_BANDSTEER_ID><Instance><ParaName>BsLoadEnable</ParaName><ParaValue>1</ParaValue><ParaName>BsRssiLmt24G</ParaName><ParaValue>-55</ParaValue><ParaName>BsRssiLmt5G</ParaName><ParaValue>-80</ParaValue></Instance></OBJ_MULTIAP_BANDSTEER_ID>\
            </ajax_response_xml_root>";
        let bs = parse_band_steering(bs_xml, None).expect("custom band steering");
        assert_eq!(
            bs.to_config(),
            BandSteeringConfig {
                enabled: false,
                load_balance_enabled: true,
                rssi_limit_24g: -55,
                rssi_limit_5g: -80,
            }
        );
    }

    #[test]
    fn parses_port_forwarding_rules_fixture_and_empty_list() {
        let rules = parse_port_forwarding_rules(FIXTURE_PORT_FORWARDING)
            .expect("should parse port forwarding rules");
        assert_eq!(rules.len(), 3);

        // Rule 1: TCP, AllInterface=1, entity-unescaped + trimmed Alias
        assert_eq!(rules[0].id, "DEV.NAT.PtMapping1");
        assert_eq!(rules[0].name, "Home HTTPS");
        assert!(rules[0].enabled);
        assert_eq!(rules[0].protocol, PortForwardingProtocol::Tcp);
        assert_eq!(rules[0].internal_client, "192.168.1.50");
        assert_eq!(rules[0].external_port_start, 8443);
        assert_eq!(rules[0].external_port_end, 8443);
        assert_eq!(rules[0].internal_port_start, 443);
        assert_eq!(rules[0].internal_port_end, 443);
        assert_eq!(rules[0].remote_host_start, "0.0.0.0");
        assert_eq!(rules[0].remote_host_end, "0.0.0.0");
        assert!(rules[0].all_interface);
        assert_eq!(rules[0].interface_id, None);

        // Rule 2: UDP port range, AllInterface=0 with specific WAN interface & remote host range
        assert_eq!(rules[1].id, "DEV.NAT.PtMapping2");
        assert_eq!(rules[1].name, "WireGuard Range");
        assert!(rules[1].enabled);
        assert_eq!(rules[1].protocol, PortForwardingProtocol::Udp);
        assert_eq!(rules[1].internal_client, "192.168.1.60");
        assert_eq!(rules[1].external_port_start, 51820);
        assert_eq!(rules[1].external_port_end, 51825);
        assert_eq!(rules[1].internal_port_start, 51820);
        assert_eq!(rules[1].internal_port_end, 51825);
        assert_eq!(rules[1].remote_host_start, "203.0.113.10");
        assert_eq!(rules[1].remote_host_end, "203.0.113.20");
        assert!(!rules[1].all_interface);
        assert_eq!(rules[1].interface_id.as_deref(), Some("DEV.IP.IF3"));

        // Rule 3: BOTH disabled rule falling back to Description when Alias is blank
        assert_eq!(rules[2].id, "DEV.NAT.PtMapping3");
        assert_eq!(rules[2].name, "Game Server Fallback");
        assert!(!rules[2].enabled);
        assert_eq!(rules[2].protocol, PortForwardingProtocol::Both);
        assert_eq!(rules[2].internal_client, "192.168.1.70");
        assert_eq!(rules[2].external_port_start, 25565);
        assert_eq!(rules[2].internal_port_start, 25565);
        assert!(rules[2].all_interface);

        // Empty <OBJ_FWPM_ID></OBJ_FWPM_ID> and self-closing <OBJ_FWPM_ID/>
        let empty_xml = "<ajax_response_xml_root><IF_ERRORPARAM>SUCC</IF_ERRORPARAM><IF_ERRORTYPE>SUCC</IF_ERRORTYPE><IF_ERRORSTR>SUCC</IF_ERRORSTR><IF_ERRORID>0</IF_ERRORID><OBJ_FWPM_ID></OBJ_FWPM_ID></ajax_response_xml_root>";
        assert!(parse_port_forwarding_rules(empty_xml).unwrap().is_empty());

        let self_closing = "<ajax_response_xml_root><IF_ERRORSTR>SUCC</IF_ERRORSTR><OBJ_FWPM_ID/></ajax_response_xml_root>";
        assert!(
            parse_port_forwarding_rules(self_closing)
                .unwrap()
                .is_empty()
        );
    }
}
