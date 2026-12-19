use std::future::Future;
use std::pin::Pin;

use crate::error::RouterError;
use crate::models::{
    AdminPasswordPayload, BandSteeringConfig, ConnectedDevice, DdnsConfig, DdnsUpdatePayload,
    DhcpState, DhcpStaticLeasePayload, DmzPayload, FirewallConfigPayload, NearbyWifiNetwork,
    NetworkTelemetry, ParentalControlPayload, ParentalControlRule, PonOpticalInfo,
    PortForwardingPayload, PortForwardingRule, RouterCapabilities, RouterDiagnosticRequest,
    RouterDiagnosticResult, RouterInfo, RouterLogState, RouterSecurityState, RouterStatus,
    UpnpConfigPayload, UrlFilterPolicyPayload, UrlFilterRulePayload, UrlFilterState,
    WifiAdvancedSettings, WifiBand, WifiNetwork, WifiRadioRfConfig, WifiRadioRfPayload,
    WifiRadioSchedule, WifiUpdatePayload, WlanMacFilterMode, WlanMacFilterRulePayload,
    WlanMacFilterState,
};

pub(crate) mod registry;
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
    fn adapter_id(&self) -> &'static str;

    fn adapter_label(&self) -> &'static str;

    fn capabilities(&self) -> RouterCapabilities;

    fn login<'a>(
        &'a self,
        gateway: &'a str,
        username: &'a str,
        password: &'a str,
        login_path: Option<&'a str>,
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
            Err(RouterError::UnsupportedFeature(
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
            Err(RouterError::UnsupportedFeature(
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
            Err(RouterError::UnsupportedFeature(
                "Parental controls are not supported by this router adapter.".into(),
            ))
        })
    }

    /// Reads per-SSID WLAN MAC filter policies and configured MAC filter rules.
    fn get_wlan_mac_filter_state(&self) -> BoxFuture<'_, Result<WlanMacFilterState, RouterError>> {
        Box::pin(async {
            Err(RouterError::UnsupportedFeature(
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
            Err(RouterError::UnsupportedFeature(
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
            Err(RouterError::UnsupportedFeature(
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
            Err(RouterError::UnsupportedFeature(
                "WLAN MAC filtering is not supported by this router adapter.".into(),
            ))
        })
    }

    /// Reads Wi-Fi radio power states and advanced toggle settings (Band Steering, Isolation, WPS).
    fn get_wifi_advanced_settings(
        &self,
    ) -> BoxFuture<'_, Result<WifiAdvancedSettings, RouterError>> {
        Box::pin(async {
            Err(RouterError::UnsupportedFeature(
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
            Err(RouterError::UnsupportedFeature(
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
            Err(RouterError::UnsupportedFeature(
                "Wi-Fi radio scheduling is not supported by this router adapter.".into(),
            ))
        })
    }

    /// Enables or disables Wi-Fi Band Steering / primary SSID sync.
    fn set_band_steering_enabled(&self, _enabled: bool) -> BoxFuture<'_, Result<(), RouterError>> {
        Box::pin(async {
            Err(RouterError::UnsupportedFeature(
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
            Err(RouterError::UnsupportedFeature(
                "Band steering configuration is not supported by this router adapter.".into(),
            ))
        })
    }

    /// Enables or disables client isolation across all SSIDs.
    fn set_isolate_all_ssid(&self, _enabled: bool) -> BoxFuture<'_, Result<(), RouterError>> {
        Box::pin(async {
            Err(RouterError::UnsupportedFeature(
                "SSID isolation is not supported by this router adapter.".into(),
            ))
        })
    }

    /// Enables or disables WPS across Wi-Fi radios.
    fn set_wps_enabled(&self, _enabled: bool) -> BoxFuture<'_, Result<(), RouterError>> {
        Box::pin(async {
            Err(RouterError::UnsupportedFeature(
                "WPS controls are not supported by this router adapter.".into(),
            ))
        })
    }

    /// Triggers an automatic Wi-Fi channel refresh scan on the router.
    fn trigger_channel_refresh(&self) -> BoxFuture<'_, Result<(), RouterError>> {
        Box::pin(async {
            Err(RouterError::UnsupportedFeature(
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
            Err(RouterError::UnsupportedFeature(
                "Surrounding Wi-Fi scanning is not supported by this router adapter.".into(),
            ))
        })
    }

    /// Reads WAN uplink status and physical LAN Ethernet port link/counter telemetry.
    fn get_network_telemetry(&self) -> BoxFuture<'_, Result<NetworkTelemetry, RouterError>> {
        Box::pin(async {
            Err(RouterError::UnsupportedFeature(
                "WAN and Ethernet telemetry are not supported by this router adapter.".into(),
            ))
        })
    }

    /// Reads Fiber / GPON optical transceiver telemetry (requires superadmin on ZTE F670L).
    fn get_pon_optical_info(&self) -> BoxFuture<'_, Result<PonOpticalInfo, RouterError>> {
        Box::pin(async {
            Err(RouterError::UnsupportedFeature(
                "Fiber / PON optical telemetry is not supported by this router adapter.".into(),
            ))
        })
    }

    /// Updates the active router admin account password.
    fn change_admin_password<'a>(
        &'a self,
        _payload: AdminPasswordPayload,
    ) -> BoxFuture<'a, Result<(), RouterError>> {
        Box::pin(async {
            Err(RouterError::UnsupportedFeature(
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
            Err(RouterError::UnsupportedFeature(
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
            Err(RouterError::UnsupportedFeature(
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
            Err(RouterError::UnsupportedFeature(
                "Port forwarding is not supported by this router adapter.".into(),
            ))
        })
    }

    /// Reads the LAN IPv4 DHCP server pool configuration and static IP reservations.
    fn get_dhcp_state(&self) -> BoxFuture<'_, Result<DhcpState, RouterError>> {
        Box::pin(async {
            Err(RouterError::UnsupportedFeature(
                "DHCP configuration is not supported by this router adapter.".into(),
            ))
        })
    }

    /// Creates (`payload.id == None`) or updates (`payload.id == Some(...)`) a static DHCP IP reservation.
    fn save_dhcp_static_lease<'a>(
        &'a self,
        _payload: DhcpStaticLeasePayload,
    ) -> BoxFuture<'a, Result<(), RouterError>> {
        Box::pin(async {
            Err(RouterError::UnsupportedFeature(
                "DHCP static leases are not supported by this router adapter.".into(),
            ))
        })
    }

    /// Deletes a static DHCP IP reservation by router instance identifier (`_InstID`).
    fn delete_dhcp_static_lease<'a>(
        &'a self,
        _id: &'a str,
    ) -> BoxFuture<'a, Result<(), RouterError>> {
        Box::pin(async {
            Err(RouterError::UnsupportedFeature(
                "DHCP static leases are not supported by this router adapter.".into(),
            ))
        })
    }

    /// Reads per-band Wi-Fi RF channel, channel width, and transmit power settings.
    fn get_wifi_rf_configs(&self) -> BoxFuture<'_, Result<Vec<WifiRadioRfConfig>, RouterError>> {
        Box::pin(async {
            Err(RouterError::UnsupportedFeature(
                "Manual Wi-Fi RF controls are not supported by this router adapter.".into(),
            ))
        })
    }

    /// Updates a Wi-Fi radio's channel, bandwidth, and transmit power settings.
    fn update_wifi_rf_config<'a>(
        &'a self,
        _payload: WifiRadioRfPayload,
    ) -> BoxFuture<'a, Result<(), RouterError>> {
        Box::pin(async {
            Err(RouterError::UnsupportedFeature(
                "Manual Wi-Fi RF controls are not supported by this router adapter.".into(),
            ))
        })
    }

    /// Reads aggregated DMZ, Firewall/Anti-DoS, and UPnP IGD configuration.
    fn get_router_security_state(&self) -> BoxFuture<'_, Result<RouterSecurityState, RouterError>> {
        Box::pin(async {
            Err(RouterError::UnsupportedFeature(
                "Router security and UPnP controls are not supported by this router adapter."
                    .into(),
            ))
        })
    }

    /// Updates the router's IPv4 DMZ host setting.
    fn update_dmz_config<'a>(
        &'a self,
        _payload: DmzPayload,
    ) -> BoxFuture<'a, Result<(), RouterError>> {
        Box::pin(async {
            Err(RouterError::UnsupportedFeature(
                "DMZ configuration is not supported by this router adapter.".into(),
            ))
        })
    }

    /// Updates the router's Firewall level and Anti-DoS protection settings.
    fn update_firewall_config<'a>(
        &'a self,
        _payload: FirewallConfigPayload,
    ) -> BoxFuture<'a, Result<(), RouterError>> {
        Box::pin(async {
            Err(RouterError::UnsupportedFeature(
                "Firewall configuration is not supported by this router adapter.".into(),
            ))
        })
    }

    /// Updates the router's UPnP IGD service configuration.
    fn update_upnp_config<'a>(
        &'a self,
        _payload: UpnpConfigPayload,
    ) -> BoxFuture<'a, Result<(), RouterError>> {
        Box::pin(async {
            Err(RouterError::UnsupportedFeature(
                "UPnP configuration is not supported by this router adapter.".into(),
            ))
        })
    }

    /// Reads the router's global URL filtering policy and configured URL filter rules.
    fn get_url_filter_state(&self) -> BoxFuture<'_, Result<UrlFilterState, RouterError>> {
        Box::pin(async {
            Err(RouterError::UnsupportedFeature(
                "URL filtering is not supported by this router adapter.".into(),
            ))
        })
    }

    /// Updates the global URL filter enable toggle and blacklist/whitelist mode.
    fn set_url_filter_policy<'a>(
        &'a self,
        _payload: UrlFilterPolicyPayload,
    ) -> BoxFuture<'a, Result<(), RouterError>> {
        Box::pin(async {
            Err(RouterError::UnsupportedFeature(
                "URL filtering is not supported by this router adapter.".into(),
            ))
        })
    }

    /// Creates (`payload.id == None`) or updates (`payload.id == Some(...)`) a URL filter rule.
    fn save_url_filter_rule<'a>(
        &'a self,
        _payload: UrlFilterRulePayload,
    ) -> BoxFuture<'a, Result<(), RouterError>> {
        Box::pin(async {
            Err(RouterError::UnsupportedFeature(
                "URL filtering is not supported by this router adapter.".into(),
            ))
        })
    }

    /// Deletes a URL filter rule by router instance identifier (`_InstID`).
    fn delete_url_filter_rule<'a>(
        &'a self,
        _id: &'a str,
    ) -> BoxFuture<'a, Result<(), RouterError>> {
        Box::pin(async {
            Err(RouterError::UnsupportedFeature(
                "URL filtering is not supported by this router adapter.".into(),
            ))
        })
    }

    /// Runs a ping or traceroute diagnostic directly on the router.
    fn run_router_diagnostic<'a>(
        &'a self,
        _request: RouterDiagnosticRequest,
    ) -> BoxFuture<'a, Result<RouterDiagnosticResult, RouterError>> {
        Box::pin(async {
            Err(RouterError::UnsupportedFeature(
                "Router-side network diagnostics are not supported by this router adapter.".into(),
            ))
        })
    }

    /// Reads a bounded, sanitized snapshot of the router's internal syslog.
    fn get_router_logs(&self) -> BoxFuture<'_, Result<RouterLogState, RouterError>> {
        Box::pin(async {
            Err(RouterError::UnsupportedFeature(
                "Router system logs are not supported by this router adapter.".into(),
            ))
        })
    }

    /// Reads the router's Dynamic DNS configuration without returning any password.
    fn get_ddns_config(&self) -> BoxFuture<'_, Result<DdnsConfig, RouterError>> {
        Box::pin(async {
            Err(RouterError::UnsupportedFeature(
                "Dynamic DNS configuration is not supported by this router adapter.".into(),
            ))
        })
    }

    /// Updates the router's Dynamic DNS client configuration.
    fn update_ddns_config<'a>(
        &'a self,
        _payload: DdnsUpdatePayload,
    ) -> BoxFuture<'a, Result<(), RouterError>> {
        Box::pin(async {
            Err(RouterError::UnsupportedFeature(
                "Dynamic DNS configuration is not supported by this router adapter.".into(),
            ))
        })
    }
}
