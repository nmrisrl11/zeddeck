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
            .field(
                "password",
                &self.password.as_ref().map(|_| "[REDACTED]"),
            )
            .field("hidden", &self.hidden)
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
}

impl fmt::Debug for WifiUpdatePayload {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("WifiUpdatePayload")
            .field("id", &self.id)
            .field("ssid", &self.ssid)
            .field("password", &"[REDACTED]")
            .field("enabled", &self.enabled)
            .field("hidden", &self.hidden)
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
        };
        let debug_str = format!("{net:?}");
        assert!(!debug_str.contains("SuperSecretPass123!"));
        assert!(debug_str.contains("[REDACTED]"));

        let payload = WifiUpdatePayload {
            id: "DEV.WIFI.AP5".into(),
            ssid: "HomeWiFi_5G".into(),
            password: "AnotherSecret456!".into(),
            enabled: true,
            hidden: false,
        };
        let payload_debug = format!("{payload:?}");
        assert!(!payload_debug.contains("AnotherSecret456!"));
        assert!(payload_debug.contains("[REDACTED]"));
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
        assert_eq!(
            serde_json::to_string(&WifiBand::Band5g).unwrap(),
            "\"5G\""
        );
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
        };
        let devices = vec![
            make_dev("AA:BB:CC:DD:EE:01", DeviceInterface::Wifi5g),
            make_dev("AA:BB:CC:DD:EE:02", DeviceInterface::Wifi5g),
            make_dev("AA:BB:CC:DD:EE:03", DeviceInterface::Wifi24g),
            make_dev("AA:BB:CC:DD:EE:04", DeviceInterface::Lan),
        ];

        let status = RouterStatus::from_devices(&devices, Some(3600), Some(12), Some(48), 1_700_000_000_000);
        assert_eq!(status.wifi_5g_count, 2);
        assert_eq!(status.wifi_24g_count, 1);
        assert_eq!(status.lan_count, 1);
        assert_eq!(status.total_devices, 4);
        assert!(status.connected);
    }
}
