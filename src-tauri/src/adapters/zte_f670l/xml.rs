use std::collections::{HashMap, HashSet};

use quick_xml::Reader;
use quick_xml::events::Event;

use crate::error::RouterError;
use crate::models::{
    ConnectedDevice, DeviceInterface, ParentalControlAction, ParentalControlRule, RouterInfo,
    WifiBand, WifiNetwork,
};

use super::crypto;

type InstanceMap = HashMap<String, String>;

/// Parsed representation of a ZTE F670L `<ajax_response_xml_root>` XML payload.
#[derive(Debug, Default)]
struct ZteXmlDocument {
    error_str: Option<String>,
    objects: HashMap<String, Vec<InstanceMap>>,
    encoded_fields: HashSet<String>,
    root_text: String,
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
                        _ if tag.starts_with("OBJ_") => {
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
pub fn parse_login_token(xml: &str) -> Result<String, RouterError> {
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

/// Returns `true` when the router XML response reports `<IF_ERRORSTR>SessionTimeout</IF_ERRORSTR>`.
pub fn is_session_timeout(xml: &str) -> bool {
    parse_zte_xml(xml)
        .ok()
        .and_then(|doc| doc.error_str)
        .is_some_and(|s| s.eq_ignore_ascii_case("SessionTimeout"))
}

/// Returns `true` when the XML response includes `<encode>{field_name}</encode>`.
pub fn is_field_encoded(xml: &str, field_name: &str) -> bool {
    parse_zte_xml(xml)
        .ok()
        .is_some_and(|doc| doc.encoded_fields.contains(field_name))
}

/// Validates `<IF_ERRORSTR>` in any ZTE XML response, returning `SessionExpired` on timeout
/// or `ParseError` on any non-`SUCC` error status.
pub fn check_xml_error(xml: &str) -> Result<(), RouterError> {
    let doc = parse_zte_xml(xml)?;
    check_doc_error(&doc)
}

/// Parses wired LAN clients from `accessdev_landevs_lua.lua` (`OBJ_ACCESSDEV_ID`).
pub fn parse_lan_devices(xml: &str) -> Result<Vec<ConnectedDevice>, RouterError> {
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
        });
    }

    Ok(devices)
}

/// Parses wireless clients from `wlan_client_stat_lua.lua` (`OBJ_WLAN_AD_ID` + `OBJ_WLANAP_ID`).
///
/// Maps `DEV.WIFI.AP1..4` to `DeviceInterface::Wifi24g` and `DEV.WIFI.AP5..8` to `DeviceInterface::Wifi5g`.
pub fn parse_wlan_clients(xml: &str) -> Result<Vec<ConnectedDevice>, RouterError> {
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
                inst.get("_InstID").and_then(|id| {
                    id.rsplit_once('.').map(|(prefix, _)| prefix.to_string())
                })
            })
            .unwrap_or_default();

        let ssid_index = parse_ap_index(&ap_ref);
        let interface = match ssid_index {
            Some(5..=8) => DeviceInterface::Wifi5g,
            _ => DeviceInterface::Wifi24g,
        };
        let ssid_name = ap_essids.get(ap_ref.as_str()).map(|s| (*s).to_string());

        let signal_strength = inst
            .get("RSSI")
            .and_then(|s| s.trim().parse::<i32>().ok());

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
        });
    }

    Ok(devices)
}

/// Parses Wi-Fi SSID slots from `wlan_wlansssidconf_lua.lua`
/// (`OBJ_WLANAP_ID` + `OBJ_WLANSETTING_ID` + `OBJ_WLANPSK_ID`).
///
/// Maps `DEV.WIFI.RD1` -> `WifiBand::Band24g` and `DEV.WIFI.RD2` -> `WifiBand::Band5g`.
/// When `<encode>KeyPassphrase</encode>` is present without a session token, falls back
/// cleanly to Base64 ASCII decoding or raw plaintext.
pub fn parse_wifi_networks(xml: &str) -> Result<Vec<WifiNetwork>, RouterError> {
    parse_wifi_networks_with_token(xml, None)
}

/// Parses Wi-Fi SSID slots from `wlan_wlansssidconf_lua.lua` using the active `_sessionTmpToken`
/// to decode `<encode>KeyPassphrase</encode>` fields via ZTE's exact `getDecodeValue` algorithm
/// (AES-256-CBC ZeroPadding with `SHA256(token)` and `SHA256(reverse(token))[..16]`).
///
/// Gracefully falls back to standard Base64 UTF-8 ASCII decoding (for older firmware variants)
/// and finally to raw plaintext if the passphrase is already unencoded.
pub fn parse_wifi_networks_with_token(
    xml: &str,
    session_token: Option<&str>,
) -> Result<Vec<WifiNetwork>, RouterError> {
    let doc = parse_zte_xml(xml)?;
    check_doc_error(&doc)?;

    let passphrase_encoded = doc.encoded_fields.contains("KeyPassphrase");

    let radio_bands: HashMap<&str, WifiBand> = doc
        .instances("OBJ_WLANSETTING_ID")
        .iter()
        .filter_map(|inst| {
            let radio_id = inst.get("_InstID")?.trim();
            let band_raw = inst.get("Band")?.trim();
            if radio_id.is_empty() {
                return None;
            }
            let band = if band_raw.contains("5G") || radio_id == "DEV.WIFI.RD2" {
                WifiBand::Band5g
            } else {
                WifiBand::Band24g
            };
            Some((radio_id, band))
        })
        .collect();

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
        let band = radio_bands
            .get(wlan_view)
            .copied()
            .unwrap_or_else(|| {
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
pub fn parse_parental_controls(xml: &str) -> Result<Vec<ParentalControlRule>, RouterError> {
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
pub fn parse_router_status(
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
pub type RouterMetrics = (Option<u64>, Option<u8>, Option<u8>);

/// Parses `(uptime_seconds, cpu_usage_percent, memory_usage_percent)` from `devmgr_statusmgr_lua.lua`.
pub fn parse_router_metrics(xml: &str) -> Result<RouterMetrics, RouterError> {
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

        // 5 GHz client on AP5
        assert_eq!(clients[1].hostname, "Laptop-5G");
        assert_eq!(clients[1].interface, DeviceInterface::Wifi5g);
        assert_eq!(clients[1].ssid_index, Some(5));
        assert_eq!(clients[1].ssid_name.as_deref(), Some("HomeWiFi_5G"));
        assert_eq!(clients[1].signal_strength, Some(-52));
        assert_eq!(clients[1].tx_rate_mbps, Some(292));
        assert_eq!(clients[1].rx_rate_mbps, Some(234));

        // Empty hostname falls back cleanly
        assert_eq!(clients[2].hostname, "Unknown Device");
        assert_eq!(clients[2].interface, DeviceInterface::Wifi5g);
        assert_eq!(clients[2].signal_strength, Some(-78));
        assert_eq!(clients[2].ipv6_address, None);
    }

    #[test]
    fn parses_wifi_networks_fixture() {
        let networks =
            parse_wifi_networks(FIXTURE_WLAN_SSID_CONF).expect("should parse Wi-Fi networks");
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

        // AP2 -> 2.4G disabled, WPA/WPA2 mixed
        assert_eq!(networks[1].id, "DEV.WIFI.AP2");
        assert_eq!(networks[1].band, WifiBand::Band24g);
        assert!(!networks[1].enabled);
        assert_eq!(networks[1].security_mode, "WPA/WPA2-PSK-TKIP/AES");
        assert_eq!(networks[1].password.as_deref(), Some("GuestPass1234!"));

        // AP5 -> 5G enabled, hidden
        assert_eq!(networks[2].id, "DEV.WIFI.AP5");
        assert_eq!(networks[2].psk_id.as_deref(), Some("DEV.WIFI.AP5.PSK1"));
        assert_eq!(networks[2].band, WifiBand::Band5g);
        assert_eq!(networks[2].ssid, "HomeWiFi_5G");
        assert!(networks[2].enabled);
        assert!(networks[2].hidden);
        assert_eq!(networks[2].password.as_deref(), Some("ExamplePass5G!"));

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
            parse_wifi_networks(FIXTURE_SESSION_TIMEOUT),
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
    }

    #[test]
    fn handles_malformed_xml_without_leaking_payload() {
        let bad = "<ajax_response_xml_root><OBJ_WLANPSK_ID><ParaValue>SuperSecret</OBJ_WLANPSK_ID>";
        let err = parse_wifi_networks(bad).expect_err("malformed XML should fail");
        let msg = err.to_string();
        assert!(!msg.contains("SuperSecret"));
    }
}
