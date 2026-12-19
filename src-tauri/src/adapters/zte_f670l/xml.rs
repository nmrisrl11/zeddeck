use std::collections::{HashMap, HashSet};
use std::fmt;

use quick_xml::Reader;
use quick_xml::events::Event;

use crate::error::RouterError;
use crate::models::{
    BandSteeringConfig, ConnectedDevice, DeviceInterface, DhcpPoolConfig, DhcpStaticLease,
    DmzConfig, FirewallLevel, LanPortStatus, NearbyWifiNetwork, ParentalControlAction,
    ParentalControlRule, PonOpticalInfo, PortForwardingProtocol, PortForwardingRule,
    RouterCapabilities, RouterInfo, RouterLogState, UpnpConfig, UrlFilterMode, UrlFilterRule,
    WanConnectionStatus, WifiBand, WifiNetwork, WifiRadioRfConfig, WifiRadioSchedule,
    WifiRadioState, WlanMacFilterMode, WlanMacFilterPolicy, WlanMacFilterRule,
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
                match (depth, tag.as_str()) {
                    (3, "ParaValue") => {
                        if let (Some(inst), Some(name)) =
                            (current_instance.as_mut(), pending_para_name.take())
                        {
                            inst.insert(name, String::new());
                        }
                    }
                    (2, "Instance") => {
                        if let Some(obj_name) = current_object.as_ref() {
                            doc.objects
                                .entry(obj_name.clone())
                                .or_default()
                                .push(HashMap::new());
                        }
                    }
                    _ => {}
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

fn is_unsupported_error_str(err_str: &str) -> bool {
    let trimmed = err_str.trim();
    trimmed.eq_ignore_ascii_case("NoSuchPage")
        || trimmed.eq_ignore_ascii_case("InvalidTag")
        || trimmed.eq_ignore_ascii_case("NoSuchTag")
        || trimmed.eq_ignore_ascii_case("NotSupport")
        || trimmed.eq_ignore_ascii_case("NotSupported")
        || trimmed.eq_ignore_ascii_case("NoSuchObject")
        || trimmed.eq_ignore_ascii_case("ObjectNotExist")
        || trimmed.eq_ignore_ascii_case("PageNotFound")
        || trimmed.eq_ignore_ascii_case("InvalidMenu")
}

fn check_doc_error(doc: &ZteXmlDocument) -> Result<(), RouterError> {
    if let Some(err_str) = doc.error_str.as_deref() {
        if err_str.eq_ignore_ascii_case("SessionTimeout") {
            return Err(RouterError::SessionExpired);
        }
        if is_unsupported_error_str(err_str) {
            return Err(RouterError::UnsupportedFeature(format!(
                "Router firmware does not expose this feature ({err_str})."
            )));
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

/// Returns `true` when an HTML/XML/JSON body indicates an ISP-omitted or missing `_tag`
/// (distinct from `SessionTimeout` and account privilege denials).
pub(super) fn is_unsupported_tag_body(body: &str) -> bool {
    if is_session_timeout(body) {
        return false;
    }

    let trimmed = body.trim_start();
    if trimmed.starts_with('{') {
        return serde_json::from_str::<serde_json::Value>(trimmed)
            .ok()
            .and_then(|v| {
                v.get("IF_ERRORSTR")
                    .and_then(serde_json::Value::as_str)
                    .map(str::to_string)
            })
            .is_some_and(|s| is_unsupported_error_str(&s));
    }

    if let Ok(doc) = parse_zte_xml(body)
        && doc
            .error_str
            .as_deref()
            .is_some_and(is_unsupported_error_str)
    {
        return true;
    }

    // Plain HTML/text error responses returned by ISP builds that omit an optional view `_tag`.
    !body.contains("<OBJ_")
        && (body.contains("NoSuchPage")
            || body.contains("InvalidTag")
            || body.contains("NoSuchTag")
            || body.contains("PageNotFound"))
}

/// Validates `<IF_ERRORSTR>` in any ZTE XML response (or `IF_ERRORSTR` in JSON endpoints such as
/// `isolation_model.lua`), returning `SessionExpired` on timeout, `UnsupportedFeature` on missing
/// `_tag` markers, or `ParseError` on any other non-`SUCC` error status.
pub(super) fn check_xml_error(body: &str) -> Result<(), RouterError> {
    let trimmed = body.trim_start();
    if trimmed.starts_with('{') {
        let val: serde_json::Value = serde_json::from_str(trimmed)
            .map_err(|_| RouterError::ParseError("Malformed JSON returned by router.".into()))?;
        if let Some(err_str) = val.get("IF_ERRORSTR").and_then(serde_json::Value::as_str) {
            if err_str.eq_ignore_ascii_case("SessionTimeout") {
                return Err(RouterError::SessionExpired);
            }
            if is_unsupported_error_str(err_str) {
                return Err(RouterError::UnsupportedFeature(format!(
                    "Router firmware does not expose this feature ({err_str})."
                )));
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

    if let Some(decoded) = session_token.and_then(|token| crypto::decode_get_value(raw, token)) {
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
        .and_then(|inst| non_empty(inst, "ModelName").or_else(|| non_empty(inst, "ProductClass")))
        .unwrap_or_else(|| "ZTE Router".into());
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
            capabilities: RouterCapabilities::zte_lua_v9_full(),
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
            if let Some(parsed) = key
                .starts_with("CpuUsage")
                .then(|| val.trim().trim_end_matches('%').parse::<u16>().ok())
                .flatten()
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
            if let Some(dns) = clean_net_value(inst, key).filter(|dns| !dns_servers.contains(dns)) {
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

fn parse_finite_f64(inst: &InstanceMap, key: &str) -> Option<f64> {
    inst.get(key)?
        .trim()
        .parse::<f64>()
        .ok()
        .filter(|v| v.is_finite())
}

/// Parses read-only Fiber / GPON optical transceiver telemetry from `optical_info_lua.lua`
/// (`OBJ_PON_OPTICALPARA_ID`, `OBJ_LOS_INFO_ID`, `OBJ_PONONUID_ID`, `OBJ_GPONREGSTATUS_ID`,
/// `OBJ_PON_POWERONTIME_ID`).
///
/// Matches ZTE's firmware UI logic: when `LosInfo == "1"` (Loss of Signal active), optical
/// `rx_power_dbm` and `tx_power_dbm` are cleared to `None` so sentinel readings are never shown.
pub(super) fn parse_pon_optical_info(xml: &str) -> Result<PonOpticalInfo, RouterError> {
    let doc = parse_zte_xml(xml)?;
    check_doc_error(&doc)?;

    let los_active = doc
        .instances("OBJ_LOS_INFO_ID")
        .first()
        .and_then(|inst| inst.get("LosInfo"))
        .map(|s| s.trim())
        == Some("1");

    let opt = doc.instances("OBJ_PON_OPTICALPARA_ID").first();
    let rx_power_dbm = if los_active {
        None
    } else {
        opt.and_then(|inst| parse_finite_f64(inst, "RxPower"))
    };
    let tx_power_dbm = if los_active {
        None
    } else {
        opt.and_then(|inst| parse_finite_f64(inst, "TxPower"))
    };
    let temperature_c = opt.and_then(|inst| parse_finite_f64(inst, "Temp"));
    let voltage_mv = opt.and_then(|inst| parse_finite_f64(inst, "Volt"));
    let bias_current_ma = opt.and_then(|inst| parse_finite_f64(inst, "Current"));

    let onu_id = doc
        .instances("OBJ_PONONUID_ID")
        .first()
        .and_then(|inst| parse_opt::<u32>(inst, "OnuId"));
    let reg_status_code = doc
        .instances("OBJ_GPONREGSTATUS_ID")
        .first()
        .and_then(|inst| parse_opt::<u8>(inst, "RegStatus"));
    let pon_uptime_seconds = doc
        .instances("OBJ_PON_POWERONTIME_ID")
        .first()
        .and_then(|inst| parse_opt::<u64>(inst, "PONOnTime"));

    Ok(PonOpticalInfo {
        rx_power_dbm,
        tx_power_dbm,
        temperature_c,
        voltage_mv,
        bias_current_ma,
        los_active,
        onu_id,
        reg_status_code,
        pon_uptime_seconds,
    })
}

/// Parses LAN IPv4 DHCP pool & DNS summary from `Localnet_LanMgrIpv4_DHCPBasicCfg_lua.lua`
/// (`OBJ_Br0AndDhcpsHosCfg_ID`).
pub(super) fn parse_dhcp_pool_config(xml: &str) -> Result<DhcpPoolConfig, RouterError> {
    let doc = parse_zte_xml(xml)?;
    check_doc_error(&doc)?;

    let inst = doc
        .instances("OBJ_Br0AndDhcpsHosCfg_ID")
        .first()
        .ok_or_else(|| {
            RouterError::ParseError("Missing DHCP server configuration in router response.".into())
        })?;

    Ok(DhcpPoolConfig {
        enabled: inst.get("ServerEnable").map(|s| s.trim()) == Some("1"),
        router_ip: non_empty(inst, "IPAddr").unwrap_or_default(),
        subnet_mask: non_empty(inst, "SubnetMask")
            .or_else(|| non_empty(inst, "SubMask"))
            .unwrap_or_else(|| "255.255.255.0".into()),
        min_address: non_empty(inst, "MinAddress").unwrap_or_default(),
        max_address: non_empty(inst, "MaxAddress").unwrap_or_default(),
        lease_time_seconds: parse_opt::<u64>(inst, "LeaseTime").unwrap_or(86_400),
        dns_server_1: non_empty(inst, "DNSServer1").unwrap_or_else(|| "0.0.0.0".into()),
        dns_server_2: non_empty(inst, "DNSServer2").unwrap_or_else(|| "0.0.0.0".into()),
        dns_server_source: non_empty(inst, "DnsServerSource").unwrap_or_else(|| "1".into()),
    })
}

/// Parses static DHCP IP reservations from `Localnet_LanMgrIpv4_DHCPStaticRule_lua.lua`
/// (`OBJ_DHCPBIND_ID`). Handles empty `<OBJ_DHCPBIND_ID></OBJ_DHCPBIND_ID>` cleanly.
pub(super) fn parse_dhcp_static_leases(xml: &str) -> Result<Vec<DhcpStaticLease>, RouterError> {
    let doc = parse_zte_xml(xml)?;
    check_doc_error(&doc)?;

    let mut leases = Vec::new();
    for inst in doc.instances("OBJ_DHCPBIND_ID") {
        let Some(id) = non_empty(inst, "_InstID") else {
            continue;
        };
        let mac_address = non_empty(inst, "MACAddr")
            .or_else(|| non_empty(inst, "MACAddress"))
            .map(|m| m.to_ascii_uppercase())
            .unwrap_or_default();
        let ip_address = non_empty(inst, "IPAddr")
            .or_else(|| non_empty(inst, "IPAddress"))
            .unwrap_or_default();
        if mac_address.is_empty() && ip_address.is_empty() {
            continue;
        }

        leases.push(DhcpStaticLease {
            id,
            name: non_empty(inst, "Name").unwrap_or_else(|| "Reserved Device".into()),
            mac_address,
            ip_address,
        });
    }

    Ok(leases)
}

/// Raw snapshot of one Wi-Fi radio from `wlan_wlanbasicadconf_lua.lua` (`OBJ_WLANSETTING_ID`),
/// preserving untouched firmware fields required when submitting an RF update POST.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) struct WifiRadioRfRaw {
    pub(super) config: WifiRadioRfConfig,
    pub(super) band_wire: String,
    pub(super) basic_data_rates: String,
    pub(super) op_data_rates: String,
    pub(super) mode_11n: String,
    pub(super) green_field: String,
    pub(super) side_band: String,
    pub(super) mu_mimo_enable: Option<String>,
    pub(super) country_code: String,
    pub(super) sgi_enabled: String,
    pub(super) beacon_interval: String,
    pub(super) preamble_type: String,
}

fn resolve_channel_list(
    doc: &ZteXmlDocument,
    country_code: &str,
    band_wire: &str,
    bandwidth: &str,
) -> Vec<String> {
    let channel_instances = doc.instances("OBJ_CHANNEL_ID");

    let find_matching = |want_bw: Option<&str>| -> Option<Vec<String>> {
        channel_instances.iter().find_map(|inst| {
            let cc = inst.get("CountryCode").map(|s| s.trim()).unwrap_or("");
            let b = inst.get("Band").map(|s| s.trim()).unwrap_or("");
            let bw = inst.get("BandWidth").map(|s| s.trim()).unwrap_or("");
            if !cc.eq_ignore_ascii_case(country_code) || !b.eq_ignore_ascii_case(band_wire) {
                return None;
            }
            if want_bw.is_some_and(|target_bw| !bw.eq_ignore_ascii_case(target_bw)) {
                return None;
            }
            let list: Vec<String> = inst
                .get("ChannelList")?
                .split(',')
                .map(str::trim)
                .filter(|ch| !ch.is_empty())
                .map(str::to_string)
                .collect();
            (!list.is_empty()).then_some(list)
        })
    };

    find_matching(Some(bandwidth))
        .or_else(|| find_matching(Some("Auto")))
        .or_else(|| find_matching(Some("20MHz")))
        .or_else(|| find_matching(None))
        .unwrap_or_default()
}

fn parse_tx_power_percent(raw: Option<&String>) -> u8 {
    let Some(text) = raw.map(|s| s.trim()) else {
        return 100;
    };
    if let Some(pct) = text
        .trim_end_matches('%')
        .trim()
        .parse::<u8>()
        .ok()
        .filter(|pct| (1..=100).contains(pct))
    {
        return pct;
    }
    match text.to_ascii_lowercase().as_str() {
        "low" => 25,
        "medium" => 50,
        "high" => 75,
        _ => 100,
    }
}

/// Parses per-band Wi-Fi RF settings and regulatory channel lists from
/// `wlan_wlanbasicadconf_lua.lua` (`OBJ_WLANSETTING_ID` + `OBJ_CHANNEL_ID`).
pub(super) fn parse_wifi_rf_configs(xml: &str) -> Result<Vec<WifiRadioRfRaw>, RouterError> {
    let doc = parse_zte_xml(xml)?;
    check_doc_error(&doc)?;

    let mut radios = Vec::new();
    for inst in doc.instances("OBJ_WLANSETTING_ID") {
        let Some(id) = non_empty(inst, "_InstID") else {
            continue;
        };

        let band_wire = non_empty(inst, "Band").unwrap_or_else(|| {
            if id == "DEV.WIFI.RD2" {
                "5GHz".into()
            } else {
                "2.4GHz".into()
            }
        });
        let band = if band_wire.contains("5G") || id == "DEV.WIFI.RD2" {
            WifiBand::Band5g
        } else {
            WifiBand::Band24g
        };

        let country_code = non_empty(inst, "CountryCode").unwrap_or_else(|| "PHI".into());
        let bandwidth = non_empty(inst, "BandWidth").unwrap_or_else(|| "Auto".into());
        let available_channels = resolve_channel_list(&doc, &country_code, &band_wire, &bandwidth);

        let config = WifiRadioRfConfig {
            id,
            band,
            auto_channel: inst.get("AutoChannelEnabled").map(|s| s.trim()) == Some("1"),
            auto_channel_skip_dfs: inst.get("AutoChannelSkipDFS").map(|s| s.trim()) == Some("1"),
            channel: non_empty(inst, "Channel").unwrap_or_else(|| "1".into()),
            available_channels,
            bandwidth,
            tx_power_percent: parse_tx_power_percent(inst.get("TxPower")),
            standard: non_empty(inst, "Standard").unwrap_or_default(),
        };

        radios.push(WifiRadioRfRaw {
            config,
            band_wire,
            basic_data_rates: non_empty(inst, "BasicDataRates").unwrap_or_default(),
            op_data_rates: non_empty(inst, "OpDataRates").unwrap_or_default(),
            mode_11n: non_empty(inst, "11nMode").unwrap_or_else(|| "1".into()),
            green_field: non_empty(inst, "GreenField").unwrap_or_else(|| "0".into()),
            side_band: non_empty(inst, "SideBand").unwrap_or_else(|| "AboveControlChannel".into()),
            mu_mimo_enable: non_empty(inst, "MUMIMOEnable"),
            country_code,
            sgi_enabled: non_empty(inst, "SGIEnabled").unwrap_or_else(|| "1".into()),
            beacon_interval: non_empty(inst, "BeaconInterval").unwrap_or_else(|| "100".into()),
            preamble_type: non_empty(inst, "PreambleType").unwrap_or_else(|| "0".into()),
        });
    }

    Ok(radios)
}

/// Raw DMZ host snapshot (`OBJ_FWDMZ_ID`) preserving `_InstID` for POST updates.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) struct DmzConfigRaw {
    pub(super) inst_id: String,
    pub(super) config: DmzConfig,
}

/// Parses IPv4 DMZ configuration from `firewall_dmz_lua.lua` (`OBJ_FWDMZ_ID`).
pub(super) fn parse_dmz_config(xml: &str) -> Result<DmzConfigRaw, RouterError> {
    let doc = parse_zte_xml(xml)?;
    check_doc_error(&doc)?;

    let inst = doc.instances("OBJ_FWDMZ_ID").first().ok_or_else(|| {
        RouterError::ParseError("Missing DMZ configuration in router response.".into())
    })?;

    Ok(DmzConfigRaw {
        inst_id: non_empty(inst, "_InstID").unwrap_or_else(|| "IGD.FWDMZ.FWDMZ1".into()),
        config: DmzConfig {
            enabled: inst.get("Enable").map(|s| s.trim()) == Some("1"),
            internal_client: non_empty(inst, "InternalClient").unwrap_or_default(),
            wan_interface: non_empty(inst, "WANCViewName").unwrap_or_else(|| "IGD.WANIF".into()),
        },
    })
}

/// Raw Firewall Level snapshot (`OBJ_FWLEVEL_ID`) preserving `_InstID` for POST updates.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) struct FirewallLevelRaw {
    pub(super) inst_id: String,
    pub(super) enabled: bool,
    pub(super) level: FirewallLevel,
}

/// Parses Firewall Level settings from `firewall_config_lua.lua` (`OBJ_FWLEVEL_ID`).
///
/// Maps ZTE wire value `"Middle"` (and `"Medium"` fallback) to [`FirewallLevel::Medium`].
pub(super) fn parse_firewall_level(xml: &str) -> Result<FirewallLevelRaw, RouterError> {
    let doc = parse_zte_xml(xml)?;
    check_doc_error(&doc)?;

    let inst = doc.instances("OBJ_FWLEVEL_ID").first().ok_or_else(|| {
        RouterError::ParseError("Missing firewall level configuration in router response.".into())
    })?;

    let level = match inst.get("Level").map(|s| s.trim()) {
        Some(v) if v.eq_ignore_ascii_case("Low") => FirewallLevel::Low,
        Some(v) if v.eq_ignore_ascii_case("High") => FirewallLevel::High,
        _ => FirewallLevel::Medium,
    };

    Ok(FirewallLevelRaw {
        inst_id: non_empty(inst, "_InstID").unwrap_or_else(|| "IGD".into()),
        enabled: inst.get("Enable").map(|s| s.trim()) == Some("1"),
        level,
    })
}

/// Raw Anti-DoS snapshot (`OBJ_FWDOS_ID`) preserving `_InstID` for POST updates.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) struct FirewallDosRaw {
    pub(super) inst_id: String,
    pub(super) enabled: bool,
    pub(super) threshold: u32,
}

/// Parses Anti-DoS settings from `firewall_dos_lua.lua` (`OBJ_FWDOS_ID`).
pub(super) fn parse_firewall_dos(xml: &str) -> Result<FirewallDosRaw, RouterError> {
    let doc = parse_zte_xml(xml)?;
    check_doc_error(&doc)?;

    let inst = doc.instances("OBJ_FWDOS_ID").first().ok_or_else(|| {
        RouterError::ParseError("Missing Anti-DoS configuration in router response.".into())
    })?;

    Ok(FirewallDosRaw {
        inst_id: non_empty(inst, "_InstID").unwrap_or_else(|| "IGD".into()),
        enabled: inst.get("Enable").map(|s| s.trim()) == Some("1"),
        threshold: parse_opt::<u32>(inst, "Threshold")
            .filter(|&v| v > 0)
            .unwrap_or(100),
    })
}

/// Raw UPnP IGD snapshot (`OBJ_UPNPCONFIG_ID`) preserving `_InstID` for POST updates.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) struct UpnpConfigRaw {
    pub(super) inst_id: String,
    pub(super) config: UpnpConfig,
}

/// Parses UPnP IGD configuration from `upnp_upnp_lua.lua` (`OBJ_UPNPCONFIG_ID`).
pub(super) fn parse_upnp_config(xml: &str) -> Result<UpnpConfigRaw, RouterError> {
    let doc = parse_zte_xml(xml)?;
    check_doc_error(&doc)?;

    let inst = doc.instances("OBJ_UPNPCONFIG_ID").first().ok_or_else(|| {
        RouterError::ParseError("Missing UPnP configuration in router response.".into())
    })?;

    Ok(UpnpConfigRaw {
        inst_id: non_empty(inst, "_InstID").unwrap_or_else(|| "IGD".into()),
        config: UpnpConfig {
            enabled: inst.get("EnableUPnPIGD").map(|s| s.trim()) == Some("1"),
            advertisement_period_minutes: parse_opt::<u32>(inst, "ADPeriod")
                .filter(|&v| v >= 4)
                .unwrap_or(30),
            ttl: parse_opt::<u32>(inst, "TTL")
                .filter(|&v| v > 0)
                .unwrap_or(4),
        },
    })
}

/// Raw global filter policy (`OBJ_FWBASE_ID`) preserving `MacFilterEnable` and `MacFilterTarget`
/// so updating URL filter settings never clobbers MAC filter policy state.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) struct UrlFilterGlobalRaw {
    pub(super) inst_id: String,
    pub(super) mac_filter_enable: String,
    pub(super) mac_filter_target: String,
    pub(super) url_filter_enabled: bool,
    pub(super) url_filter_mode: UrlFilterMode,
}

/// Parses global URL filter policy from `firewall_filterglobal_lua.lua` (`OBJ_FWBASE_ID`).
pub(super) fn parse_url_filter_global(xml: &str) -> Result<UrlFilterGlobalRaw, RouterError> {
    let doc = parse_zte_xml(xml)?;
    check_doc_error(&doc)?;

    let inst = doc.instances("OBJ_FWBASE_ID").first().ok_or_else(|| {
        RouterError::ParseError(
            "Missing URL filter policy configuration in router response.".into(),
        )
    })?;

    let mode = match inst.get("UrlFilterTarget").map(|s| s.trim()) {
        Some("1") => UrlFilterMode::Whitelist,
        _ => UrlFilterMode::Blacklist,
    };

    Ok(UrlFilterGlobalRaw {
        inst_id: non_empty(inst, "_InstID").unwrap_or_else(|| "IGD".into()),
        mac_filter_enable: non_empty(inst, "MacFilterEnable").unwrap_or_else(|| "0".into()),
        mac_filter_target: non_empty(inst, "MacFilterTarget").unwrap_or_else(|| "Discard".into()),
        url_filter_enabled: inst.get("UrlFilterEnable").map(|s| s.trim()) == Some("1"),
        url_filter_mode: mode,
    })
}

/// Parses URL filter rules from `firewall_urlfilter_m.lua` (`OBJ_FWURL_ID`).
pub(super) fn parse_url_filter_rules(xml: &str) -> Result<Vec<UrlFilterRule>, RouterError> {
    let doc = parse_zte_xml(xml)?;
    check_doc_error(&doc)?;

    let mut rules = Vec::new();
    for inst in doc.instances("OBJ_FWURL_ID") {
        let Some(id) = non_empty(inst, "_InstID") else {
            continue;
        };
        let name = non_empty(inst, "Name").unwrap_or_default();
        let url = non_empty(inst, "Url")
            .or_else(|| non_empty(inst, "URL"))
            .unwrap_or_default();
        rules.push(UrlFilterRule { id, name, url });
    }

    Ok(rules)
}

/// Sanitizes multiline router text output by normalizing `\r\n`/`\r` to `\n` and stripping
/// ASCII/Unicode control characters other than `\n`.
fn sanitize_multiline_text(raw: &str) -> String {
    let normalized = raw.replace("\r\n", "\n").replace('\r', "\n");
    let mut out = String::with_capacity(normalized.len());
    for ch in normalized.chars() {
        if ch == '\n' {
            out.push('\n');
        } else if ch == '\t' {
            out.push(' ');
        } else if !ch.is_control() {
            out.push(ch);
        }
    }
    out
}

/// Raw snapshot of router-side ping diagnostic state (`networkdiag_ping_lua.lua` `OBJ_DEVPING_ID`).
#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) struct RouterPingRaw {
    pub(super) diagnostics_state: String,
    pub(super) ping_ack: String,
}

impl RouterPingRaw {
    pub(super) fn is_pending(&self) -> bool {
        self.diagnostics_state.eq_ignore_ascii_case("Requested")
            || self.ping_ack.trim().eq_ignore_ascii_case("NULL")
    }

    pub(super) fn clean_output(&self) -> String {
        let trimmed = self.ping_ack.trim();
        if trimmed.is_empty() || trimmed.eq_ignore_ascii_case("NULL") {
            return String::new();
        }
        sanitize_multiline_text(trimmed)
    }
}

/// Parses router-side ping diagnostic output from `networkdiag_ping_lua.lua` (`OBJ_DEVPING_ID`).
pub(super) fn parse_router_ping(xml: &str) -> Result<RouterPingRaw, RouterError> {
    let doc = parse_zte_xml(xml)?;
    check_doc_error(&doc)?;

    let inst = doc.instances("OBJ_DEVPING_ID").first().ok_or_else(|| {
        RouterError::ParseError("Missing ping diagnostic state in router response.".into())
    })?;

    Ok(RouterPingRaw {
        diagnostics_state: non_empty(inst, "DiagnosticsState").unwrap_or_default(),
        ping_ack: inst.get("PingAck").cloned().unwrap_or_default(),
    })
}

/// Raw snapshot of router-side traceroute diagnostic state (`networkdiag_traceroute_lua.lua` `OBJ_TRACERT_ID`).
#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) struct RouterTracerouteRaw {
    pub(super) max_hop_count: String,
    pub(super) timeout: String,
    pub(super) protocol: String,
    pub(super) flag: String,
    pub(super) diagnostics_state: String,
    pub(super) result: String,
}

impl RouterTracerouteRaw {
    pub(super) fn is_pending(&self) -> bool {
        self.flag.trim() == "1" || self.diagnostics_state.eq_ignore_ascii_case("Requested")
    }

    pub(super) fn clean_output(&self) -> String {
        let trimmed = self.result.trim();
        if trimmed.is_empty() || trimmed.eq_ignore_ascii_case("NULL") {
            return String::new();
        }
        sanitize_multiline_text(trimmed)
    }
}

/// Parses router-side traceroute diagnostic output from `networkdiag_traceroute_lua.lua` (`OBJ_TRACERT_ID`).
pub(super) fn parse_router_traceroute(xml: &str) -> Result<RouterTracerouteRaw, RouterError> {
    let doc = parse_zte_xml(xml)?;
    check_doc_error(&doc)?;

    let inst = doc.instances("OBJ_TRACERT_ID").first().ok_or_else(|| {
        RouterError::ParseError("Missing traceroute diagnostic state in router response.".into())
    })?;

    Ok(RouterTracerouteRaw {
        max_hop_count: non_empty(inst, "MaxHopCount").unwrap_or_else(|| "30".into()),
        timeout: non_empty(inst, "Timeout").unwrap_or_else(|| "5000".into()),
        protocol: non_empty(inst, "Protocol").unwrap_or_else(|| "UDP".into()),
        flag: non_empty(inst, "Flag").unwrap_or_else(|| "0".into()),
        diagnostics_state: non_empty(inst, "DiagnosticsState").unwrap_or_default(),
        result: inst.get("Result").cloned().unwrap_or_default(),
    })
}

const MAX_SYSLOG_LINES: usize = 500;
const MAX_SYSLOG_BYTES: usize = 64 * 1024;

/// Parses and bounds the router syslog from `log_syslogmgr_lua.lua` (`OBJ_LOG_ID`).
///
/// Security & stability invariant:
/// - Strips control characters other than `\n`.
/// - Retains at most the latest 500 lines and at most 64 KB so oversized router logs
///   never stall Tauri IPC serialization or WebView rendering.
pub(super) fn parse_router_syslog(xml: &str) -> Result<RouterLogState, RouterError> {
    let doc = parse_zte_xml(xml)?;
    check_doc_error(&doc)?;

    let inst = doc.instances("OBJ_LOG_ID").first().ok_or_else(|| {
        RouterError::ParseError("Missing system log configuration in router response.".into())
    })?;

    let enabled = inst.get("LogEnable").map(|s| s.trim()) == Some("1");
    let level = parse_opt::<u8>(inst, "LogLevel").unwrap_or(4);
    let raw_log = inst.get("logStr").map(String::as_str).unwrap_or("");
    let sanitized = sanitize_multiline_text(raw_log);

    let all_lines: Vec<String> = sanitized
        .lines()
        .map(|line| line.trim_end().to_string())
        .filter(|line| !line.is_empty())
        .collect();

    let start_idx = all_lines.len().saturating_sub(MAX_SYSLOG_LINES);
    let mut selected: Vec<String> = Vec::new();
    let mut total_bytes: usize = 0;

    // Walk backwards from the newest line so the 64 KB cap always preserves the latest entries.
    for line in all_lines[start_idx..].iter().rev() {
        let separator = usize::from(!selected.is_empty());
        if total_bytes + separator + line.len() <= MAX_SYSLOG_BYTES {
            selected.push(line.clone());
            total_bytes += separator + line.len();
        } else if selected.is_empty() {
            // Single final line exceeds 64 KB: keep its trailing UTF-8-safe slice.
            let mut cut = line.len().saturating_sub(MAX_SYSLOG_BYTES);
            while cut < line.len() && !line.is_char_boundary(cut) {
                cut += 1;
            }
            selected.push(line[cut..].to_string());
            break;
        } else {
            break;
        }
    }
    selected.reverse();

    let raw_text = selected.join("\n");
    Ok(RouterLogState {
        enabled,
        level,
        entries: selected,
        raw_text,
    })
}

/// Metadata for a DDNS provider option parsed from the `ddns` `menuView` `<select id="Provider">`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) struct DdnsProviderOption {
    pub(super) name: String,
    pub(super) service_inst: String,
    pub(super) service_url: String,
    pub(super) service_port: String,
}

/// Decodes basic HTML numeric (`&#68;`, `&#x44;`) and named entities used in ZTE `menuView` HTML attributes.
fn decode_html_entities(raw: &str) -> String {
    let mut out = String::with_capacity(raw.len());
    let mut rest = raw;
    while let Some(amp_idx) = rest.find('&') {
        out.push_str(&rest[..amp_idx]);
        let after_amp = &rest[amp_idx + 1..];
        let Some(semi_idx) = after_amp.find(';') else {
            out.push('&');
            rest = after_amp;
            continue;
        };
        let entity = &after_amp[..semi_idx];
        let decoded_char = if let Some(hex) = entity
            .strip_prefix("#x")
            .or_else(|| entity.strip_prefix("#X"))
        {
            u32::from_str_radix(hex, 16).ok().and_then(char::from_u32)
        } else if let Some(dec) = entity.strip_prefix('#') {
            dec.parse::<u32>().ok().and_then(char::from_u32)
        } else {
            match entity {
                "amp" => Some('&'),
                "lt" => Some('<'),
                "gt" => Some('>'),
                "quot" => Some('"'),
                "apos" => Some('\''),
                _ => None,
            }
        };

        if let Some(ch) = decoded_char {
            out.push(ch);
            rest = &after_amp[semi_idx + 1..];
        } else {
            out.push('&');
            rest = after_amp;
        }
    }
    out.push_str(rest);
    out
}

/// Extracts an HTML attribute value (case-insensitive name, single- or double-quoted) from an element start tag.
fn extract_html_attr(tag_attrs: &str, attr_name: &str) -> Option<String> {
    let lower_tag = tag_attrs.to_ascii_lowercase();
    let lower_name = attr_name.to_ascii_lowercase();
    let mut offset = 0;

    while let Some(rel_pos) = lower_tag[offset..].find(&lower_name) {
        let pos = offset + rel_pos;
        let boundary_ok = pos == 0
            || !lower_tag.as_bytes()[pos - 1].is_ascii_alphanumeric()
                && lower_tag.as_bytes()[pos - 1] != b'-'
                && lower_tag.as_bytes()[pos - 1] != b'_';
        let after_name = &tag_attrs[pos + lower_name.len()..];
        if boundary_ok {
            let trimmed = after_name.trim_start();
            if let Some(after_eq) = trimmed.strip_prefix('=') {
                let val_start = after_eq.trim_start();
                let quote = val_start.as_bytes().first().copied()?;
                if quote == b'\'' || quote == b'"' {
                    let inner = &val_start[1..];
                    let end = inner.find(quote as char)?;
                    return Some(decode_html_entities(&inner[..end]));
                }
            }
        }
        offset = pos + lower_name.len();
    }
    None
}

/// Parses the `<select id="Provider">` options from the ZTE `ddns` `menuView` HTML.
pub(super) fn parse_ddns_providers_from_html(html: &str) -> Vec<DdnsProviderOption> {
    let select_marker = "id=\"Provider\"";
    let Some(marker_pos) = html.find(select_marker) else {
        return Vec::new();
    };
    let Some(open_end) = html[marker_pos..].find('>') else {
        return Vec::new();
    };
    let body_start = marker_pos + open_end + 1;
    let body_slice = &html[body_start..];
    let body_end = body_slice.find("</select>").unwrap_or(body_slice.len());
    let options_html = &body_slice[..body_end];

    let mut providers = Vec::new();
    let mut cursor = options_html;
    while let Some(opt_start) = cursor.find("<option") {
        let after_opt = &cursor[opt_start + "<option".len()..];
        let Some(tag_end) = after_opt.find('>') else {
            break;
        };
        let attrs = &after_opt[..tag_end];
        let name = extract_html_attr(attrs, "value").unwrap_or_default();
        let trimmed_name = name.trim();
        if !trimmed_name.is_empty() {
            providers.push(DdnsProviderOption {
                name: trimmed_name.to_string(),
                service_inst: extract_html_attr(attrs, "serviceInst")
                    .unwrap_or_else(|| "IGD.DDNSS1".into()),
                service_url: extract_html_attr(attrs, "serviceUrl").unwrap_or_default(),
                service_port: extract_html_attr(attrs, "servicePort")
                    .unwrap_or_else(|| "80".into()),
            });
        }
        cursor = &after_opt[tag_end + 1..];
    }

    providers
}

/// Raw Dynamic DNS snapshot (`OBJ_DDNSCLIENT_ID`) preserving `_InstID`, `Interface`,
/// `<encode>Password</encode>` metadata, and optional in-memory password for password-preserving
/// updates without ever exposing plaintext passwords to the WebView.
#[derive(Clone, PartialEq, Eq)]
pub(super) struct DdnsConfigRaw {
    pub(super) inst_id: String,
    pub(super) enabled: bool,
    pub(super) provider: String,
    pub(super) username: String,
    pub(super) domain_name: String,
    pub(super) status: String,
    pub(super) interface_id: String,
    pub(super) has_password: bool,
    pub(super) existing_password: Option<String>,
    pub(super) password_encoded: bool,
}

impl fmt::Debug for DdnsConfigRaw {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("DdnsConfigRaw")
            .field("inst_id", &self.inst_id)
            .field("enabled", &self.enabled)
            .field("provider", &self.provider)
            .field("username", &self.username)
            .field("domain_name", &self.domain_name)
            .field("status", &self.status)
            .field("interface_id", &self.interface_id)
            .field("has_password", &self.has_password)
            .field(
                "existing_password",
                &self.existing_password.as_ref().map(|_| "[REDACTED]"),
            )
            .field("password_encoded", &self.password_encoded)
            .finish()
    }
}

/// Parses DDNS configuration from `ddns_lua.lua` (`OBJ_DDNSCLIENT_ID`), optionally decrypting
/// an AES-encoded `Password` in memory when `session_token` is supplied.
pub(super) fn parse_ddns_config_with_token(
    xml: &str,
    session_token: Option<&str>,
) -> Result<DdnsConfigRaw, RouterError> {
    let doc = parse_zte_xml(xml)?;
    check_doc_error(&doc)?;

    let inst = doc.instances("OBJ_DDNSCLIENT_ID").first().ok_or_else(|| {
        RouterError::ParseError("Missing DDNS configuration in router response.".into())
    })?;

    let password_encoded = doc.encoded_fields.contains("Password");
    let raw_password = inst
        .get("Password")
        .map(String::as_str)
        .filter(|s| !s.is_empty());
    let has_password = raw_password.is_some();

    let existing_password = raw_password.map(|raw| {
        let decoded = if password_encoded {
            session_token
                .and_then(|tok| crypto::decode_get_value(raw, tok))
                .filter(|d| !d.is_empty() && d.bytes().all(|b| (0x20..=0x7E).contains(&b)))
        } else {
            None
        };
        decoded.unwrap_or_else(|| raw.to_string())
    });

    Ok(DdnsConfigRaw {
        inst_id: non_empty(inst, "_InstID").unwrap_or_else(|| "IGD.DDNSC1".into()),
        enabled: inst.get("Enable").map(|s| s.trim()) == Some("1"),
        provider: non_empty(inst, "Service").unwrap_or_default(),
        username: non_empty(inst, "Username").unwrap_or_default(),
        domain_name: non_empty(inst, "DomainName").unwrap_or_default(),
        status: non_empty(inst, "Status").unwrap_or_else(|| "Disconnected".into()),
        interface_id: non_empty(inst, "Interface").unwrap_or_default(),
        has_password,
        existing_password,
        password_encoded,
    })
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
    const FIXTURE_PON_OPTICAL_INFO: &str = include_str!("fixtures/pon_optical_info.xml");
    const FIXTURE_DHCP_BASIC_CFG: &str = include_str!("fixtures/dhcp_basic_cfg.xml");
    const FIXTURE_DHCP_STATIC_RULES: &str = include_str!("fixtures/dhcp_static_rules.xml");
    const FIXTURE_WIFI_RF_CONFIG: &str = include_str!("fixtures/wifi_rf_config.xml");
    const FIXTURE_FIREWALL_DMZ_DOS: &str = include_str!("fixtures/firewall_dmz_dos.xml");
    const FIXTURE_UPNP_CONFIG: &str = include_str!("fixtures/upnp_config.xml");
    const FIXTURE_URL_FILTER_GLOBAL: &str = include_str!("fixtures/url_filter_global.xml");
    const FIXTURE_URL_FILTER_RULES: &str = include_str!("fixtures/url_filter_rules.xml");
    const FIXTURE_ROUTER_PING: &str = include_str!("fixtures/router_ping.xml");
    const FIXTURE_ROUTER_TRACEROUTE: &str = include_str!("fixtures/router_traceroute.xml");
    const FIXTURE_ROUTER_SYSLOG: &str = include_str!("fixtures/router_syslog.xml");
    const FIXTURE_DDNS_CONFIG: &str = include_str!("fixtures/ddns_config.xml");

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
    fn preserves_sibling_zte_model_names_and_maps_missing_tag_errors_to_unsupported_feature() {
        for sibling_model in ["F670", "F680", "F6600P", "F6605P"] {
            let xml = format!(
                r#"<ajax_response_xml_root>
                    <IF_ERRORSTR>SUCC</IF_ERRORSTR>
                    <OBJ_DEVINFO_ID>
                        <Instance>
                            <ParaName>ModelName</ParaName><ParaValue>{sibling_model}</ParaValue>
                            <ParaName>SoftwareVer</ParaName><ParaValue>V9.1.10P1N2</ParaValue>
                        </Instance>
                    </OBJ_DEVINFO_ID>
                </ajax_response_xml_root>"#
            );
            let (info, _) = parse_router_status(&xml, "http://192.168.100.1")
                .expect("sibling ZTE model XML should parse");
            assert_eq!(info.model, sibling_model);
            assert_eq!(info.gateway_url, "http://192.168.100.1");
            assert_eq!(info.capabilities.adapter_id, "zte_lua_v9");
        }

        // Missing _tag markers map to UnsupportedFeature (distinct from SessionExpired & ParseError).
        for marker in ["NoSuchPage", "InvalidTag", "NoSuchTag", "NotSupported"] {
            let err_xml = format!(
                "<ajax_response_xml_root><IF_ERRORSTR>{marker}</IF_ERRORSTR></ajax_response_xml_root>"
            );
            assert!(is_unsupported_tag_body(&err_xml));
            assert!(matches!(
                check_xml_error(&err_xml),
                Err(RouterError::UnsupportedFeature(_))
            ));

            let err_json = format!(r#"{{"IF_ERRORSTR":"{marker}"}}"#);
            assert!(is_unsupported_tag_body(&err_json));
            assert!(matches!(
                check_xml_error(&err_json),
                Err(RouterError::UnsupportedFeature(_))
            ));
        }

        assert!(is_unsupported_tag_body(
            "<html><body>NoSuchPage</body></html>"
        ));
        assert!(!is_unsupported_tag_body(FIXTURE_SESSION_TIMEOUT));
        assert!(!is_unsupported_tag_body(FIXTURE_ROUTER_STATUS));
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
        assert_eq!(
            parse_pon_optical_info(FIXTURE_SESSION_TIMEOUT),
            Err(RouterError::SessionExpired)
        );
        assert_eq!(
            parse_dhcp_pool_config(FIXTURE_SESSION_TIMEOUT),
            Err(RouterError::SessionExpired)
        );
        assert_eq!(
            parse_dhcp_static_leases(FIXTURE_SESSION_TIMEOUT),
            Err(RouterError::SessionExpired)
        );
        assert_eq!(
            parse_wifi_rf_configs(FIXTURE_SESSION_TIMEOUT),
            Err(RouterError::SessionExpired)
        );
        assert_eq!(
            parse_dmz_config(FIXTURE_SESSION_TIMEOUT),
            Err(RouterError::SessionExpired)
        );
        assert_eq!(
            parse_firewall_level(FIXTURE_SESSION_TIMEOUT),
            Err(RouterError::SessionExpired)
        );
        assert_eq!(
            parse_firewall_dos(FIXTURE_SESSION_TIMEOUT),
            Err(RouterError::SessionExpired)
        );
        assert_eq!(
            parse_upnp_config(FIXTURE_SESSION_TIMEOUT),
            Err(RouterError::SessionExpired)
        );
        assert_eq!(
            parse_url_filter_global(FIXTURE_SESSION_TIMEOUT),
            Err(RouterError::SessionExpired)
        );
        assert_eq!(
            parse_url_filter_rules(FIXTURE_SESSION_TIMEOUT),
            Err(RouterError::SessionExpired)
        );
        assert_eq!(
            parse_router_ping(FIXTURE_SESSION_TIMEOUT),
            Err(RouterError::SessionExpired)
        );
        assert_eq!(
            parse_router_traceroute(FIXTURE_SESSION_TIMEOUT),
            Err(RouterError::SessionExpired)
        );
        assert_eq!(
            parse_router_syslog(FIXTURE_SESSION_TIMEOUT),
            Err(RouterError::SessionExpired)
        );
        assert_eq!(
            parse_ddns_config_with_token(FIXTURE_SESSION_TIMEOUT, None),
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

    #[test]
    fn parses_pon_optical_info_fixture_los_and_missing_fields() {
        let info = parse_pon_optical_info(FIXTURE_PON_OPTICAL_INFO)
            .expect("should parse PON optical info fixture");
        assert_eq!(info.rx_power_dbm, Some(-21.42));
        assert_eq!(info.tx_power_dbm, Some(2.31));
        assert_eq!(info.temperature_c, Some(44.8));
        assert_eq!(info.voltage_mv, Some(3260.0));
        assert_eq!(info.bias_current_ma, Some(13.8));
        assert!(!info.los_active);
        assert_eq!(info.onu_id, Some(12));
        assert_eq!(info.reg_status_code, Some(5));
        assert_eq!(info.pon_uptime_seconds, Some(345_600));

        // LOS active clears Rx/Tx optical power while preserving module health & state
        let los_xml = "<ajax_response_xml_root><IF_ERRORSTR>SUCC</IF_ERRORSTR>\
            <OBJ_PON_OPTICALPARA_ID><Instance><ParaName>RxPower</ParaName><ParaValue>-40.0</ParaValue><ParaName>TxPower</ParaName><ParaValue>-40.0</ParaValue><ParaName>Temp</ParaName><ParaValue>42.5</ParaValue><ParaName>Volt</ParaName><ParaValue>3240</ParaValue><ParaName>Current</ParaName><ParaValue>0.0</ParaValue></Instance></OBJ_PON_OPTICALPARA_ID>\
            <OBJ_LOS_INFO_ID><Instance><ParaName>LosInfo</ParaName><ParaValue>1</ParaValue></Instance></OBJ_LOS_INFO_ID>\
            <OBJ_GPONREGSTATUS_ID><Instance><ParaName>RegStatus</ParaName><ParaValue>2</ParaValue></Instance></OBJ_GPONREGSTATUS_ID>\
            </ajax_response_xml_root>";
        let los_info = parse_pon_optical_info(los_xml).expect("should parse LOS optical xml");
        assert!(los_info.los_active);
        assert_eq!(los_info.rx_power_dbm, None);
        assert_eq!(los_info.tx_power_dbm, None);
        assert_eq!(los_info.temperature_c, Some(42.5));
        assert_eq!(los_info.voltage_mv, Some(3240.0));
        assert_eq!(los_info.bias_current_ma, Some(0.0));
        assert_eq!(los_info.onu_id, None);
        assert_eq!(los_info.reg_status_code, Some(2));
        assert_eq!(los_info.pon_uptime_seconds, None);

        // Missing optional fields and non-finite strings return None cleanly
        let sparse_xml = "<ajax_response_xml_root><IF_ERRORSTR>SUCC</IF_ERRORSTR>\
            <OBJ_PON_OPTICALPARA_ID><Instance><ParaName>RxPower</ParaName><ParaValue>NaN</ParaValue><ParaName>TxPower</ParaName><ParaValue>--</ParaValue></Instance></OBJ_PON_OPTICALPARA_ID>\
            </ajax_response_xml_root>";
        let sparse = parse_pon_optical_info(sparse_xml).expect("should parse sparse optical xml");
        assert!(!sparse.los_active);
        assert_eq!(sparse.rx_power_dbm, None);
        assert_eq!(sparse.tx_power_dbm, None);
        assert_eq!(sparse.temperature_c, None);
        assert_eq!(sparse.voltage_mv, None);
        assert_eq!(sparse.bias_current_ma, None);
        assert_eq!(sparse.onu_id, None);
        assert_eq!(sparse.reg_status_code, None);
        assert_eq!(sparse.pon_uptime_seconds, None);
    }

    #[test]
    fn parses_dhcp_pool_and_static_leases_fixtures() {
        let pool =
            parse_dhcp_pool_config(FIXTURE_DHCP_BASIC_CFG).expect("should parse DHCP pool config");
        assert!(pool.enabled);
        assert_eq!(pool.router_ip, "192.168.1.1");
        assert_eq!(pool.subnet_mask, "255.255.255.0");
        assert_eq!(pool.min_address, "192.168.1.2");
        assert_eq!(pool.max_address, "192.168.1.254");
        assert_eq!(pool.lease_time_seconds, 86_400);
        assert_eq!(pool.dns_server_1, "192.168.1.1");
        assert_eq!(pool.dns_server_2, "1.1.1.1");
        assert_eq!(pool.dns_server_source, "1");

        let leases = parse_dhcp_static_leases(FIXTURE_DHCP_STATIC_RULES)
            .expect("should parse static DHCP leases");
        assert_eq!(leases.len(), 2);
        assert_eq!(leases[0].id, "DEV.V4DHCP.Server.Pool1.Bind1");
        assert_eq!(leases[0].name, "Home NAS");
        assert_eq!(leases[0].mac_address, "02:00:00:00:01:50");
        assert_eq!(leases[0].ip_address, "192.168.1.50");
        assert_eq!(leases[1].id, "DEV.V4DHCP.Server.Pool1.Bind2");

        let empty_xml = "<ajax_response_xml_root><IF_ERRORSTR>SUCC</IF_ERRORSTR><OBJ_DHCPBIND_ID></OBJ_DHCPBIND_ID></ajax_response_xml_root>";
        assert!(parse_dhcp_static_leases(empty_xml).unwrap().is_empty());
    }

    #[test]
    fn parses_wifi_rf_firewall_dmz_and_upnp_fixtures() {
        let radios =
            parse_wifi_rf_configs(FIXTURE_WIFI_RF_CONFIG).expect("should parse Wi-Fi RF configs");
        assert_eq!(radios.len(), 2);

        assert_eq!(radios[0].config.id, "DEV.WIFI.RD1");
        assert_eq!(radios[0].config.band, WifiBand::Band24g);
        assert!(radios[0].config.auto_channel);
        assert!(!radios[0].config.auto_channel_skip_dfs);
        assert_eq!(radios[0].config.channel, "6");
        assert_eq!(radios[0].config.bandwidth, "40MHz");
        assert_eq!(radios[0].config.tx_power_percent, 100);
        assert_eq!(radios[0].config.standard, "b,g,n");
        assert_eq!(radios[0].config.available_channels.len(), 11);
        assert_eq!(radios[0].country_code, "PHI");

        assert_eq!(radios[1].config.id, "DEV.WIFI.RD2");
        assert_eq!(radios[1].config.band, WifiBand::Band5g);
        assert!(!radios[1].config.auto_channel);
        assert!(radios[1].config.auto_channel_skip_dfs);
        assert_eq!(radios[1].config.channel, "149");
        assert_eq!(radios[1].config.bandwidth, "80MHz");
        assert_eq!(radios[1].config.tx_power_percent, 80);
        assert_eq!(radios[1].config.standard, "a,n,ac");
        assert!(radios[1].config.available_channels.contains(&"149".into()));

        let dmz = parse_dmz_config(FIXTURE_FIREWALL_DMZ_DOS).expect("should parse DMZ config");
        assert_eq!(dmz.inst_id, "IGD.FWDMZ.FWDMZ1");
        assert!(!dmz.config.enabled);
        assert_eq!(dmz.config.internal_client, "192.168.1.50");
        assert_eq!(dmz.config.wan_interface, "IGD.WANIF");

        let fw =
            parse_firewall_level(FIXTURE_FIREWALL_DMZ_DOS).expect("should parse firewall level");
        assert_eq!(fw.inst_id, "IGD");
        assert!(fw.enabled);
        assert_eq!(fw.level, FirewallLevel::Medium);

        let dos =
            parse_firewall_dos(FIXTURE_FIREWALL_DMZ_DOS).expect("should parse Anti-DoS config");
        assert_eq!(dos.inst_id, "IGD");
        assert!(dos.enabled);
        assert_eq!(dos.threshold, 100);

        let upnp = parse_upnp_config(FIXTURE_UPNP_CONFIG).expect("should parse UPnP config");
        assert_eq!(upnp.inst_id, "IGD");
        assert!(!upnp.config.enabled);
        assert_eq!(upnp.config.advertisement_period_minutes, 30);
        assert_eq!(upnp.config.ttl, 4);
    }

    #[test]
    fn parses_group2_wave2_fixtures_and_bounds_syslog_and_redacts_ddns_debug() {
        let global = parse_url_filter_global(FIXTURE_URL_FILTER_GLOBAL)
            .expect("should parse URL filter global policy");
        assert_eq!(global.inst_id, "IGD");
        assert_eq!(global.mac_filter_enable, "1");
        assert_eq!(global.mac_filter_target, "Discard");
        assert!(global.url_filter_enabled);
        assert_eq!(global.url_filter_mode, UrlFilterMode::Blacklist);

        let rules = parse_url_filter_rules(FIXTURE_URL_FILTER_RULES)
            .expect("should parse URL filter rules");
        assert_eq!(rules.len(), 2);
        assert_eq!(rules[0].id, "IGD.FWURL1");
        assert_eq!(rules[0].name, "Block Ads");
        assert_eq!(rules[0].url, "ads.example.org");
        assert_eq!(rules[1].url, "tracker.example.net/pixel");

        let empty_url_xml = "<ajax_response_xml_root><IF_ERRORSTR>SUCC</IF_ERRORSTR><OBJ_FWURL_ID></OBJ_FWURL_ID></ajax_response_xml_root>";
        assert!(parse_url_filter_rules(empty_url_xml).unwrap().is_empty());

        let ping = parse_router_ping(FIXTURE_ROUTER_PING).expect("should parse router ping");
        assert!(!ping.is_pending());
        assert!(ping.clean_output().contains("PING 1.1.1.1"));
        assert!(ping.clean_output().contains("0% packet loss"));

        let tr = parse_router_traceroute(FIXTURE_ROUTER_TRACEROUTE)
            .expect("should parse router traceroute");
        assert!(!tr.is_pending());
        assert_eq!(tr.max_hop_count, "30");
        assert_eq!(tr.timeout, "5000");
        assert_eq!(tr.protocol, "UDP");
        assert!(tr.clean_output().contains("traceroute to 1.1.1.1"));

        let logs = parse_router_syslog(FIXTURE_ROUTER_SYSLOG).expect("should parse router syslog");
        assert!(logs.enabled);
        assert_eq!(logs.level, 4);
        assert_eq!(logs.entries.len(), 4);
        assert_eq!(
            logs.entries[0],
            "2026-01-15T08:00:01Z [Notice] System boot completed normally"
        );
        assert!(logs.raw_text.contains("PON optical link synchronized"));

        // Verify syslog sanitizer strips control chars and caps to 500 lines / 64 KB
        let mut huge_lines = String::new();
        for idx in 0..650 {
            huge_lines.push_str(&format!("line-{idx:04} \x07\x1b[31mmsg\r\n"));
        }
        let huge_xml = format!(
            "<ajax_response_xml_root><IF_ERRORSTR>SUCC</IF_ERRORSTR><OBJ_LOG_ID><Instance><ParaName>_InstID</ParaName><ParaValue>IGD</ParaValue><ParaName>LogEnable</ParaName><ParaValue>1</ParaValue><ParaName>LogLevel</ParaName><ParaValue>6</ParaValue><ParaName>logStr</ParaName><ParaValue>{huge_lines}</ParaValue></Instance></OBJ_LOG_ID></ajax_response_xml_root>"
        );
        let bounded = parse_router_syslog(&huge_xml).expect("bounded syslog should parse");
        assert_eq!(bounded.entries.len(), MAX_SYSLOG_LINES);
        assert!(bounded.raw_text.len() <= MAX_SYSLOG_BYTES);
        assert_eq!(bounded.entries[0], "line-0150 [31mmsg");
        assert_eq!(bounded.entries[499], "line-0649 [31mmsg");
        assert!(!bounded.raw_text.contains('\x07'));
        assert!(!bounded.raw_text.contains('\x1b'));
        assert!(!bounded.raw_text.contains('\r'));

        // Verify DDNS fixture parsing, <encode>Password</encode> detection, and Debug redaction
        let ddns = parse_ddns_config_with_token(FIXTURE_DDNS_CONFIG, None)
            .expect("should parse DDNS config");
        assert_eq!(ddns.inst_id, "IGD.DDNSC1");
        assert!(ddns.enabled);
        assert_eq!(ddns.provider, "No-IP");
        assert_eq!(ddns.username, "homeuser");
        assert_eq!(ddns.domain_name, "home.example.net");
        assert_eq!(ddns.status, "Connected");
        assert_eq!(ddns.interface_id, "DEV.IP.IF3");
        assert!(ddns.has_password);
        assert!(ddns.password_encoded);
        let ddns_debug = format!("{ddns:?}");
        assert!(!ddns_debug.contains("ExampleDdnsPass!"));
        assert!(ddns_debug.contains("[REDACTED]"));

        // Verify HTML entity-encoded DDNS provider options parser
        let sample_ddns_html = r#"
<select class="PostIgnore selectNorm" id="Provider" name="Provider">
<option serviceInst='IGD.DDNSS1' serviceUrl='&#104;&#116;&#116;&#112;&#58;&#47;&#47;&#119;&#119;&#119;&#46;&#100;&#121;&#110;&#100;&#110;&#115;&#46;&#99;&#111;&#109;' servicePort='&#56;&#48;' value='&#68;&#121;&#110;&#68;&#78;&#83;'>&#68;&#121;&#110;&#68;&#78;&#83;</option>
<option serviceInst='IGD.DDNSS3' serviceUrl='&#104;&#116;&#116;&#112;&#58;&#47;&#47;&#119;&#119;&#119;&#46;&#110;&#111;&#45;&#105;&#112;&#46;&#99;&#111;&#109;' servicePort='&#56;&#48;' value='&#78;&#111;&#45;&#73;&#80;'>&#78;&#111;&#45;&#73;&#80;</option>
</select>"#;
        let providers = parse_ddns_providers_from_html(sample_ddns_html);
        assert_eq!(providers.len(), 2);
        assert_eq!(providers[0].name, "DynDNS");
        assert_eq!(providers[0].service_inst, "IGD.DDNSS1");
        assert_eq!(providers[0].service_url, "http://www.dyndns.com");
        assert_eq!(providers[0].service_port, "80");
        assert_eq!(providers[1].name, "No-IP");
        assert_eq!(providers[1].service_inst, "IGD.DDNSS3");
        assert_eq!(providers[1].service_url, "http://www.no-ip.com");
    }
}
