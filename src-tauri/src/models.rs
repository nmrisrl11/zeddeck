use std::fmt;

use serde::{Deserialize, Serialize};

/// Normalized router hardware & firmware metadata returned after login.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RouterInfo {
    pub model: String,
    pub gateway_url: String,
    pub firmware_version: Option<String>,
    pub hardware_version: Option<String>,
    pub serial_number: Option<String>,
}

/// High-level router health and connected-client counts for the Overview dashboard.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RouterStatus {
    pub connected: bool,
    pub uptime_seconds: Option<u64>,
    pub cpu_usage_percent: Option<u8>,
    pub memory_usage_percent: Option<u8>,
    pub wifi_24g_count: usize,
    pub wifi_5g_count: usize,
    pub lan_count: usize,
    pub total_devices: usize,
    pub last_synced_at: u64,
}

impl RouterStatus {
    /// Builds a `RouterStatus` by tallying device counts across interfaces.
    pub fn from_devices(
        devices: &[ConnectedDevice],
        uptime_seconds: Option<u64>,
        cpu_usage_percent: Option<u8>,
        memory_usage_percent: Option<u8>,
        last_synced_at: u64,
    ) -> Self {
        let mut wifi_24g_count = 0usize;
        let mut wifi_5g_count = 0usize;
        let mut lan_count = 0usize;

        for device in devices {
            match device.interface {
                DeviceInterface::Wifi24g => wifi_24g_count += 1,
                DeviceInterface::Wifi5g => wifi_5g_count += 1,
                DeviceInterface::Lan => lan_count += 1,
            }
        }

        Self {
            connected: true,
            uptime_seconds,
            cpu_usage_percent,
            memory_usage_percent,
            wifi_24g_count,
            wifi_5g_count,
            lan_count,
            total_devices: devices.len(),
            last_synced_at,
        }
    }
}

/// Physical or wireless interface a client is connected on.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum DeviceInterface {
    #[serde(rename = "wifi_24g")]
    Wifi24g,
    #[serde(rename = "wifi_5g")]
    Wifi5g,
    #[serde(rename = "lan")]
    Lan,
}

/// Normalized LAN or Wi-Fi client device.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConnectedDevice {
    pub id: String,
    pub hostname: String,
    pub ip_address: String,
    pub ipv6_address: Option<String>,
    pub mac_address: String,
    pub interface: DeviceInterface,
    pub ssid_index: Option<u8>,
    pub ssid_name: Option<String>,
    pub lan_port: Option<String>,
    pub active: bool,
    pub signal_strength: Option<i32>,
    pub tx_rate_mbps: Option<u32>,
    pub rx_rate_mbps: Option<u32>,
    #[serde(default)]
    pub current_mode: Option<String>,
    #[serde(default)]
    pub channel_width: Option<String>,
    #[serde(default)]
    pub snr: Option<i32>,
    #[serde(default)]
    pub noise: Option<i32>,
    #[serde(default)]
    pub mcs: Option<u16>,
    #[serde(default)]
    pub connect_time: Option<String>,
    #[serde(default)]
    pub link_time_seconds: Option<u64>,
    #[serde(default)]
    pub rx_bytes: Option<u64>,
    #[serde(default)]
    pub tx_bytes: Option<u64>,
    #[serde(default)]
    pub rx_packets: Option<u64>,
    #[serde(default)]
    pub tx_packets: Option<u64>,
}

/// Radio frequency band for a Wi-Fi SSID slot.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum WifiBand {
    #[serde(rename = "2.4G")]
    Band24g,
    #[serde(rename = "5G")]
    Band5g,
}

/// Normalized Wi-Fi SSID configuration exposed to the Wi-Fi view.
#[derive(Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WifiNetwork {
    pub id: String,
    pub psk_id: Option<String>,
    pub alias: Option<String>,
    pub band: WifiBand,
    pub ssid: String,
    pub enabled: bool,
    pub security_mode: String,
    pub password: Option<String>,
    pub hidden: bool,
    #[serde(default)]
    pub vap_isolation_enabled: Option<bool>,
    #[serde(default)]
    pub max_clients: Option<u16>,
}

impl fmt::Debug for WifiNetwork {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("WifiNetwork")
            .field("id", &self.id)
            .field("psk_id", &self.psk_id)
            .field("alias", &self.alias)
            .field("band", &self.band)
            .field("ssid", &self.ssid)
            .field("enabled", &self.enabled)
            .field("security_mode", &self.security_mode)
            .field("password", &self.password.as_ref().map(|_| "[REDACTED]"))
            .field("hidden", &self.hidden)
            .field("vap_isolation_enabled", &self.vap_isolation_enabled)
            .field("max_clients", &self.max_clients)
            .finish()
    }
}

/// Payload sent from the frontend to update a Wi-Fi SSID configuration.
#[derive(Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WifiUpdatePayload {
    pub id: String,
    pub ssid: String,
    pub password: String,
    pub enabled: bool,
    pub hidden: bool,
    #[serde(default)]
    pub vap_isolation_enabled: Option<bool>,
    #[serde(default)]
    pub max_clients: Option<u16>,
}

impl fmt::Debug for WifiUpdatePayload {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("WifiUpdatePayload")
            .field("id", &self.id)
            .field("ssid", &self.ssid)
            .field("password", &"[REDACTED]")
            .field("enabled", &self.enabled)
            .field("hidden", &self.hidden)
            .field("vap_isolation_enabled", &self.vap_isolation_enabled)
            .field("max_clients", &self.max_clients)
            .finish()
    }
}

/// Enforcement action applied by a parental control / MAC blocking rule.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Default, Serialize, Deserialize)]
pub enum ParentalControlAction {
    #[default]
    #[serde(rename = "block_internet")]
    BlockInternet,
    #[serde(rename = "url_blacklist")]
    UrlBlacklist,
    #[serde(rename = "url_whitelist")]
    UrlWhitelist,
}

/// Normalized MAC-based parental control / internet access rule.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ParentalControlRule {
    pub id: String,
    pub name: String,
    pub mac_address: String,
    pub enabled: bool,
    /// 7-bit day-of-week bitmask (`Sun=64, Mon=32, Tue=16, Wed=8, Thu=4, Fri=2, Sat=1`; `127` = Everyday).
    pub days_mask: u8,
    /// Block window start in 24-hour `HH:MM` format (e.g. `"00:00"`).
    pub start_time: String,
    /// Block window end in 24-hour `HH:MM` format (e.g. `"23:59"`).
    pub end_time: String,
    pub action: ParentalControlAction,
}

/// Payload sent from the frontend to create (`id: None`) or update (`id: Some(...)`) a parental control rule.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ParentalControlPayload {
    pub id: Option<String>,
    pub name: String,
    pub mac_address: String,
    pub enabled: bool,
    /// 7-bit day-of-week bitmask (`1..=127`; `127` = Everyday).
    pub days_mask: u8,
    /// Block window start in 24-hour `HH:MM` format (e.g. `"00:00"`).
    pub start_time: String,
    /// Block window end in 24-hour `HH:MM` format (e.g. `"23:59"`).
    pub end_time: String,
}

/// Enforcement mode for WLAN SSID MAC filtering (`wlan_macfilteraclpolicy_lua.lua`).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Default, Serialize, Deserialize)]
pub enum WlanMacFilterMode {
    #[default]
    #[serde(rename = "disabled")]
    Disabled,
    #[serde(rename = "ban")]
    Ban,
    #[serde(rename = "allow")]
    Allow,
}

/// Per-SSID WLAN MAC filter policy (`OBJ_WLANAP_ID` -> `ACLPolicy`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WlanMacFilterPolicy {
    pub ssid_id: String,
    pub alias: String,
    pub band: WifiBand,
    pub mode: WlanMacFilterMode,
}

/// Individual WLAN MAC filter entry (`OBJ_ACLCFG_ID`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WlanMacFilterRule {
    pub id: String,
    pub name: String,
    pub ssid_id: String,
    pub ssid_alias: String,
    pub mac_address: String,
}

/// Combined WLAN MAC filter policies and rules returned by `get_wlan_mac_filter_state`.
#[derive(Debug, Clone, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WlanMacFilterState {
    pub policies: Vec<WlanMacFilterPolicy>,
    pub rules: Vec<WlanMacFilterRule>,
}

/// Payload to create (`id: None`) or update (`id: Some(...)`) a WLAN MAC filter rule.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WlanMacFilterRulePayload {
    pub id: Option<String>,
    pub name: String,
    pub ssid_id: String,
    pub mac_address: String,
}

/// Transport protocol matched by a NAT port forwarding rule (`OBJ_FWPM_ID` -> `Protocol`).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Default, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum PortForwardingProtocol {
    #[default]
    Tcp,
    Udp,
    Both,
}

/// Normalized NAT port forwarding rule (`OBJ_FWPM_ID` in `firewall_portforwarding_lua.lua`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PortForwardingRule {
    pub id: String,
    pub name: String,
    pub enabled: bool,
    pub protocol: PortForwardingProtocol,
    pub internal_client: String,
    pub external_port_start: u16,
    pub external_port_end: u16,
    pub internal_port_start: u16,
    pub internal_port_end: u16,
    pub remote_host_start: String,
    pub remote_host_end: String,
    pub all_interface: bool,
    pub interface_id: Option<String>,
}

/// Payload sent from the frontend to create (`id: None`) or update (`id: Some(...)`)
/// a NAT port forwarding rule.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PortForwardingPayload {
    pub id: Option<String>,
    pub name: String,
    pub enabled: bool,
    pub protocol: PortForwardingProtocol,
    pub internal_client: String,
    pub external_port_start: u16,
    pub external_port_end: u16,
    pub internal_port_start: u16,
    pub internal_port_end: u16,
    #[serde(default)]
    pub remote_host_start: Option<String>,
    #[serde(default)]
    pub remote_host_end: Option<String>,
}

/// Physical Wi-Fi radio power state (`OBJ_WLANSETTING_ID` -> `RadioStatus`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WifiRadioState {
    pub id: String,
    pub band: WifiBand,
    pub enabled: bool,
}

/// Wi-Fi radio sleep/timer schedule (`OBJ_WLANTIMECFG_ID` + `OBJ_WLANTIME_ID`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WifiRadioSchedule {
    pub enabled: bool,
    /// Schedule window start in 24-hour `HH:MM` format (e.g. `"23:00"`).
    pub start_time: String,
    /// Schedule window end in 24-hour `HH:MM` format (e.g. `"06:00"`).
    pub end_time: String,
}

/// Band Steering tuning parameters (`OBJ_SPLIT_BANDSTEERING_ID` + `OBJ_MULTIAP_BANDSTEER_ID`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BandSteeringConfig {
    pub enabled: bool,
    pub load_balance_enabled: bool,
    pub rssi_limit_24g: i32,
    pub rssi_limit_5g: i32,
}

/// Aggregated Wi-Fi radio and advanced toggle settings (`wlanBasic`, `wifibandsteer`, `isolate`, `wps`).
#[derive(Debug, Clone, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WifiAdvancedSettings {
    pub radios: Vec<WifiRadioState>,
    pub band_steering_enabled: Option<bool>,
    pub ssid_sync_enabled: Option<bool>,
    pub isolate_all_ssid: Option<bool>,
    pub wps_enabled: Option<bool>,
    #[serde(default)]
    pub radio_schedule: Option<WifiRadioSchedule>,
    #[serde(default)]
    pub band_steering_config: Option<BandSteeringConfig>,
}

/// Neighboring Wi-Fi access point discovered by the router's RF survey (`OBJ_WLANGETNEBAP_ID`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NearbyWifiNetwork {
    pub ssid: String,
    pub bssid: String,
    pub band: WifiBand,
    pub channel: Option<u16>,
    pub rssi: Option<i32>,
    pub security_mode: String,
}

/// Active or configured WAN internet uplink status (`ID_WAN_COMFIG`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WanConnectionStatus {
    pub id: String,
    pub name: String,
    pub status: String,
    pub ip_address: Option<String>,
    pub ipv6_address: Option<String>,
    pub gateway: Option<String>,
    pub dns_servers: Vec<String>,
    pub uptime_seconds: Option<u64>,
    pub connection_type: String,
}

/// Physical Ethernet LAN port link and counter telemetry (`OBJ_PON_PORT_BASIC_STATUS_ID`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LanPortStatus {
    pub id: String,
    pub name: String,
    pub linked: bool,
    pub speed_mbps: Option<u32>,
    pub duplex: Option<String>,
    pub rx_bytes: u64,
    pub tx_bytes: u64,
    pub rx_packets: u64,
    pub tx_packets: u64,
}

/// Combined WAN uplink and physical LAN Ethernet port telemetry.
#[derive(Debug, Clone, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NetworkTelemetry {
    pub wan_connections: Vec<WanConnectionStatus>,
    pub lan_ports: Vec<LanPortStatus>,
}

/// Payload for updating the active router admin account password (`devauth_accountmgr_lua.lua`).
///
/// Security invariant: Custom `Debug` implementation redacts both password fields.
#[derive(Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AdminPasswordPayload {
    pub current_password: String,
    pub new_password: String,
}

impl fmt::Debug for AdminPasswordPayload {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("AdminPasswordPayload")
            .field("current_password", &"[REDACTED]")
            .field("new_password", &"[REDACTED]")
            .finish()
    }
}

/// Batched dashboard snapshot returned by a single Tauri IPC refresh command.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DashboardState {
    pub info: RouterInfo,
    pub status: RouterStatus,
    pub devices: Vec<ConnectedDevice>,
    pub wifi: Vec<WifiNetwork>,
    #[serde(default)]
    pub parental_controls: Vec<ParentalControlRule>,
}

/// Non-sensitive connection profile metadata returned to the Connect screen.
///
/// Security invariant: Never contains the router admin password.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SavedProfile {
    pub gateway_url: String,
    pub username: String,
    pub has_saved_password: bool,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn debug_redacts_wifi_passwords() {
        let net = WifiNetwork {
            id: "DEV.WIFI.AP1".into(),
            psk_id: Some("DEV.WIFI.AP1.PSK1".into()),
            alias: Some("SSID1".into()),
            band: WifiBand::Band24g,
            ssid: "HomeWiFi".into(),
            enabled: true,
            security_mode: "WPA2-PSK".into(),
            password: Some("SuperSecretPass123!".into()),
            hidden: false,
            vap_isolation_enabled: Some(true),
            max_clients: Some(16),
        };
        let debug_str = format!("{net:?}");
        assert!(!debug_str.contains("SuperSecretPass123!"));
        assert!(debug_str.contains("[REDACTED]"));
        assert!(debug_str.contains("vap_isolation_enabled: Some(true)"));
        assert!(debug_str.contains("max_clients: Some(16)"));

        let payload = WifiUpdatePayload {
            id: "DEV.WIFI.AP5".into(),
            ssid: "HomeWiFi_5G".into(),
            password: "AnotherSecret456!".into(),
            enabled: true,
            hidden: false,
            vap_isolation_enabled: Some(false),
            max_clients: Some(32),
        };
        let payload_debug = format!("{payload:?}");
        assert!(!payload_debug.contains("AnotherSecret456!"));
        assert!(payload_debug.contains("[REDACTED]"));
        assert!(payload_debug.contains("max_clients: Some(32)"));
    }

    #[test]
    fn enum_serialization_matches_ipc_contract() {
        assert_eq!(
            serde_json::to_string(&DeviceInterface::Wifi24g).unwrap(),
            "\"wifi_24g\""
        );
        assert_eq!(
            serde_json::to_string(&DeviceInterface::Wifi5g).unwrap(),
            "\"wifi_5g\""
        );
        assert_eq!(
            serde_json::to_string(&DeviceInterface::Lan).unwrap(),
            "\"lan\""
        );
        assert_eq!(
            serde_json::to_string(&WifiBand::Band24g).unwrap(),
            "\"2.4G\""
        );
        assert_eq!(serde_json::to_string(&WifiBand::Band5g).unwrap(), "\"5G\"");
        assert_eq!(
            serde_json::to_string(&ParentalControlAction::BlockInternet).unwrap(),
            "\"block_internet\""
        );
        assert_eq!(
            serde_json::to_string(&ParentalControlAction::UrlBlacklist).unwrap(),
            "\"url_blacklist\""
        );
        assert_eq!(
            serde_json::to_string(&ParentalControlAction::UrlWhitelist).unwrap(),
            "\"url_whitelist\""
        );
    }

    #[test]
    fn parental_control_structs_serialize_camel_case() {
        let rule = ParentalControlRule {
            id: "IGD.PCTRL1".into(),
            name: "Kids Tablet".into(),
            mac_address: "02:00:00:00:03:01".into(),
            enabled: true,
            days_mask: 127,
            start_time: "00:00".into(),
            end_time: "23:59".into(),
            action: ParentalControlAction::BlockInternet,
        };
        let json = serde_json::to_value(&rule).unwrap();
        assert_eq!(json["id"], "IGD.PCTRL1");
        assert_eq!(json["macAddress"], "02:00:00:00:03:01");
        assert_eq!(json["daysMask"], 127);
        assert_eq!(json["startTime"], "00:00");
        assert_eq!(json["endTime"], "23:59");
        assert_eq!(json["action"], "block_internet");
    }

    #[test]
    fn router_status_tallies_device_interfaces() {
        let make_dev = |id: &str, iface: DeviceInterface| ConnectedDevice {
            id: id.into(),
            hostname: "host".into(),
            ip_address: "192.168.1.10".into(),
            ipv6_address: None,
            mac_address: id.into(),
            interface: iface,
            ssid_index: None,
            ssid_name: None,
            lan_port: None,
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
        };
        let devices = vec![
            make_dev("AA:BB:CC:DD:EE:01", DeviceInterface::Wifi5g),
            make_dev("AA:BB:CC:DD:EE:02", DeviceInterface::Wifi5g),
            make_dev("AA:BB:CC:DD:EE:03", DeviceInterface::Wifi24g),
            make_dev("AA:BB:CC:DD:EE:04", DeviceInterface::Lan),
        ];

        let status =
            RouterStatus::from_devices(&devices, Some(3600), Some(12), Some(48), 1_700_000_000_000);
        assert_eq!(status.wifi_5g_count, 2);
        assert_eq!(status.wifi_24g_count, 1);
        assert_eq!(status.lan_count, 1);
        assert_eq!(status.total_devices, 4);
        assert!(status.connected);
    }

    #[test]
    fn debug_redacts_admin_password_payload() {
        let payload = AdminPasswordPayload {
            current_password: "OldSuperSecret1!".into(),
            new_password: "NewSuperSecret2@".into(),
        };
        let debug_str = format!("{payload:?}");
        assert!(!debug_str.contains("OldSuperSecret1!"));
        assert!(!debug_str.contains("NewSuperSecret2@"));
        assert!(debug_str.contains("[REDACTED]"));
    }

    #[test]
    fn new_control_models_serialize_camel_case() {
        assert_eq!(
            serde_json::to_string(&WlanMacFilterMode::Disabled).unwrap(),
            "\"disabled\""
        );
        assert_eq!(
            serde_json::to_string(&WlanMacFilterMode::Ban).unwrap(),
            "\"ban\""
        );
        assert_eq!(
            serde_json::to_string(&WlanMacFilterMode::Allow).unwrap(),
            "\"allow\""
        );

        let policy = WlanMacFilterPolicy {
            ssid_id: "DEV.WIFI.AP1".into(),
            alias: "SSID1".into(),
            band: WifiBand::Band24g,
            mode: WlanMacFilterMode::Ban,
        };
        let pjson = serde_json::to_value(&policy).unwrap();
        assert_eq!(pjson["ssidId"], "DEV.WIFI.AP1");
        assert_eq!(pjson["mode"], "ban");

        let rule = WlanMacFilterRule {
            id: "DEV.ACL3".into(),
            name: "Guest Phone".into(),
            ssid_id: "DEV.WIFI.AP1".into(),
            ssid_alias: "SSID1".into(),
            mac_address: "02:00:00:00:05:01".into(),
        };
        let rjson = serde_json::to_value(&rule).unwrap();
        assert_eq!(rjson["ssidId"], "DEV.WIFI.AP1");
        assert_eq!(rjson["ssidAlias"], "SSID1");
        assert_eq!(rjson["macAddress"], "02:00:00:00:05:01");

        let adv = WifiAdvancedSettings {
            radios: vec![WifiRadioState {
                id: "DEV.WIFI.RD1".into(),
                band: WifiBand::Band24g,
                enabled: true,
            }],
            band_steering_enabled: Some(true),
            ssid_sync_enabled: Some(true),
            isolate_all_ssid: Some(false),
            wps_enabled: Some(false),
            radio_schedule: Some(WifiRadioSchedule {
                enabled: true,
                start_time: "23:00".into(),
                end_time: "06:00".into(),
            }),
            band_steering_config: Some(BandSteeringConfig {
                enabled: true,
                load_balance_enabled: false,
                rssi_limit_24g: -60,
                rssi_limit_5g: -75,
            }),
        };
        let ajson = serde_json::to_value(&adv).unwrap();
        assert_eq!(ajson["bandSteeringEnabled"], true);
        assert_eq!(ajson["ssidSyncEnabled"], true);
        assert_eq!(ajson["isolateAllSsid"], false);
        assert_eq!(ajson["wpsEnabled"], false);
        assert_eq!(ajson["radioSchedule"]["enabled"], true);
        assert_eq!(ajson["radioSchedule"]["startTime"], "23:00");
        assert_eq!(ajson["radioSchedule"]["endTime"], "06:00");
        assert_eq!(ajson["bandSteeringConfig"]["enabled"], true);
        assert_eq!(ajson["bandSteeringConfig"]["loadBalanceEnabled"], false);
        assert_eq!(ajson["bandSteeringConfig"]["rssiLimit24g"], -60);
        assert_eq!(ajson["bandSteeringConfig"]["rssiLimit5g"], -75);

        let nearby = NearbyWifiNetwork {
            ssid: "NeighborNet".into(),
            bssid: "02:00:00:00:09:01".into(),
            band: WifiBand::Band5g,
            channel: Some(36),
            rssi: Some(-58),
            security_mode: "WPA2-PSK".into(),
        };
        let njson = serde_json::to_value(&nearby).unwrap();
        assert_eq!(njson["securityMode"], "WPA2-PSK");
        assert_eq!(njson["band"], "5G");

        let telemetry = NetworkTelemetry {
            wan_connections: vec![WanConnectionStatus {
                id: "IGD.WD1.WCD1.WCIP1".into(),
                name: "INTERNET_R_VID_100".into(),
                status: "Connected".into(),
                ip_address: Some("198.51.100.42".into()),
                ipv6_address: None,
                gateway: Some("198.51.100.1".into()),
                dns_servers: vec!["1.1.1.1".into()],
                uptime_seconds: Some(86_400),
                connection_type: "DHCP (IPv4)".into(),
            }],
            lan_ports: vec![LanPortStatus {
                id: "DEV.ETH.IF2".into(),
                name: "LAN2".into(),
                linked: true,
                speed_mbps: Some(1000),
                duplex: Some("Full".into()),
                rx_bytes: 1024,
                tx_bytes: 2048,
                rx_packets: 10,
                tx_packets: 20,
            }],
        };
        let tjson = serde_json::to_value(&telemetry).unwrap();
        assert_eq!(tjson["wanConnections"][0]["ipAddress"], "198.51.100.42");
        assert_eq!(tjson["wanConnections"][0]["dnsServers"][0], "1.1.1.1");
        assert_eq!(tjson["wanConnections"][0]["connectionType"], "DHCP (IPv4)");
        assert_eq!(tjson["lanPorts"][0]["speedMbps"], 1000);
        assert_eq!(tjson["lanPorts"][0]["rxBytes"], 1024);
        assert_eq!(tjson["lanPorts"][0]["txPackets"], 20);
    }

    #[test]
    fn extended_models_support_serde_default_and_camel_case() {
        let legacy_device_json = r#"{
            "id": "02:00:00:00:02:01",
            "hostname": "Phone-24G",
            "ipAddress": "192.168.1.20",
            "ipv6Address": null,
            "macAddress": "02:00:00:00:02:01",
            "interface": "wifi_24g",
            "ssidIndex": 1,
            "ssidName": "HomeWiFi",
            "lanPort": null,
            "active": true,
            "signalStrength": -65,
            "txRateMbps": 150,
            "rxRateMbps": 81
        }"#;
        let legacy_device: ConnectedDevice =
            serde_json::from_str(legacy_device_json).expect("legacy ConnectedDevice should parse");
        assert_eq!(legacy_device.current_mode, None);
        assert_eq!(legacy_device.channel_width, None);
        assert_eq!(legacy_device.snr, None);
        assert_eq!(legacy_device.noise, None);
        assert_eq!(legacy_device.mcs, None);
        assert_eq!(legacy_device.connect_time, None);
        assert_eq!(legacy_device.link_time_seconds, None);
        assert_eq!(legacy_device.rx_bytes, None);
        assert_eq!(legacy_device.tx_bytes, None);
        assert_eq!(legacy_device.rx_packets, None);
        assert_eq!(legacy_device.tx_packets, None);

        let rich_device = ConnectedDevice {
            current_mode: Some("11ac".into()),
            channel_width: Some("80MHz".into()),
            snr: Some(44),
            noise: Some(-96),
            mcs: Some(9),
            connect_time: Some("2026/01/15 Thu 05:32:10".into()),
            link_time_seconds: Some(9_831),
            rx_bytes: Some(55_440_307),
            tx_bytes: Some(198_165_845),
            rx_packets: Some(134_072),
            tx_packets: Some(196_832),
            ..legacy_device
        };
        let djson = serde_json::to_value(&rich_device).unwrap();
        assert_eq!(djson["currentMode"], "11ac");
        assert_eq!(djson["channelWidth"], "80MHz");
        assert_eq!(djson["snr"], 44);
        assert_eq!(djson["noise"], -96);
        assert_eq!(djson["mcs"], 9);
        assert_eq!(djson["connectTime"], "2026/01/15 Thu 05:32:10");
        assert_eq!(djson["linkTimeSeconds"], 9_831);
        assert_eq!(djson["rxBytes"], 55_440_307);
        assert_eq!(djson["txBytes"], 198_165_845);
        assert_eq!(djson["rxPackets"], 134_072);
        assert_eq!(djson["txPackets"], 196_832);

        let legacy_wifi_update = r#"{
            "id": "DEV.WIFI.AP1",
            "ssid": "HomeWiFi",
            "password": "ValidPassword123",
            "enabled": true,
            "hidden": false
        }"#;
        let parsed_update: WifiUpdatePayload = serde_json::from_str(legacy_wifi_update)
            .expect("legacy WifiUpdatePayload should deserialize");
        assert_eq!(parsed_update.vap_isolation_enabled, None);
        assert_eq!(parsed_update.max_clients, None);

        let legacy_adv = r#"{
            "radios": [],
            "bandSteeringEnabled": true,
            "ssidSyncEnabled": true,
            "isolateAllSsid": false,
            "wpsEnabled": false
        }"#;
        let parsed_adv: WifiAdvancedSettings = serde_json::from_str(legacy_adv)
            .expect("legacy WifiAdvancedSettings should deserialize");
        assert_eq!(parsed_adv.radio_schedule, None);
        assert_eq!(parsed_adv.band_steering_config, None);
    }

    #[test]
    fn port_forwarding_models_match_camel_case_ipc_contract() {
        assert_eq!(
            serde_json::to_string(&PortForwardingProtocol::Tcp).unwrap(),
            "\"tcp\""
        );
        assert_eq!(
            serde_json::to_string(&PortForwardingProtocol::Udp).unwrap(),
            "\"udp\""
        );
        assert_eq!(
            serde_json::to_string(&PortForwardingProtocol::Both).unwrap(),
            "\"both\""
        );

        let rule = PortForwardingRule {
            id: "DEV.NAT.PtMapping1".into(),
            name: "Home Server".into(),
            enabled: true,
            protocol: PortForwardingProtocol::Both,
            internal_client: "192.168.1.50".into(),
            external_port_start: 8080,
            external_port_end: 8081,
            internal_port_start: 80,
            internal_port_end: 81,
            remote_host_start: "0.0.0.0".into(),
            remote_host_end: "0.0.0.0".into(),
            all_interface: true,
            interface_id: None,
        };
        let json = serde_json::to_value(&rule).unwrap();
        assert_eq!(json["id"], "DEV.NAT.PtMapping1");
        assert_eq!(json["name"], "Home Server");
        assert_eq!(json["enabled"], true);
        assert_eq!(json["protocol"], "both");
        assert_eq!(json["internalClient"], "192.168.1.50");
        assert_eq!(json["externalPortStart"], 8080);
        assert_eq!(json["externalPortEnd"], 8081);
        assert_eq!(json["internalPortStart"], 80);
        assert_eq!(json["internalPortEnd"], 81);
        assert_eq!(json["remoteHostStart"], "0.0.0.0");
        assert_eq!(json["remoteHostEnd"], "0.0.0.0");
        assert_eq!(json["allInterface"], true);
        assert!(json["interfaceId"].is_null());

        let minimal_payload_json = r#"{
            "id": null,
            "name": "SSH Bastion",
            "enabled": true,
            "protocol": "tcp",
            "internalClient": "192.168.1.25",
            "externalPortStart": 2222,
            "externalPortEnd": 2222,
            "internalPortStart": 22,
            "internalPortEnd": 22
        }"#;
        let payload: PortForwardingPayload = serde_json::from_str(minimal_payload_json)
            .expect("PortForwardingPayload without optional remote hosts should deserialize");
        assert_eq!(payload.id, None);
        assert_eq!(payload.protocol, PortForwardingProtocol::Tcp);
        assert_eq!(payload.remote_host_start, None);
        assert_eq!(payload.remote_host_end, None);
    }
}
