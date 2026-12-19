use std::time::Duration;

use crate::error::RouterError;
use crate::models::{
    AdminPasswordPayload, BandSteeringConfig, NearbyWifiNetwork, NetworkTelemetry, PonOpticalInfo,
    PortForwardingPayload, PortForwardingProtocol, PortForwardingRule, WifiAdvancedSettings,
    WifiBand, WifiRadioSchedule, WifiRadioState, WlanMacFilterMode, WlanMacFilterPolicy,
    WlanMacFilterRulePayload, WlanMacFilterState,
};
use crate::security;

use super::xml::{AccountUserRaw, BandSteeringRaw, WlanBasicOnOffRaw, WpsEntryRaw};
use super::{
    VIEW_LOCAL_NET_STATUS, VIEW_MENU3_PARAMS, VIEW_WLAN_BASIC, ZteF670lAdapter,
    check_view_markers_or_err, check_xml_objects_or_err, crypto, xml,
};

const VIEW_WLAN_ADVANCED: &str = "wlanAdvanced";
const DATA_WLAN_MAC_FILTER_POLICY: &str = "wlan_macfilteraclpolicy_lua.lua";
const DATA_WLAN_MAC_FILTER_RULE: &str = "wlan_macfilterrule_lua.lua";

const DATA_WLAN_BASIC_ONOFF: &str = "wlan_wlanbasiconoff_lua.lua";

const VIEW_WIFI_BAND_STEER: &str = "wifibandsteer";
const DATA_WIFI_BAND_STEER: &str = "wlan_BandSteering_lua.lua";

const VIEW_ISOLATE: &str = "isolate";
const DATA_ISOLATE: &str = "isolation_model.lua";

const VIEW_WPS: &str = "wps";
const DATA_WPS: &str = "wlan_wps_lua.lua";

const VIEW_CHANNEL_REFRESH: &str = "ChanelRefresh";
const DATA_CHANNEL_REFRESH: &str = "wlan_chanel_refresh_lua.lua";

const VIEW_WLAN_SCAN_AP: &str = "wlanStaScanAP";
const DATA_WLAN_SCAN_AP: &str = "wlan_sta_wlan_profile_lua.lua";
const WIFI_SCAN_TIMEOUT: Duration = Duration::from_secs(30);

const VIEW_ETH_WAN_STATUS: &str = "ethWanStatus";
const DATA_WAN_INTERNET_STATUS: &str = "wan_internetstatus_lua.lua";
const DATA_STATUS_LAN_INFO: &str = "status_lan_info_lua.lua";

const VIEW_ACCOUNT_MGR: &str = "accountMgr";
const DATA_ACCOUNT_MGR: &str = "devauth_accountmgr_lua.lua";

const VIEW_PORT_FORWARDING: &str = "portForwarding";
const DATA_PORT_FORWARDING: &str = "firewall_portforwarding_lua.lua";

const VIEW_PON_OPTICAL_INFO: &str = "ponopticalinfo";
const DATA_PON_OPTICAL_INFO: &str = "optical_info_lua.lua";

const PORT_FORWARDING_PRIVILEGE_MSG: &str =
    "Port forwarding requires a superadmin (adminpldt) router account on ZTE F670L firmware.";

const PON_OPTICAL_PRIVILEGE_MSG: &str = "Fiber / PON optical telemetry requires a superadmin (adminpldt) router account on ZTE F670L firmware.";

fn map_port_forwarding_privilege_err(err: RouterError) -> RouterError {
    match err {
        RouterError::UnsupportedPrivilege(_) => {
            RouterError::UnsupportedPrivilege(PORT_FORWARDING_PRIVILEGE_MSG.into())
        }
        other => other,
    }
}

fn map_pon_optical_privilege_err(err: RouterError) -> RouterError {
    match err {
        RouterError::UnsupportedPrivilege(_) => {
            RouterError::UnsupportedPrivilege(PON_OPTICAL_PRIVILEGE_MSG.into())
        }
        other => other,
    }
}

/// Verifies that `menuView` (`_tag=ponopticalinfo&Menu3Location=0`) rendered the PON Optical UI
/// rather than a privilege-denied stub, login redirect, or empty response.
fn check_pon_optical_view_access(html: &str) -> Result<(), RouterError> {
    check_view_markers_or_err(
        html,
        &[
            DATA_PON_OPTICAL_INFO,
            "OBJ_PON_OPTICALPARA_ID",
            "id=\"PonInfoOptical\"",
        ],
        PON_OPTICAL_PRIVILEGE_MSG,
    )
}

/// Verifies that `GET optical_info_lua.lua` returned a PON Optical XML payload rather than
/// a privilege denial or redirect on standard `admin` accounts.
fn check_pon_optical_data_access(body: &str) -> Result<(), RouterError> {
    check_xml_objects_or_err(
        body,
        &[
            "<OBJ_PON_OPTICALPARA_ID",
            "<OBJ_GPONREGSTATUS_ID",
            "<OBJ_LOS_INFO_ID",
        ],
        PON_OPTICAL_PRIVILEGE_MSG,
    )
}

/// Verifies that the `menuView` (`_tag=portForwarding&Menu3Location=0`) HTML actually rendered
/// the Port Forwarding UI rather than an access-denied stub, login redirect, or empty response.
fn check_port_forwarding_view_access(html: &str) -> Result<(), RouterError> {
    check_view_markers_or_err(
        html,
        &[DATA_PORT_FORWARDING, "OBJ_FWPM_ID", "id=\"PortForwarding\""],
        PORT_FORWARDING_PRIVILEGE_MSG,
    )
}

/// Verifies that `GET firewall_portforwarding_lua.lua` returned a Port Forwarding XML container
/// rather than a privilege denial / non-XML redirect on standard `admin` accounts.
fn check_port_forwarding_data_access(body: &str) -> Result<(), RouterError> {
    check_xml_objects_or_err(body, &["<OBJ_FWPM_ID"], PORT_FORWARDING_PRIVILEGE_MSG)
}

fn port_forwarding_protocol_wire_value(protocol: PortForwardingProtocol) -> &'static str {
    match protocol {
        PortForwardingProtocol::Tcp => "TCP",
        PortForwardingProtocol::Udp => "UDP",
        PortForwardingProtocol::Both => "BOTH",
    }
}

struct PortForwardingFormParams<'a> {
    action: &'a str,
    enabled: bool,
    inst_id: &'a str,
    remote_host_start: &'a str,
    remote_host_end: &'a str,
    all_interface: bool,
    interface_id: Option<&'a str>,
    name: &'a str,
    protocol: PortForwardingProtocol,
    internal_client: &'a str,
    external_port_start: u16,
    external_port_end: u16,
    internal_port_start: u16,
    internal_port_end: u16,
}

/// Shared DRY builder matching the exact captured ZTE F670L form field order for
/// `firewall_portforwarding_lua.lua` (`IF_ACTION=Apply` or `IF_ACTION=Delete`).
///
/// Matches ZTE's `hiddenValueChangeByCustom`:
/// - When `all_interface` is `true` (or `interface_id` is absent), emits `AllInterface=1` and omits `Interface`.
/// - When `all_interface` is `false` with a specific `interface_id`, emits `AllInterface=0` followed by `Interface=<id>`.
fn build_port_forwarding_form_fields(
    params: &PortForwardingFormParams<'_>,
) -> Vec<(String, String)> {
    let specific_interface = if params.all_interface {
        None
    } else {
        params.interface_id.map(str::trim).filter(|s| !s.is_empty())
    };
    let effective_all_interface = specific_interface.is_none();

    let mut fields = Vec::with_capacity(17);
    fields.push(("IF_ACTION".into(), params.action.into()));
    fields.push((
        "Enable".into(),
        if params.enabled { "1" } else { "0" }.into(),
    ));
    fields.push(("_InstID".into(), params.inst_id.into()));
    fields.push(("RemoteHost".into(), params.remote_host_start.into()));
    fields.push(("RemoteHostEndRange".into(), params.remote_host_end.into()));
    fields.push((
        "AllInterface".into(),
        if effective_all_interface { "1" } else { "0" }.into(),
    ));
    if let Some(iface) = specific_interface {
        fields.push(("Interface".into(), iface.into()));
    }
    fields.push(("Alias".into(), params.name.into()));
    fields.push(("Description".into(), String::new()));
    fields.push((
        "Protocol".into(),
        port_forwarding_protocol_wire_value(params.protocol).into(),
    ));
    fields.push(("InternalClient".into(), params.internal_client.into()));
    fields.push((
        "ExternalPort".into(),
        params.external_port_start.to_string(),
    ));
    fields.push((
        "ExternalPortEndRange".into(),
        params.external_port_end.to_string(),
    ));
    fields.push((
        "InternalPort".into(),
        params.internal_port_start.to_string(),
    ));
    fields.push((
        "InternalPortEndRange".into(),
        params.internal_port_end.to_string(),
    ));
    fields.push(("Btn_cancel_PortForwarding".into(), String::new()));
    fields.push(("Btn_apply_PortForwarding".into(), String::new()));

    fields
}

/// Builds the exact form fields for creating or updating a port forwarding rule (`IF_ACTION=Apply`),
/// preserving an existing rule's `AllInterface`/`Interface` binding on edit.
fn build_port_forwarding_save_fields(
    payload: &PortForwardingPayload,
    existing: Option<&PortForwardingRule>,
) -> Vec<(String, String)> {
    let inst_id = payload.id.as_deref().unwrap_or("-1");
    let remote_start = payload
        .remote_host_start
        .as_deref()
        .filter(|s| !s.trim().is_empty())
        .unwrap_or("0.0.0.0");
    let remote_end = payload
        .remote_host_end
        .as_deref()
        .filter(|s| !s.trim().is_empty())
        .unwrap_or("0.0.0.0");

    let (all_interface, interface_id) = match existing {
        Some(rule) => (rule.all_interface, rule.interface_id.as_deref()),
        None => (true, None),
    };

    build_port_forwarding_form_fields(&PortForwardingFormParams {
        action: "Apply",
        enabled: payload.enabled,
        inst_id,
        remote_host_start: remote_start,
        remote_host_end: remote_end,
        all_interface,
        interface_id,
        name: &payload.name,
        protocol: payload.protocol,
        internal_client: &payload.internal_client,
        external_port_start: payload.external_port_start,
        external_port_end: payload.external_port_end,
        internal_port_start: payload.internal_port_start,
        internal_port_end: payload.internal_port_end,
    })
}

/// Builds the exact form fields for deleting an existing port forwarding rule (`IF_ACTION=Delete`),
/// preserving the rule's captured field layout including `AllInterface`/`Interface`.
fn build_port_forwarding_delete_fields(rule: &PortForwardingRule) -> Vec<(String, String)> {
    build_port_forwarding_form_fields(&PortForwardingFormParams {
        action: "Delete",
        enabled: rule.enabled,
        inst_id: &rule.id,
        remote_host_start: &rule.remote_host_start,
        remote_host_end: &rule.remote_host_end,
        all_interface: rule.all_interface,
        interface_id: rule.interface_id.as_deref(),
        name: &rule.name,
        protocol: rule.protocol,
        internal_client: &rule.internal_client,
        external_port_start: rule.external_port_start,
        external_port_end: rule.external_port_end,
        internal_port_start: rule.internal_port_start,
        internal_port_end: rule.internal_port_end,
    })
}

fn acl_policy_wire_value(mode: WlanMacFilterMode) -> &'static str {
    match mode {
        WlanMacFilterMode::Disabled => "Disabled",
        WlanMacFilterMode::Ban => "Ban",
        WlanMacFilterMode::Allow => "Allow",
    }
}

/// Builds the exact multi-instance form fields for `wlan_macfilteraclpolicy_lua.lua` (`IF_ACTION=Apply`).
///
/// Updates `target_ssid_id` to `mode` while preserving every other SSID's existing ACL policy.
fn build_wlan_mac_filter_policy_fields(
    policies: &[WlanMacFilterPolicy],
    target_ssid_id: &str,
    mode: WlanMacFilterMode,
) -> Result<Vec<(String, String)>, RouterError> {
    let trimmed_target = target_ssid_id.trim();
    if !policies.iter().any(|p| p.ssid_id == trimmed_target) {
        return Err(RouterError::ValidationError(
            "Selected Wi-Fi SSID was not found on the router.".into(),
        ));
    }

    let mut fields = Vec::with_capacity(2 + policies.len() * 2);
    fields.push(("IF_ACTION".into(), "Apply".into()));
    fields.push(("_InstNum".into(), policies.len().to_string()));

    for (idx, policy) in policies.iter().enumerate() {
        let effective_mode = if policy.ssid_id == trimmed_target {
            mode
        } else {
            policy.mode
        };
        fields.push((format!("_InstID_{idx}"), policy.ssid_id.clone()));
        fields.push((
            format!("ACLPolicy_{idx}"),
            acl_policy_wire_value(effective_mode).into(),
        ));
    }

    Ok(fields)
}

/// Builds the exact form fields for `wlan_macfilterrule_lua.lua` (`IF_ACTION=Apply`).
fn build_wlan_mac_filter_rule_save_fields(
    payload: &WlanMacFilterRulePayload,
) -> Vec<(String, String)> {
    let inst_id = payload.id.as_deref().unwrap_or("-1");
    vec![
        ("IF_ACTION".into(), "Apply".into()),
        ("_InstID".into(), inst_id.to_string()),
        ("MACAddress".into(), payload.mac_address.clone()),
        ("Name".into(), payload.name.clone()),
        ("Interface".into(), payload.ssid_id.clone()),
    ]
}

/// Builds the exact form fields for `wlan_macfilterrule_lua.lua` (`IF_ACTION=Delete`).
fn build_wlan_mac_filter_rule_delete_fields(id: &str) -> Vec<(String, String)> {
    vec![
        ("IF_ACTION".into(), "Delete".into()),
        ("_InstID".into(), id.to_string()),
    ]
}

fn validate_wifi_radio_schedule(
    schedule: &WifiRadioSchedule,
) -> Result<(u8, u8, u8, u8), RouterError> {
    let (start_h, start_m, _) = security::parse_clock_time(&schedule.start_time)?;
    let (end_h, end_m, _) = security::parse_clock_time(&schedule.end_time)?;
    if schedule.enabled && (start_h, start_m) == (end_h, end_m) {
        return Err(RouterError::ValidationError(
            "Wi-Fi schedule start and end times must be different.".into(),
        ));
    }
    Ok((start_h, start_m, end_h, end_m))
}

fn validate_band_steering_config(config: &BandSteeringConfig) -> Result<(), RouterError> {
    security::validate_rssi_limit(config.rssi_limit_24g)?;
    security::validate_rssi_limit(config.rssi_limit_5g)?;
    Ok(())
}

/// Shared DRY builder for `wlan_wlanbasiconoff_lua.lua` (`IF_ACTION=Apply`).
fn build_wlan_basic_onoff_fields(
    radios: &[WifiRadioState],
    timer_enable: &str,
    time_start_hour: &str,
    time_start_min: &str,
    time_end_hour: &str,
    time_end_min: &str,
) -> Vec<(String, String)> {
    let mut fields = vec![
        ("IF_ACTION".into(), "Apply".into()),
        ("RadioStatus".into(), String::new()),
        ("TimerEnable".into(), timer_enable.to_string()),
    ];

    for (idx, radio) in radios.iter().enumerate() {
        let band_label = match radio.band {
            WifiBand::Band24g => "2.4GHz",
            WifiBand::Band5g => "5GHz",
        };
        fields.push((format!("_InstID_{idx}"), radio.id.clone()));
        fields.push((format!("Band_{idx}"), band_label.into()));
        fields.push((
            format!("RadioStatus_{idx}"),
            if radio.enabled { "1" } else { "0" }.into(),
        ));
    }

    fields.push(("TimeStartHour".into(), time_start_hour.to_string()));
    fields.push(("TimeStartMin".into(), time_start_min.to_string()));
    fields.push(("TimeEndHour".into(), time_end_hour.to_string()));
    fields.push(("TimeEndMin".into(), time_end_min.to_string()));

    fields
}

/// Builds the exact multi-radio form fields for `wlan_wlanbasiconoff_lua.lua` (`IF_ACTION=Apply`).
///
/// Updates `target_radio_id` while preserving the other radio's power state and all configured
/// schedule fields (`TimerEnable`, `TimeStartHour`/`Min`, `TimeEndHour`/`Min`).
fn build_wifi_radio_fields(
    onoff: &WlanBasicOnOffRaw,
    target_radio_id: &str,
    enabled: bool,
) -> Result<Vec<(String, String)>, RouterError> {
    let trimmed_target = target_radio_id.trim();
    if !onoff.radios.iter().any(|r| r.id == trimmed_target) {
        return Err(RouterError::ValidationError(
            "Selected Wi-Fi radio was not found on the router.".into(),
        ));
    }

    let updated_radios: Vec<WifiRadioState> = onoff
        .radios
        .iter()
        .map(|radio| WifiRadioState {
            id: radio.id.clone(),
            band: radio.band,
            enabled: if radio.id == trimmed_target {
                enabled
            } else {
                radio.enabled
            },
        })
        .collect();

    let timer_enable = if onoff.timer_enable.trim() == "1" {
        "1"
    } else {
        "0"
    };

    Ok(build_wlan_basic_onoff_fields(
        &updated_radios,
        timer_enable,
        &onoff.time_start_hour,
        &onoff.time_start_min,
        &onoff.time_end_hour,
        &onoff.time_end_min,
    ))
}

/// Builds the exact form fields for updating the Wi-Fi radio sleep schedule on
/// `wlan_wlanbasiconoff_lua.lua` (`IF_ACTION=Apply`), preserving existing radio power states.
fn build_wifi_radio_schedule_fields(
    onoff: &WlanBasicOnOffRaw,
    schedule: &WifiRadioSchedule,
) -> Result<Vec<(String, String)>, RouterError> {
    let (start_h, start_m, end_h, end_m) = validate_wifi_radio_schedule(schedule)?;
    let timer_enable = if schedule.enabled { "1" } else { "0" };

    Ok(build_wlan_basic_onoff_fields(
        &onoff.radios,
        timer_enable,
        &start_h.to_string(),
        &start_m.to_string(),
        &end_h.to_string(),
        &end_m.to_string(),
    ))
}

/// Shared DRY builder for `wlan_BandSteering_lua.lua` (`IF_ACTION=Apply`).
fn build_band_steering_fields_inner(
    raw: &BandSteeringRaw,
    enabled: bool,
    load_enable: &str,
    rssi_lmt_24g: &str,
    rssi_lmt_5g: &str,
) -> Vec<(String, String)> {
    const PAIR_NAMES: [&str; 4] = [
        "BsSSIDEnable15",
        "BsSSIDEnable26",
        "BsSSIDEnable37",
        "BsSSIDEnable48",
    ];

    let new_sync = if enabled {
        raw.ssid_sync | 1
    } else {
        raw.ssid_sync & !1
    };

    let mut fields = vec![
        ("IF_ACTION".into(), "Apply".into()),
        ("_InstID".into(), raw.inst_id.clone()),
        ("SSIDSync".into(), new_sync.to_string()),
    ];

    for (idx, pair_name) in PAIR_NAMES.iter().enumerate() {
        let slot_enabled = (new_sync & (1u8 << idx)) != 0;
        fields.push((
            (*pair_name).into(),
            if slot_enabled { "1" } else { "0" }.into(),
        ));

        if slot_enabled {
            let expected_ap = format!("DEV.WIFI.AP{}", idx + 1);
            if let Some(slot) = raw.slots.iter().find(|s| s.ssid_id == expected_ap) {
                if !slot.essid.is_empty() {
                    fields.push((format!("BsSSIDName{idx}"), slot.essid.clone()));
                }
                if !slot.passphrase.is_empty() {
                    fields.push((format!("BsSSIDPass{idx}"), slot.passphrase.clone()));
                }
            }
        }
    }

    fields.push(("BsLoadEnable".into(), load_enable.to_string()));
    fields.push(("BsRssiLmt24G".into(), rssi_lmt_24g.to_string()));
    fields.push(("BsRssiLmt5G".into(), rssi_lmt_5g.to_string()));

    fields
}

/// Builds the exact form fields for `wlan_BandSteering_lua.lua` (`IF_ACTION=Apply`).
///
/// Toggles primary Band Steering (bit 0 of `SSIDSync`, `BsSSIDEnable15`) while preserving
/// existing SSID sync slots and RSSI threshold parameters.
fn build_band_steering_fields(raw: &BandSteeringRaw, enabled: bool) -> Vec<(String, String)> {
    build_band_steering_fields_inner(
        raw,
        enabled,
        &raw.load_enable,
        &raw.rssi_lmt_24g,
        &raw.rssi_lmt_5g,
    )
}

/// Builds the exact form fields for updating Band Steering enablement, load balancing, and
/// 2.4G/5G RSSI thresholds while preserving synced SSID slot fields.
fn build_band_steering_config_fields(
    raw: &BandSteeringRaw,
    config: &BandSteeringConfig,
) -> Result<Vec<(String, String)>, RouterError> {
    validate_band_steering_config(config)?;
    let load_enable = if config.load_balance_enabled {
        "1"
    } else {
        "0"
    };
    Ok(build_band_steering_fields_inner(
        raw,
        config.enabled,
        load_enable,
        &config.rssi_limit_24g.to_string(),
        &config.rssi_limit_5g.to_string(),
    ))
}

/// Builds the exact form fields for `isolation_model.lua` (`IF_ACTION=Apply`).
fn build_isolate_all_ssid_fields(inst_id: &str, enabled: bool) -> Vec<(String, String)> {
    vec![
        ("IF_ACTION".into(), "Apply".into()),
        ("_InstID".into(), inst_id.to_string()),
        (
            "IsolationEnable".into(),
            if enabled { "1" } else { "0" }.into(),
        ),
    ]
}

/// Builds the exact form fields for `wlan_wps_lua.lua` (`IF_ACTION=Apply`).
fn build_wps_fields(entry: &WpsEntryRaw, enabled: bool) -> Vec<(String, String)> {
    let choose = if enabled { "PBC" } else { "Disabled" };
    let wps_mode = if enabled {
        "0"
    } else {
        entry.wps_mode.as_str()
    };

    vec![
        ("IF_ACTION".into(), "Apply".into()),
        ("_InstID".into(), entry.radio_id.clone()),
        ("SSID_InstID".into(), entry.wps_inst_id.clone()),
        ("Enable".into(), if enabled { "1" } else { "0" }.into()),
        ("WPSMode".into(), wps_mode.into()),
        ("WpsPINShow".into(), String::new()),
        ("WPSChoose".into(), choose.into()),
    ]
}

/// Builds the exact form fields for `wlan_chanel_refresh_lua.lua` (`IF_ACTION=W2BTN|W5BTN`).
fn build_channel_refresh_fields(band: WifiBand) -> Vec<(String, String)> {
    match band {
        WifiBand::Band24g => vec![
            ("IF_ACTION".into(), "W2BTN".into()),
            ("WLANID".into(), "0".into()),
        ],
        WifiBand::Band5g => vec![
            ("IF_ACTION".into(), "W5BTN".into()),
            ("WLANID".into(), "1".into()),
        ],
    }
}

/// Builds the exact form fields for `devauth_accountmgr_lua.lua` (`IF_ACTION=Apply`),
/// encrypting `Password` and `NewPassword` with AES-256-CBC + RSA-2048 `encode` key when
/// `encode_passwords` is `true` (matching `<encode>Password,NewPassword</encode>`).
fn build_admin_password_fields(
    user: &AccountUserRaw,
    payload: &AdminPasswordPayload,
    encode_passwords: bool,
    rsa_pubkey_pem: Option<&str>,
) -> Result<Vec<(String, String)>, RouterError> {
    let (old_pass_val, new_pass_val, encode_key_val) = if encode_passwords {
        let crypto_key = crypto::generate_random_digits(16);
        let crypto_iv = crypto::generate_random_digits(16);
        let enc_old =
            crypto::encode_para_value(&payload.current_password, &crypto_key, &crypto_iv)?;
        let enc_new = crypto::encode_para_value(&payload.new_password, &crypto_key, &crypto_iv)?;
        let enc_key = crypto::encode_key(&crypto_key, &crypto_iv, rsa_pubkey_pem)?;
        (enc_old, enc_new, Some(enc_key))
    } else {
        (
            payload.current_password.clone(),
            payload.new_password.clone(),
            None,
        )
    };

    let mut fields = vec![
        ("IF_ACTION".into(), "Apply".into()),
        ("_InstID".into(), user.inst_id.clone()),
        ("Right".into(), user.right.clone()),
        ("Enable".into(), user.enable.clone()),
        ("Username".into(), user.username.clone()),
        ("Password".into(), old_pass_val),
        ("NewPassword".into(), new_pass_val),
        ("Keyword".into(), user.keyword.clone()),
    ];

    if let Some(encoded_kv) = encode_key_val {
        fields.push(("encode".into(), encoded_kv));
    }

    Ok(fields)
}

impl ZteF670lAdapter {
    pub(super) async fn fetch_wlan_mac_filter_state(
        &self,
    ) -> Result<WlanMacFilterState, RouterError> {
        let (policy_xml, rules_xml) = self
            .get_primed_menu_data_pair(
                VIEW_WLAN_ADVANCED,
                DATA_WLAN_MAC_FILTER_POLICY,
                DATA_WLAN_MAC_FILTER_RULE,
            )
            .await?;
        let policies = xml::parse_wlan_mac_filter_policies(&policy_xml)?;
        let rules = xml::parse_wlan_mac_filter_rules(&rules_xml, &policies)?;

        Ok(WlanMacFilterState { policies, rules })
    }

    pub(super) async fn apply_wlan_mac_filter_policy(
        &self,
        ssid_id: &str,
        mode: WlanMacFilterMode,
    ) -> Result<(), RouterError> {
        let trimmed_ssid = ssid_id.trim();
        if trimmed_ssid.is_empty() {
            return Err(RouterError::ValidationError(
                "Wi-Fi SSID identifier cannot be empty.".into(),
            ));
        }

        let current_xml = self
            .get_primed_menu_data(VIEW_WLAN_ADVANCED, DATA_WLAN_MAC_FILTER_POLICY)
            .await?;
        let policies = xml::parse_wlan_mac_filter_policies(&current_xml)?;
        let fields = build_wlan_mac_filter_policy_fields(&policies, trimmed_ssid, mode)?;

        let maybe_body = self
            .post_primed_menu_data(
                VIEW_WLAN_ADVANCED,
                DATA_WLAN_MAC_FILTER_POLICY,
                &fields,
                false,
            )
            .await?;
        if let Some(body) = maybe_body {
            xml::check_xml_error(&body)?;
        }
        Ok(())
    }

    pub(super) async fn apply_wlan_mac_filter_rule(
        &self,
        payload: WlanMacFilterRulePayload,
    ) -> Result<(), RouterError> {
        let validated = security::validate_wlan_mac_filter_rule(&payload)?;
        self.prime_menu_view(VIEW_WLAN_ADVANCED).await?;

        let fields = build_wlan_mac_filter_rule_save_fields(&validated);
        let maybe_body = self
            .post_primed_menu_data(
                VIEW_WLAN_ADVANCED,
                DATA_WLAN_MAC_FILTER_RULE,
                &fields,
                false,
            )
            .await?;
        if let Some(body) = maybe_body {
            xml::check_xml_error(&body)?;
        }
        Ok(())
    }

    pub(super) async fn remove_wlan_mac_filter_rule(&self, id: &str) -> Result<(), RouterError> {
        let trimmed_id = id.trim();
        if trimmed_id.is_empty() || trimmed_id == "-1" {
            return Err(RouterError::ValidationError(
                "WLAN MAC filter rule identifier is required.".into(),
            ));
        }

        self.prime_menu_view(VIEW_WLAN_ADVANCED).await?;

        let fields = build_wlan_mac_filter_rule_delete_fields(trimmed_id);
        let maybe_body = self
            .post_primed_menu_data(
                VIEW_WLAN_ADVANCED,
                DATA_WLAN_MAC_FILTER_RULE,
                &fields,
                false,
            )
            .await?;
        if let Some(body) = maybe_body {
            xml::check_xml_error(&body)?;
        }
        Ok(())
    }

    pub(super) async fn fetch_wifi_advanced_settings(
        &self,
    ) -> Result<WifiAdvancedSettings, RouterError> {
        let onoff_xml = self
            .get_primed_menu_data(VIEW_WLAN_BASIC, DATA_WLAN_BASIC_ONOFF)
            .await?;
        let onoff = xml::parse_wlan_basic_onoff(&onoff_xml)?;

        let (band_steering_enabled, ssid_sync_enabled, band_steering_config) = match self
            .get_primed_menu_data(VIEW_WIFI_BAND_STEER, DATA_WIFI_BAND_STEER)
            .await
        {
            Ok(bs_xml) => {
                let token = self.current_session_token().await;
                match xml::parse_band_steering(&bs_xml, token.as_deref()) {
                    Ok(bs) => (
                        Some((bs.ssid_sync & 1) != 0),
                        Some(bs.ssid_sync != 0),
                        Some(bs.to_config()),
                    ),
                    Err(RouterError::SessionExpired) => return Err(RouterError::SessionExpired),
                    Err(_) => (None, None, None),
                }
            }
            Err(RouterError::SessionExpired) => return Err(RouterError::SessionExpired),
            Err(RouterError::UnsupportedPrivilege(_) | RouterError::UnsupportedFeature(_)) => {
                (None, None, None)
            }
            Err(_) => (None, None, None),
        };

        let isolate_all_ssid = match self.get_primed_menu_data(VIEW_ISOLATE, DATA_ISOLATE).await {
            Ok(iso_body) => match xml::parse_isolation_status(&iso_body) {
                Ok(opt) => opt.map(|raw| raw.enabled),
                Err(RouterError::SessionExpired) => return Err(RouterError::SessionExpired),
                Err(_) => None,
            },
            Err(RouterError::SessionExpired) => return Err(RouterError::SessionExpired),
            Err(_) => None,
        };

        let wps_enabled = match self.get_primed_menu_data(VIEW_WPS, DATA_WPS).await {
            Ok(wps_xml) => match xml::parse_wps_entries(&wps_xml) {
                Ok(entries) if !entries.is_empty() => Some(entries.iter().any(|e| e.enabled)),
                Ok(_) => None,
                Err(RouterError::SessionExpired) => return Err(RouterError::SessionExpired),
                Err(_) => None,
            },
            Err(RouterError::SessionExpired) => return Err(RouterError::SessionExpired),
            Err(_) => None,
        };

        Ok(WifiAdvancedSettings {
            radios: onoff.radios,
            band_steering_enabled,
            ssid_sync_enabled,
            isolate_all_ssid,
            wps_enabled,
            radio_schedule: onoff.radio_schedule,
            band_steering_config,
        })
    }

    pub(super) async fn apply_wifi_radio_enabled(
        &self,
        radio_id: &str,
        enabled: bool,
    ) -> Result<(), RouterError> {
        let onoff_xml = self
            .get_primed_menu_data(VIEW_WLAN_BASIC, DATA_WLAN_BASIC_ONOFF)
            .await?;
        let onoff = xml::parse_wlan_basic_onoff(&onoff_xml)?;
        let fields = build_wifi_radio_fields(&onoff, radio_id, enabled)?;

        let maybe_body = self
            .post_primed_menu_data(VIEW_WLAN_BASIC, DATA_WLAN_BASIC_ONOFF, &fields, true)
            .await?;
        if let Some(body) = maybe_body {
            xml::check_xml_error(&body)?;
        }
        Ok(())
    }

    pub(super) async fn apply_wifi_radio_schedule(
        &self,
        schedule: WifiRadioSchedule,
    ) -> Result<(), RouterError> {
        validate_wifi_radio_schedule(&schedule)?;

        let onoff_xml = self
            .get_primed_menu_data(VIEW_WLAN_BASIC, DATA_WLAN_BASIC_ONOFF)
            .await?;
        let onoff = xml::parse_wlan_basic_onoff(&onoff_xml)?;
        let fields = build_wifi_radio_schedule_fields(&onoff, &schedule)?;

        let maybe_body = self
            .post_primed_menu_data(VIEW_WLAN_BASIC, DATA_WLAN_BASIC_ONOFF, &fields, true)
            .await?;
        if let Some(body) = maybe_body {
            xml::check_xml_error(&body)?;
        }
        Ok(())
    }

    pub(super) async fn apply_band_steering_enabled(
        &self,
        enabled: bool,
    ) -> Result<(), RouterError> {
        let bs_xml = self
            .get_primed_menu_data(VIEW_WIFI_BAND_STEER, DATA_WIFI_BAND_STEER)
            .await?;
        let token = self.current_session_token().await;
        let raw = xml::parse_band_steering(&bs_xml, token.as_deref())?;
        let fields = build_band_steering_fields(&raw, enabled);

        let maybe_body = self
            .post_primed_menu_data(VIEW_WIFI_BAND_STEER, DATA_WIFI_BAND_STEER, &fields, true)
            .await?;
        if let Some(body) = maybe_body {
            xml::check_xml_error(&body)?;
        }
        Ok(())
    }

    pub(super) async fn apply_band_steering_config(
        &self,
        config: BandSteeringConfig,
    ) -> Result<(), RouterError> {
        validate_band_steering_config(&config)?;

        let bs_xml = self
            .get_primed_menu_data(VIEW_WIFI_BAND_STEER, DATA_WIFI_BAND_STEER)
            .await?;
        let token = self.current_session_token().await;
        let raw = xml::parse_band_steering(&bs_xml, token.as_deref())?;
        let fields = build_band_steering_config_fields(&raw, &config)?;

        let maybe_body = self
            .post_primed_menu_data(VIEW_WIFI_BAND_STEER, DATA_WIFI_BAND_STEER, &fields, true)
            .await?;
        if let Some(body) = maybe_body {
            xml::check_xml_error(&body)?;
        }
        Ok(())
    }

    pub(super) async fn apply_isolate_all_ssid(&self, enabled: bool) -> Result<(), RouterError> {
        let iso_body = self
            .get_primed_menu_data(VIEW_ISOLATE, DATA_ISOLATE)
            .await?;
        let inst_id = xml::parse_isolation_status(&iso_body)?
            .map(|r| r.inst_id)
            .unwrap_or_default();

        let fields = build_isolate_all_ssid_fields(&inst_id, enabled);
        let maybe_body = self
            .post_primed_menu_data(VIEW_ISOLATE, DATA_ISOLATE, &fields, false)
            .await?;
        if let Some(body) = maybe_body {
            xml::check_xml_error(&body)?;
        }
        Ok(())
    }

    pub(super) async fn apply_wps_enabled(&self, enabled: bool) -> Result<(), RouterError> {
        let wps_xml = self.get_primed_menu_data(VIEW_WPS, DATA_WPS).await?;
        let entries = xml::parse_wps_entries(&wps_xml)?;
        if entries.is_empty() {
            return Err(RouterError::UnsupportedPrivilege(
                "No configurable WPS instances were returned by the router.".into(),
            ));
        }

        for entry in &entries {
            let fields = build_wps_fields(entry, enabled);
            let maybe_body = self
                .post_primed_menu_data(VIEW_WPS, DATA_WPS, &fields, false)
                .await?;
            if let Some(body) = maybe_body {
                xml::check_xml_error(&body)?;
            }
        }

        Ok(())
    }

    pub(super) async fn run_channel_refresh(&self) -> Result<(), RouterError> {
        self.prime_menu_view(VIEW_CHANNEL_REFRESH).await?;

        for band in [WifiBand::Band24g, WifiBand::Band5g] {
            let fields = build_channel_refresh_fields(band);
            let maybe_body = self
                .post_primed_menu_data(VIEW_CHANNEL_REFRESH, DATA_CHANNEL_REFRESH, &fields, true)
                .await?;
            match maybe_body {
                Some(body) => xml::check_xml_error(&body)?,
                None => return Ok(()),
            }
        }

        Ok(())
    }

    pub(super) async fn fetch_surrounding_wifi(
        &self,
        band: WifiBand,
    ) -> Result<Vec<NearbyWifiNetwork>, RouterError> {
        let scan_param = match band {
            WifiBand::Band24g => "ScanAP",
            WifiBand::Band5g => "ScanAP5g",
        };

        let scan_xml = self
            .get_primed_menu_data_with_params(
                VIEW_WLAN_SCAN_AP,
                DATA_WLAN_SCAN_AP,
                &[("APGetFrom", scan_param)],
                true,
                Some(WIFI_SCAN_TIMEOUT),
            )
            .await?;

        xml::parse_nearby_wifi_networks(&scan_xml, band)
    }

    pub(super) async fn fetch_network_telemetry(&self) -> Result<NetworkTelemetry, RouterError> {
        let lan_xml = self
            .get_primed_menu_data(VIEW_LOCAL_NET_STATUS, DATA_STATUS_LAN_INFO)
            .await?;
        let lan_ports = xml::parse_lan_ports(&lan_xml)?;

        let wan_connections = match self
            .get_primed_menu_data_with_params(
                VIEW_ETH_WAN_STATUS,
                DATA_WAN_INTERNET_STATUS,
                &[("TypeUplink", "2"), ("pageType", "1")],
                false,
                None,
            )
            .await
        {
            Ok(wan_xml) => xml::parse_wan_connections(&wan_xml)?,
            Err(RouterError::UnsupportedPrivilege(_) | RouterError::UnsupportedFeature(_)) => {
                Vec::new()
            }
            Err(err) => return Err(err),
        };

        Ok(NetworkTelemetry {
            wan_connections,
            lan_ports,
        })
    }

    async fn fetch_pon_optical_xml_once(&self) -> Result<String, RouterError> {
        let html = self
            .prime_menu_view_with_params(VIEW_PON_OPTICAL_INFO, VIEW_MENU3_PARAMS)
            .await
            .map_err(map_pon_optical_privilege_err)?;
        check_pon_optical_view_access(&html)?;

        let body = self
            .get_menu_data_once(DATA_PON_OPTICAL_INFO, &[], false, None)
            .await
            .map_err(map_pon_optical_privilege_err)?;
        check_pon_optical_data_access(&body)?;
        Ok(body)
    }

    pub(super) async fn fetch_pon_optical_info(&self) -> Result<PonOpticalInfo, RouterError> {
        let xml_body = match self.fetch_pon_optical_xml_once().await {
            Ok(body) => body,
            Err(RouterError::SessionExpired) => {
                self.reauthenticate().await?;
                self.fetch_pon_optical_xml_once().await?
            }
            Err(err) => return Err(err),
        };
        xml::parse_pon_optical_info(&xml_body)
    }

    pub(super) async fn apply_admin_password_change(
        &self,
        payload: AdminPasswordPayload,
    ) -> Result<(), RouterError> {
        security::validate_admin_password_change(&payload)?;

        let account_xml = self
            .get_primed_menu_data(VIEW_ACCOUNT_MGR, DATA_ACCOUNT_MGR)
            .await?;
        let users = xml::parse_account_users(&account_xml)?;
        let active_username = self.current_session_username().await;

        let target_user = users
            .iter()
            .find(|u| {
                active_username
                    .as_deref()
                    .is_some_and(|name| u.username.eq_ignore_ascii_case(name))
            })
            .or_else(|| users.iter().find(|u| u.enable == "1"))
            .or_else(|| users.first())
            .ok_or_else(|| {
                RouterError::UnsupportedPrivilege(
                    "No editable router account was returned by the router.".into(),
                )
            })?;

        let (comm_conf, rsa_pubkey_pem) = self.crypto_context().await;
        let encode_passwords = crypto::should_encode_write_field(
            comm_conf,
            xml::is_field_encoded(&account_xml, "Password")
                || xml::is_field_encoded(&account_xml, "NewPassword"),
        );

        let fields = build_admin_password_fields(
            target_user,
            &payload,
            encode_passwords,
            rsa_pubkey_pem.as_deref(),
        )?;

        let maybe_body = self
            .post_primed_menu_data(VIEW_ACCOUNT_MGR, DATA_ACCOUNT_MGR, &fields, false)
            .await?;
        if let Some(body) = maybe_body {
            xml::check_xml_error(&body)?;
        }

        // Keep in-memory session credentials synchronized so idle auto-relogin stays valid.
        self.update_session_password(payload.new_password).await;
        Ok(())
    }

    async fn prime_port_forwarding_view_once(&self) -> Result<(), RouterError> {
        let html = self
            .prime_menu_view_with_params(VIEW_PORT_FORWARDING, VIEW_MENU3_PARAMS)
            .await
            .map_err(map_port_forwarding_privilege_err)?;
        check_port_forwarding_view_access(&html)
    }

    async fn prime_port_forwarding_view(&self) -> Result<(), RouterError> {
        match self.prime_port_forwarding_view_once().await {
            Ok(()) => Ok(()),
            Err(RouterError::SessionExpired) => {
                self.reauthenticate().await?;
                self.prime_port_forwarding_view_once().await
            }
            Err(err) => Err(err),
        }
    }

    async fn fetch_port_forwarding_xml_once(&self) -> Result<String, RouterError> {
        self.prime_port_forwarding_view_once().await?;
        let body = self
            .get_menu_data_once(DATA_PORT_FORWARDING, &[], false, None)
            .await
            .map_err(map_port_forwarding_privilege_err)?;
        check_port_forwarding_data_access(&body)?;
        Ok(body)
    }

    pub(super) async fn fetch_port_forwarding_rules(
        &self,
    ) -> Result<Vec<PortForwardingRule>, RouterError> {
        let xml_body = match self.fetch_port_forwarding_xml_once().await {
            Ok(body) => body,
            Err(RouterError::SessionExpired) => {
                self.reauthenticate().await?;
                self.fetch_port_forwarding_xml_once().await?
            }
            Err(err) => return Err(err),
        };
        xml::parse_port_forwarding_rules(&xml_body)
    }

    pub(super) async fn apply_port_forwarding_rule(
        &self,
        payload: PortForwardingPayload,
    ) -> Result<(), RouterError> {
        let validated = security::validate_port_forwarding_payload(&payload)?;

        let existing = if let Some(ref rule_id) = validated.id {
            let current_rules = self.fetch_port_forwarding_rules().await?;
            let matched = current_rules
                .into_iter()
                .find(|r| r.id == *rule_id)
                .ok_or_else(|| {
                    RouterError::ValidationError(
                        "Selected port forwarding rule was not found on the router.".into(),
                    )
                })?;
            Some(matched)
        } else {
            self.prime_port_forwarding_view().await?;
            None
        };

        let fields = build_port_forwarding_save_fields(&validated, existing.as_ref());
        let maybe_body = self
            .post_primed_menu_data_with_view_params(
                VIEW_PORT_FORWARDING,
                VIEW_MENU3_PARAMS,
                DATA_PORT_FORWARDING,
                &fields,
                false,
            )
            .await
            .map_err(map_port_forwarding_privilege_err)?;

        if let Some(body) = maybe_body {
            xml::check_xml_error(&body)?;
        }
        Ok(())
    }

    pub(super) async fn remove_port_forwarding_rule(&self, id: &str) -> Result<(), RouterError> {
        let validated_id = security::validate_port_forwarding_rule_id(id)?;
        let current_rules = self.fetch_port_forwarding_rules().await?;
        let existing = current_rules
            .into_iter()
            .find(|r| r.id == validated_id)
            .ok_or_else(|| {
                RouterError::ValidationError(
                    "Selected port forwarding rule was not found on the router.".into(),
                )
            })?;

        let fields = build_port_forwarding_delete_fields(&existing);
        let maybe_body = self
            .post_primed_menu_data_with_view_params(
                VIEW_PORT_FORWARDING,
                VIEW_MENU3_PARAMS,
                DATA_PORT_FORWARDING,
                &fields,
                false,
            )
            .await
            .map_err(map_port_forwarding_privilege_err)?;

        if let Some(body) = maybe_body {
            xml::check_xml_error(&body)?;
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use std::collections::HashMap;

    use super::*;
    use crate::models::WifiRadioState;

    #[test]
    fn build_wlan_mac_filter_policy_fields_preserves_other_ssids() {
        let policies = vec![
            WlanMacFilterPolicy {
                ssid_id: "DEV.WIFI.AP1".into(),
                alias: "SSID1".into(),
                band: WifiBand::Band24g,
                mode: WlanMacFilterMode::Disabled,
            },
            WlanMacFilterPolicy {
                ssid_id: "DEV.WIFI.AP5".into(),
                alias: "SSID5".into(),
                band: WifiBand::Band5g,
                mode: WlanMacFilterMode::Ban,
            },
        ];

        let fields = build_wlan_mac_filter_policy_fields(
            &policies,
            "DEV.WIFI.AP1",
            WlanMacFilterMode::Allow,
        )
        .expect("should build policy fields");
        let map: HashMap<_, _> = fields.into_iter().collect();

        assert_eq!(map.get("IF_ACTION").map(String::as_str), Some("Apply"));
        assert_eq!(map.get("_InstNum").map(String::as_str), Some("2"));
        assert_eq!(
            map.get("_InstID_0").map(String::as_str),
            Some("DEV.WIFI.AP1")
        );
        assert_eq!(map.get("ACLPolicy_0").map(String::as_str), Some("Allow"));
        assert_eq!(
            map.get("_InstID_1").map(String::as_str),
            Some("DEV.WIFI.AP5")
        );
        assert_eq!(map.get("ACLPolicy_1").map(String::as_str), Some("Ban"));

        assert!(matches!(
            build_wlan_mac_filter_policy_fields(&policies, "DEV.WIFI.AP9", WlanMacFilterMode::Ban),
            Err(RouterError::ValidationError(_))
        ));
    }

    #[test]
    fn build_wlan_mac_filter_rule_fields_match_zte_schema() {
        let create = WlanMacFilterRulePayload {
            id: None,
            name: "Guest Phone".into(),
            ssid_id: "DEV.WIFI.AP1".into(),
            mac_address: "02:00:00:00:04:01".into(),
        };
        let cmap: HashMap<_, _> = build_wlan_mac_filter_rule_save_fields(&create)
            .into_iter()
            .collect();
        assert_eq!(cmap.get("IF_ACTION").map(String::as_str), Some("Apply"));
        assert_eq!(cmap.get("_InstID").map(String::as_str), Some("-1"));
        assert_eq!(cmap.get("Name").map(String::as_str), Some("Guest Phone"));
        assert_eq!(
            cmap.get("Interface").map(String::as_str),
            Some("DEV.WIFI.AP1")
        );
        assert_eq!(
            cmap.get("MACAddress").map(String::as_str),
            Some("02:00:00:00:04:01")
        );

        let dmap: HashMap<_, _> = build_wlan_mac_filter_rule_delete_fields("DEV.ACL3")
            .into_iter()
            .collect();
        assert_eq!(dmap.get("IF_ACTION").map(String::as_str), Some("Delete"));
        assert_eq!(dmap.get("_InstID").map(String::as_str), Some("DEV.ACL3"));
    }

    #[test]
    fn build_wifi_radio_and_advanced_control_fields_match_zte_schema() {
        let onoff = WlanBasicOnOffRaw {
            timer_enable: "0".into(),
            time_start_hour: "6".into(),
            time_start_min: "0".into(),
            time_end_hour: "0".into(),
            time_end_min: "0".into(),
            radio_schedule: Some(WifiRadioSchedule {
                enabled: false,
                start_time: "06:00".into(),
                end_time: "00:00".into(),
            }),
            radios: vec![
                WifiRadioState {
                    id: "DEV.WIFI.RD1".into(),
                    band: WifiBand::Band24g,
                    enabled: true,
                },
                WifiRadioState {
                    id: "DEV.WIFI.RD2".into(),
                    band: WifiBand::Band5g,
                    enabled: true,
                },
            ],
        };
        let rmap: HashMap<_, _> = build_wifi_radio_fields(&onoff, "DEV.WIFI.RD2", false)
            .expect("should build radio fields")
            .into_iter()
            .collect();
        assert_eq!(rmap.get("TimerEnable").map(String::as_str), Some("0"));
        assert_eq!(rmap.get("RadioStatus_0").map(String::as_str), Some("1"));
        assert_eq!(rmap.get("RadioStatus_1").map(String::as_str), Some("0"));
        assert_eq!(rmap.get("Band_1").map(String::as_str), Some("5GHz"));

        let bs_raw = BandSteeringRaw {
            inst_id: "IGD".into(),
            ssid_sync: 1,
            load_enable: "0".into(),
            rssi_lmt_24g: "-60".into(),
            rssi_lmt_5g: "-75".into(),
            slots: vec![xml::BandSteeringSlotRaw {
                ssid_id: "DEV.WIFI.AP1".into(),
                essid: "HomeWiFi".into(),
                passphrase: "ExamplePass24G!".into(),
            }],
        };
        let bs_off: HashMap<_, _> = build_band_steering_fields(&bs_raw, false)
            .into_iter()
            .collect();
        assert_eq!(bs_off.get("SSIDSync").map(String::as_str), Some("0"));
        assert_eq!(bs_off.get("BsSSIDEnable15").map(String::as_str), Some("0"));

        let bs_on: HashMap<_, _> = build_band_steering_fields(&bs_raw, true)
            .into_iter()
            .collect();
        assert_eq!(bs_on.get("SSIDSync").map(String::as_str), Some("1"));
        assert_eq!(bs_on.get("BsSSIDEnable15").map(String::as_str), Some("1"));
        assert_eq!(
            bs_on.get("BsSSIDName0").map(String::as_str),
            Some("HomeWiFi")
        );

        let iso: HashMap<_, _> = build_isolate_all_ssid_fields("IGD", true)
            .into_iter()
            .collect();
        assert_eq!(iso.get("IsolationEnable").map(String::as_str), Some("1"));

        let wps_entry = WpsEntryRaw {
            radio_id: "DEV.WIFI.RD1".into(),
            wps_inst_id: "DEV.WIFI.AP1.WPS".into(),
            enabled: false,
            wps_mode: "0".into(),
        };
        let wps_on: HashMap<_, _> = build_wps_fields(&wps_entry, true).into_iter().collect();
        assert_eq!(
            wps_on.get("SSID_InstID").map(String::as_str),
            Some("DEV.WIFI.AP1.WPS")
        );
        assert_eq!(wps_on.get("Enable").map(String::as_str), Some("1"));
        assert_eq!(wps_on.get("WPSChoose").map(String::as_str), Some("PBC"));

        let ch_24: HashMap<_, _> = build_channel_refresh_fields(WifiBand::Band24g)
            .into_iter()
            .collect();
        assert_eq!(ch_24.get("IF_ACTION").map(String::as_str), Some("W2BTN"));
        assert_eq!(ch_24.get("WLANID").map(String::as_str), Some("0"));

        let ch_5: HashMap<_, _> = build_channel_refresh_fields(WifiBand::Band5g)
            .into_iter()
            .collect();
        assert_eq!(ch_5.get("IF_ACTION").map(String::as_str), Some("W5BTN"));
        assert_eq!(ch_5.get("WLANID").map(String::as_str), Some("1"));
    }

    #[test]
    fn build_admin_password_fields_encrypts_old_and_new_passwords_when_set_encode_active() {
        let user = AccountUserRaw {
            inst_id: "IGD.AU2".into(),
            username: "admin".into(),
            right: "2".into(),
            enable: "1".into(),
            keyword: String::new(),
        };
        let payload = AdminPasswordPayload {
            current_password: "OldPassword1!".into(),
            new_password: "NewPassword2@".into(),
        };

        let encoded: HashMap<_, _> = build_admin_password_fields(&user, &payload, true, None)
            .expect("should encode admin password fields")
            .into_iter()
            .collect();
        assert_eq!(encoded.get("IF_ACTION").map(String::as_str), Some("Apply"));
        assert_eq!(encoded.get("_InstID").map(String::as_str), Some("IGD.AU2"));
        assert_eq!(encoded.get("Username").map(String::as_str), Some("admin"));
        assert_eq!(encoded.get("Right").map(String::as_str), Some("2"));
        assert_eq!(encoded.get("Enable").map(String::as_str), Some("1"));
        assert_ne!(
            encoded.get("Password").map(String::as_str),
            Some("OldPassword1!")
        );
        assert_ne!(
            encoded.get("NewPassword").map(String::as_str),
            Some("NewPassword2@")
        );
        assert!(encoded.contains_key("encode"));

        let plain: HashMap<_, _> = build_admin_password_fields(&user, &payload, false, None)
            .expect("should build plaintext admin password fields")
            .into_iter()
            .collect();
        assert_eq!(
            plain.get("Password").map(String::as_str),
            Some("OldPassword1!")
        );
        assert_eq!(
            plain.get("NewPassword").map(String::as_str),
            Some("NewPassword2@")
        );
        assert!(!plain.contains_key("encode"));
    }

    #[test]
    fn build_wifi_radio_schedule_and_radio_toggle_preserve_fields() {
        let onoff_with_active_timer = WlanBasicOnOffRaw {
            timer_enable: "1".into(),
            time_start_hour: "23".into(),
            time_start_min: "15".into(),
            time_end_hour: "6".into(),
            time_end_min: "30".into(),
            radio_schedule: Some(WifiRadioSchedule {
                enabled: true,
                start_time: "23:15".into(),
                end_time: "06:30".into(),
            }),
            radios: vec![
                WifiRadioState {
                    id: "DEV.WIFI.RD1".into(),
                    band: WifiBand::Band24g,
                    enabled: true,
                },
                WifiRadioState {
                    id: "DEV.WIFI.RD2".into(),
                    band: WifiBand::Band5g,
                    enabled: false,
                },
            ],
        };

        // Toggling radio power preserves TimerEnable=1 and all schedule time fields
        let radio_map: HashMap<_, _> =
            build_wifi_radio_fields(&onoff_with_active_timer, "DEV.WIFI.RD2", true)
                .expect("should preserve schedule on radio toggle")
                .into_iter()
                .collect();
        assert_eq!(radio_map.get("TimerEnable").map(String::as_str), Some("1"));
        assert_eq!(
            radio_map.get("RadioStatus_0").map(String::as_str),
            Some("1")
        );
        assert_eq!(
            radio_map.get("RadioStatus_1").map(String::as_str),
            Some("1")
        );
        assert_eq!(
            radio_map.get("TimeStartHour").map(String::as_str),
            Some("23")
        );
        assert_eq!(
            radio_map.get("TimeStartMin").map(String::as_str),
            Some("15")
        );
        assert_eq!(radio_map.get("TimeEndHour").map(String::as_str), Some("6"));
        assert_eq!(radio_map.get("TimeEndMin").map(String::as_str), Some("30"));

        // Updating schedule preserves existing radio power states (RD1=1, RD2=0)
        let schedule = WifiRadioSchedule {
            enabled: true,
            start_time: "22:45".into(),
            end_time: "07:05".into(),
        };
        let sched_map: HashMap<_, _> =
            build_wifi_radio_schedule_fields(&onoff_with_active_timer, &schedule)
                .expect("should build schedule fields")
                .into_iter()
                .collect();
        assert_eq!(
            sched_map.get("IF_ACTION").map(String::as_str),
            Some("Apply")
        );
        assert_eq!(sched_map.get("TimerEnable").map(String::as_str), Some("1"));
        assert_eq!(
            sched_map.get("RadioStatus_0").map(String::as_str),
            Some("1")
        );
        assert_eq!(
            sched_map.get("RadioStatus_1").map(String::as_str),
            Some("0")
        );
        assert_eq!(
            sched_map.get("TimeStartHour").map(String::as_str),
            Some("22")
        );
        assert_eq!(
            sched_map.get("TimeStartMin").map(String::as_str),
            Some("45")
        );
        assert_eq!(sched_map.get("TimeEndHour").map(String::as_str), Some("7"));
        assert_eq!(sched_map.get("TimeEndMin").map(String::as_str), Some("5"));

        // Disabling schedule sets TimerEnable=0
        let disabled_schedule = WifiRadioSchedule {
            enabled: false,
            start_time: "06:00".into(),
            end_time: "00:00".into(),
        };
        let disabled_map: HashMap<_, _> =
            build_wifi_radio_schedule_fields(&onoff_with_active_timer, &disabled_schedule)
                .expect("should build disabled schedule fields")
                .into_iter()
                .collect();
        assert_eq!(
            disabled_map.get("TimerEnable").map(String::as_str),
            Some("0")
        );

        // Rejects invalid time format and equal start/end when enabled
        let bad_time = WifiRadioSchedule {
            enabled: true,
            start_time: "25:00".into(),
            end_time: "06:00".into(),
        };
        assert!(matches!(
            build_wifi_radio_schedule_fields(&onoff_with_active_timer, &bad_time),
            Err(RouterError::ValidationError(_))
        ));

        let same_time = WifiRadioSchedule {
            enabled: true,
            start_time: "23:00".into(),
            end_time: "23:00".into(),
        };
        assert!(matches!(
            build_wifi_radio_schedule_fields(&onoff_with_active_timer, &same_time),
            Err(RouterError::ValidationError(_))
        ));
    }

    #[test]
    fn build_band_steering_config_fields_validates_rssi_and_preserves_slots() {
        let bs_raw = BandSteeringRaw {
            inst_id: "IGD".into(),
            ssid_sync: 0b0010, // slot 2 (bit 1) already synced, slot 1 (bit 0) off
            load_enable: "0".into(),
            rssi_lmt_24g: "-60".into(),
            rssi_lmt_5g: "-75".into(),
            slots: vec![
                xml::BandSteeringSlotRaw {
                    ssid_id: "DEV.WIFI.AP1".into(),
                    essid: "HomeWiFi".into(),
                    passphrase: "ExamplePass24G!".into(),
                },
                xml::BandSteeringSlotRaw {
                    ssid_id: "DEV.WIFI.AP2".into(),
                    essid: "GuestWiFi".into(),
                    passphrase: "GuestPass123!".into(),
                },
            ],
        };

        let cfg = BandSteeringConfig {
            enabled: true,
            load_balance_enabled: true,
            rssi_limit_24g: -55,
            rssi_limit_5g: -80,
        };
        let fields: HashMap<_, _> = build_band_steering_config_fields(&bs_raw, &cfg)
            .expect("valid band steering config should build")
            .into_iter()
            .collect();
        assert_eq!(fields.get("IF_ACTION").map(String::as_str), Some("Apply"));
        assert_eq!(fields.get("_InstID").map(String::as_str), Some("IGD"));
        // Bit 0 turned on while preserving bit 1 => 0b0011 = 3
        assert_eq!(fields.get("SSIDSync").map(String::as_str), Some("3"));
        assert_eq!(fields.get("BsSSIDEnable15").map(String::as_str), Some("1"));
        assert_eq!(fields.get("BsSSIDEnable26").map(String::as_str), Some("1"));
        assert_eq!(
            fields.get("BsSSIDName0").map(String::as_str),
            Some("HomeWiFi")
        );
        assert_eq!(
            fields.get("BsSSIDName1").map(String::as_str),
            Some("GuestWiFi")
        );
        assert_eq!(fields.get("BsLoadEnable").map(String::as_str), Some("1"));
        assert_eq!(fields.get("BsRssiLmt24G").map(String::as_str), Some("-55"));
        assert_eq!(fields.get("BsRssiLmt5G").map(String::as_str), Some("-80"));

        // Boundary values (-95 and -30) are accepted
        let boundary_cfg = BandSteeringConfig {
            enabled: false,
            load_balance_enabled: false,
            rssi_limit_24g: -30,
            rssi_limit_5g: -95,
        };
        let bfields: HashMap<_, _> = build_band_steering_config_fields(&bs_raw, &boundary_cfg)
            .expect("boundary RSSI values should be accepted")
            .into_iter()
            .collect();
        assert_eq!(bfields.get("SSIDSync").map(String::as_str), Some("2"));
        assert_eq!(bfields.get("BsLoadEnable").map(String::as_str), Some("0"));
        assert_eq!(bfields.get("BsRssiLmt24G").map(String::as_str), Some("-30"));
        assert_eq!(bfields.get("BsRssiLmt5G").map(String::as_str), Some("-95"));

        // Out-of-bounds RSSI values are rejected
        for (r24, r5) in [(-96, -75), (-29, -75), (-60, -96), (-60, -29)] {
            let bad = BandSteeringConfig {
                enabled: true,
                load_balance_enabled: false,
                rssi_limit_24g: r24,
                rssi_limit_5g: r5,
            };
            assert!(matches!(
                build_band_steering_config_fields(&bs_raw, &bad),
                Err(RouterError::ValidationError(_))
            ));
        }
    }

    #[test]
    fn port_forwarding_access_checks_distinguish_authorized_timeout_and_denied() {
        let valid_view = r#"<div id="PortForwarding"><span class="form-action">/?_type=menuData&_tag=firewall_portforwarding_lua.lua</span></div>"#;
        assert!(check_port_forwarding_view_access(valid_view).is_ok());

        let timeout_xml = "<ajax_response_xml_root><IF_ERRORSTR>SessionTimeout</IF_ERRORSTR></ajax_response_xml_root>";
        assert_eq!(
            check_port_forwarding_view_access(timeout_xml),
            Err(RouterError::SessionExpired)
        );
        assert_eq!(
            check_port_forwarding_data_access(timeout_xml),
            Err(RouterError::SessionExpired)
        );

        for denied_view in [
            "",
            "<html><body>Access Denied</body></html>",
            "<script>top.location.href='/';</script>",
        ] {
            assert!(matches!(
                check_port_forwarding_view_access(denied_view),
                Err(RouterError::UnsupportedPrivilege(_))
            ));
        }

        let valid_empty_data = "<ajax_response_xml_root><IF_ERRORSTR>SUCC</IF_ERRORSTR><OBJ_FWPM_ID></OBJ_FWPM_ID></ajax_response_xml_root>";
        assert!(check_port_forwarding_data_access(valid_empty_data).is_ok());

        for denied_data in [
            "",
            "<html><body>Forbidden</body></html>",
            "<ajax_response_xml_root><IF_ERRORSTR>FAIL</IF_ERRORSTR></ajax_response_xml_root>",
        ] {
            assert!(matches!(
                check_port_forwarding_data_access(denied_data),
                Err(RouterError::UnsupportedPrivilege(_))
            ));
        }
    }

    #[test]
    fn port_forwarding_form_fields_match_captured_order_and_preserve_interface() {
        let create_payload = PortForwardingPayload {
            id: None,
            name: "Home HTTPS".into(),
            enabled: true,
            protocol: PortForwardingProtocol::Tcp,
            internal_client: "192.168.1.50".into(),
            external_port_start: 8443,
            external_port_end: 8443,
            internal_port_start: 443,
            internal_port_end: 443,
            remote_host_start: Some("0.0.0.0".into()),
            remote_host_end: Some("0.0.0.0".into()),
        };

        let create_fields = build_port_forwarding_save_fields(&create_payload, None);
        let expected_create: Vec<(String, String)> = vec![
            ("IF_ACTION", "Apply"),
            ("Enable", "1"),
            ("_InstID", "-1"),
            ("RemoteHost", "0.0.0.0"),
            ("RemoteHostEndRange", "0.0.0.0"),
            ("AllInterface", "1"),
            ("Alias", "Home HTTPS"),
            ("Description", ""),
            ("Protocol", "TCP"),
            ("InternalClient", "192.168.1.50"),
            ("ExternalPort", "8443"),
            ("ExternalPortEndRange", "8443"),
            ("InternalPort", "443"),
            ("InternalPortEndRange", "443"),
            ("Btn_cancel_PortForwarding", ""),
            ("Btn_apply_PortForwarding", ""),
        ]
        .into_iter()
        .map(|(k, v)| (k.into(), v.into()))
        .collect();
        assert_eq!(create_fields, expected_create);

        // Edit preserving specific WAN interface (AllInterface=0 + Interface=DEV.IP.IF3)
        let existing_bound = PortForwardingRule {
            id: "DEV.NAT.PtMapping2".into(),
            name: "WireGuard".into(),
            enabled: true,
            protocol: PortForwardingProtocol::Udp,
            internal_client: "192.168.1.60".into(),
            external_port_start: 51820,
            external_port_end: 51825,
            internal_port_start: 51820,
            internal_port_end: 51825,
            remote_host_start: "203.0.113.10".into(),
            remote_host_end: "203.0.113.20".into(),
            all_interface: false,
            interface_id: Some("DEV.IP.IF3".into()),
        };

        let edit_payload = PortForwardingPayload {
            id: Some("DEV.NAT.PtMapping2".into()),
            name: "WireGuard Updated".into(),
            enabled: false,
            protocol: PortForwardingProtocol::Both,
            internal_client: "192.168.1.61".into(),
            external_port_start: 51820,
            external_port_end: 51825,
            internal_port_start: 51820,
            internal_port_end: 51825,
            remote_host_start: Some("203.0.113.10".into()),
            remote_host_end: Some("203.0.113.20".into()),
        };

        let edit_fields = build_port_forwarding_save_fields(&edit_payload, Some(&existing_bound));
        assert_eq!(edit_fields[0], ("IF_ACTION".into(), "Apply".into()));
        assert_eq!(edit_fields[1], ("Enable".into(), "0".into()));
        assert_eq!(
            edit_fields[2],
            ("_InstID".into(), "DEV.NAT.PtMapping2".into())
        );
        assert_eq!(edit_fields[5], ("AllInterface".into(), "0".into()));
        assert_eq!(edit_fields[6], ("Interface".into(), "DEV.IP.IF3".into()));
        assert_eq!(edit_fields[7], ("Alias".into(), "WireGuard Updated".into()));
        assert_eq!(edit_fields[9], ("Protocol".into(), "BOTH".into()));

        // Delete preserves full field list including AllInterface=0 and Interface=DEV.IP.IF3
        let del_fields = build_port_forwarding_delete_fields(&existing_bound);
        assert_eq!(del_fields[0], ("IF_ACTION".into(), "Delete".into()));
        assert_eq!(del_fields[1], ("Enable".into(), "1".into()));
        assert_eq!(
            del_fields[2],
            ("_InstID".into(), "DEV.NAT.PtMapping2".into())
        );
        assert_eq!(del_fields[5], ("AllInterface".into(), "0".into()));
        assert_eq!(del_fields[6], ("Interface".into(), "DEV.IP.IF3".into()));
        assert_eq!(del_fields[9], ("Protocol".into(), "UDP".into()));
        assert_eq!(
            del_fields[16],
            ("Btn_apply_PortForwarding".into(), String::new())
        );
    }

    #[test]
    fn pon_optical_access_checks_distinguish_authorized_timeout_and_denied() {
        let valid_view = r#"<div id="PonInfoOptical"><span class="form-action">/?_type=menuData&_tag=optical_info_lua.lua</span></div>"#;
        assert!(check_pon_optical_view_access(valid_view).is_ok());

        let timeout_xml = "<ajax_response_xml_root><IF_ERRORSTR>SessionTimeout</IF_ERRORSTR></ajax_response_xml_root>";
        assert_eq!(
            check_pon_optical_view_access(timeout_xml),
            Err(RouterError::SessionExpired)
        );
        assert_eq!(
            check_pon_optical_data_access(timeout_xml),
            Err(RouterError::SessionExpired)
        );

        for denied_view in [
            "",
            "<html><body>Access Denied</body></html>",
            "<script>top.location.href='/';</script>",
        ] {
            assert!(matches!(
                check_pon_optical_view_access(denied_view),
                Err(RouterError::UnsupportedPrivilege(_))
            ));
        }

        let valid_data = "<ajax_response_xml_root><IF_ERRORSTR>SUCC</IF_ERRORSTR><OBJ_PON_OPTICALPARA_ID></OBJ_PON_OPTICALPARA_ID></ajax_response_xml_root>";
        assert!(check_pon_optical_data_access(valid_data).is_ok());

        for denied_data in [
            "",
            "<html><body>Forbidden</body></html>",
            "<ajax_response_xml_root><IF_ERRORSTR>FAIL</IF_ERRORSTR></ajax_response_xml_root>",
        ] {
            assert!(matches!(
                check_pon_optical_data_access(denied_data),
                Err(RouterError::UnsupportedPrivilege(_))
            ));
        }
    }
}
