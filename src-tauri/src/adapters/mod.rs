use std::future::Future;
use std::pin::Pin;

use crate::error::RouterError;
use crate::models::{
    AdminPasswordPayload, BandSteeringConfig, ConnectedDevice, NearbyWifiNetwork, NetworkTelemetry,
    ParentalControlPayload, ParentalControlRule, PortForwardingPayload, PortForwardingRule,
    RouterInfo, RouterStatus, WifiAdvancedSettings, WifiBand, WifiNetwork, WifiRadioSchedule,
    WifiUpdatePayload, WlanMacFilterMode, WlanMacFilterRulePayload, WlanMacFilterState,
};

pub(crate) mod zte_f670l;

/// Heap-allocated, `Send` future alias so [`RouterAdapter`] remains object-safe
/// (`Arc<dyn RouterAdapter>`) for Tauri managed state without requiring a
/// proc-macro dependency.
pub(crate) type BoxFuture<'a, T> = Pin<Box<dyn Future<Output = T> + Send + 'a>>;

/// Model-agnostic contract for local router adapters.
///
/// All model-specific HTTP endpoints, authentication challenges, CSRF/session
/// token rotation, and XML/JSON response parsing must remain isolated inside
/// adapter implementations (such as [`zte_f670l`]).
pub(crate) trait RouterAdapter: Send + Sync {
    fn login<'a>(
        &'a self,
        gateway: &'a str,
        username: &'a str,
        password: &'a str,
    ) -> BoxFuture<'a, Result<RouterInfo, RouterError>>;

    fn logout(&self) -> BoxFuture<'_, Result<(), RouterError>>;

    fn get_status(&self) -> BoxFuture<'_, Result<RouterStatus, RouterError>>;

    fn get_connected_devices(&self) -> BoxFuture<'_, Result<Vec<ConnectedDevice>, RouterError>>;

    fn get_wifi_networks(&self) -> BoxFuture<'_, Result<Vec<WifiNetwork>, RouterError>>;

    fn update_wifi_network<'a>(
        &'a self,
        payload: WifiUpdatePayload,
    ) -> BoxFuture<'a, Result<(), RouterError>>;

    fn reboot(&self) -> BoxFuture<'_, Result<(), RouterError>>;

    /// Lists MAC-based parental control / internet access rules configured on the router.
    fn get_parental_controls(
        &self,
    ) -> BoxFuture<'_, Result<Vec<ParentalControlRule>, RouterError>> {
        Box::pin(async {
            Err(RouterError::UnsupportedPrivilege(
                "Parental controls are not supported by this router adapter.".into(),
            ))
        })
    }

    /// Creates (`payload.id == None`) or updates (`payload.id == Some(...)`) a parental control rule.
    fn save_parental_control<'a>(
        &'a self,
        _payload: ParentalControlPayload,
    ) -> BoxFuture<'a, Result<(), RouterError>> {
        Box::pin(async {
            Err(RouterError::UnsupportedPrivilege(
                "Parental controls are not supported by this router adapter.".into(),
            ))
        })
    }

    /// Deletes a parental control rule by router instance identifier (`_InstID`).
    fn delete_parental_control<'a>(
        &'a self,
        _id: &'a str,
    ) -> BoxFuture<'a, Result<(), RouterError>> {
        Box::pin(async {
            Err(RouterError::UnsupportedPrivilege(
                "Parental controls are not supported by this router adapter.".into(),
            ))
        })
    }

    /// Reads per-SSID WLAN MAC filter policies and configured MAC filter rules.
    fn get_wlan_mac_filter_state(&self) -> BoxFuture<'_, Result<WlanMacFilterState, RouterError>> {
        Box::pin(async {
            Err(RouterError::UnsupportedPrivilege(
                "WLAN MAC filtering is not supported by this router adapter.".into(),
            ))
        })
    }

    /// Updates the WLAN MAC filter policy (`disabled` / `ban` / `allow`) for a single SSID.
    fn set_wlan_mac_filter_policy<'a>(
        &'a self,
        _ssid_id: &'a str,
        _mode: WlanMacFilterMode,
    ) -> BoxFuture<'a, Result<(), RouterError>> {
        Box::pin(async {
            Err(RouterError::UnsupportedPrivilege(
                "WLAN MAC filtering is not supported by this router adapter.".into(),
            ))
        })
    }

    /// Creates (`payload.id == None`) or updates (`payload.id == Some(...)`) a WLAN MAC filter rule.
    fn save_wlan_mac_filter_rule<'a>(
        &'a self,
        _payload: WlanMacFilterRulePayload,
    ) -> BoxFuture<'a, Result<(), RouterError>> {
        Box::pin(async {
            Err(RouterError::UnsupportedPrivilege(
                "WLAN MAC filtering is not supported by this router adapter.".into(),
            ))
        })
    }

    /// Deletes a WLAN MAC filter rule by router instance identifier (`_InstID`).
    fn delete_wlan_mac_filter_rule<'a>(
        &'a self,
        _id: &'a str,
    ) -> BoxFuture<'a, Result<(), RouterError>> {
        Box::pin(async {
            Err(RouterError::UnsupportedPrivilege(
                "WLAN MAC filtering is not supported by this router adapter.".into(),
            ))
        })
    }

    /// Reads Wi-Fi radio power states and advanced toggle settings (Band Steering, Isolation, WPS).
    fn get_wifi_advanced_settings(
        &self,
    ) -> BoxFuture<'_, Result<WifiAdvancedSettings, RouterError>> {
        Box::pin(async {
            Err(RouterError::UnsupportedPrivilege(
                "Advanced Wi-Fi controls are not supported by this router adapter.".into(),
            ))
        })
    }

    /// Enables or disables a physical Wi-Fi radio (`DEV.WIFI.RD1` / `DEV.WIFI.RD2`).
    fn set_wifi_radio_enabled<'a>(
        &'a self,
        _radio_id: &'a str,
        _enabled: bool,
    ) -> BoxFuture<'a, Result<(), RouterError>> {
        Box::pin(async {
            Err(RouterError::UnsupportedPrivilege(
                "Wi-Fi radio power controls are not supported by this router adapter.".into(),
            ))
        })
    }

    /// Updates the Wi-Fi radio sleep/timer schedule (`TimerEnable`, start/end times).
    fn set_wifi_radio_schedule<'a>(
        &'a self,
        _schedule: WifiRadioSchedule,
    ) -> BoxFuture<'a, Result<(), RouterError>> {
        Box::pin(async {
            Err(RouterError::UnsupportedPrivilege(
                "Wi-Fi radio scheduling is not supported by this router adapter.".into(),
            ))
        })
    }

    /// Enables or disables Wi-Fi Band Steering / primary SSID sync.
    fn set_band_steering_enabled(&self, _enabled: bool) -> BoxFuture<'_, Result<(), RouterError>> {
        Box::pin(async {
            Err(RouterError::UnsupportedPrivilege(
                "Band steering is not supported by this router adapter.".into(),
            ))
        })
    }

    /// Updates Band Steering enablement, load balancing, and 2.4G/5G RSSI steering thresholds.
    fn update_band_steering_config<'a>(
        &'a self,
        _config: BandSteeringConfig,
    ) -> BoxFuture<'a, Result<(), RouterError>> {
        Box::pin(async {
            Err(RouterError::UnsupportedPrivilege(
                "Band steering configuration is not supported by this router adapter.".into(),
            ))
        })
    }

    /// Enables or disables client isolation across all SSIDs.
    fn set_isolate_all_ssid(&self, _enabled: bool) -> BoxFuture<'_, Result<(), RouterError>> {
        Box::pin(async {
            Err(RouterError::UnsupportedPrivilege(
                "SSID isolation is not supported by this router adapter.".into(),
            ))
        })
    }

    /// Enables or disables WPS across Wi-Fi radios.
    fn set_wps_enabled(&self, _enabled: bool) -> BoxFuture<'_, Result<(), RouterError>> {
        Box::pin(async {
            Err(RouterError::UnsupportedPrivilege(
                "WPS controls are not supported by this router adapter.".into(),
            ))
        })
    }

    /// Triggers an automatic Wi-Fi channel refresh scan on the router.
    fn trigger_channel_refresh(&self) -> BoxFuture<'_, Result<(), RouterError>> {
        Box::pin(async {
            Err(RouterError::UnsupportedPrivilege(
                "Automatic channel refresh is not supported by this router adapter.".into(),
            ))
        })
    }

    /// Scans neighboring Wi-Fi access points on the requested frequency band.
    fn scan_surrounding_wifi(
        &self,
        _band: WifiBand,
    ) -> BoxFuture<'_, Result<Vec<NearbyWifiNetwork>, RouterError>> {
        Box::pin(async {
            Err(RouterError::UnsupportedPrivilege(
                "Surrounding Wi-Fi scanning is not supported by this router adapter.".into(),
            ))
        })
    }

    /// Reads WAN uplink status and physical LAN Ethernet port link/counter telemetry.
    fn get_network_telemetry(&self) -> BoxFuture<'_, Result<NetworkTelemetry, RouterError>> {
        Box::pin(async {
            Err(RouterError::UnsupportedPrivilege(
                "WAN and Ethernet telemetry are not supported by this router adapter.".into(),
            ))
        })
    }

    /// Updates the active router admin account password.
    fn change_admin_password<'a>(
        &'a self,
        _payload: AdminPasswordPayload,
    ) -> BoxFuture<'a, Result<(), RouterError>> {
        Box::pin(async {
            Err(RouterError::UnsupportedPrivilege(
                "Changing the router admin password is not supported by this router adapter."
                    .into(),
            ))
        })
    }

    /// Lists NAT port forwarding rules configured on the router.
    fn get_port_forwarding_rules(
        &self,
    ) -> BoxFuture<'_, Result<Vec<PortForwardingRule>, RouterError>> {
        Box::pin(async {
            Err(RouterError::UnsupportedPrivilege(
                "Port forwarding is not supported by this router adapter.".into(),
            ))
        })
    }

    /// Creates (`payload.id == None`) or updates (`payload.id == Some(...)`) a NAT port forwarding rule.
    fn save_port_forwarding_rule<'a>(
        &'a self,
        _payload: PortForwardingPayload,
    ) -> BoxFuture<'a, Result<(), RouterError>> {
        Box::pin(async {
            Err(RouterError::UnsupportedPrivilege(
                "Port forwarding is not supported by this router adapter.".into(),
            ))
        })
    }

    /// Deletes a NAT port forwarding rule by router instance identifier (`_InstID`).
    fn delete_port_forwarding_rule<'a>(
        &'a self,
        _id: &'a str,
    ) -> BoxFuture<'a, Result<(), RouterError>> {
        Box::pin(async {
            Err(RouterError::UnsupportedPrivilege(
                "Port forwarding is not supported by this router adapter.".into(),
            ))
        })
    }
}
