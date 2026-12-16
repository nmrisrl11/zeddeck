pub mod auth;
pub mod xml;

use std::collections::HashSet;
use std::fmt;

use tokio::sync::Mutex;
use url::Url;

use crate::adapters::{BoxFuture, RouterAdapter};
use crate::error::RouterError;
use crate::models::{ConnectedDevice, RouterInfo, RouterStatus, WifiNetwork, WifiUpdatePayload};
use crate::security;

const VIEW_STATUS_MGR: &str = "statusMgr";
const DATA_STATUS_MGR: &str = "devmgr_statusmgr_lua.lua";

const VIEW_LOCAL_NET_STATUS: &str = "localNetStatus";
const DATA_LAN_DEVICES: &str = "accessdev_landevs_lua.lua";
const DATA_WLAN_CLIENTS: &str = "wlan_client_stat_lua.lua";

const VIEW_WLAN_BASIC: &str = "wlanBasic";
const DATA_WLAN_SSID_CONF: &str = "wlan_wlansssidconf_lua.lua";

const VIEW_DEVICE_REBOOT: &str = "devMgr";
const DATA_DEVICE_REBOOT: &str = "devmgr_restartmgr_lua.lua";

/// In-memory session state for an active ZTE F670L connection.
///
/// Security invariant: `password` and `session_token` are kept strictly in memory
/// (for transparent auto-relogin on idle timeout) and redacted in `Debug`.
#[derive(Default)]
struct SessionInner {
    username: Option<String>,
    password: Option<String>,
    session_token: Option<String>,
    authenticated: bool,
}

impl fmt::Debug for SessionInner {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("SessionInner")
            .field("username", &self.username)
            .field("password", &self.password.as_ref().map(|_| "[REDACTED]"))
            .field(
                "session_token",
                &self.session_token.as_ref().map(|_| "[REDACTED]"),
            )
            .field("authenticated", &self.authenticated)
            .finish()
    }
}

/// Local LAN adapter for PLDT **ZTE F670L** routers.
pub struct ZteF670lAdapter {
    client: reqwest::Client,
    gateway_url: Url,
    session: Mutex<SessionInner>,
}

impl fmt::Debug for ZteF670lAdapter {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("ZteF670lAdapter")
            .field("gateway_url", &security::normalize_gateway_str(&self.gateway_url))
            .field("session", &"[Mutex<SessionInner>]")
            .finish()
    }
}

impl ZteF670lAdapter {
    /// Creates a new LAN-scoped adapter for the given gateway URL.
    ///
    /// Enforces RFC1918 LAN IPv4 validation before constructing the TLS-relaxed `reqwest::Client`.
    pub fn new(gateway: &str) -> Result<Self, RouterError> {
        let gateway_url = security::validate_gateway_url(gateway)?;
        let client = security::build_lan_http_client(&gateway_url)?;

        Ok(Self {
            client,
            gateway_url,
            session: Mutex::new(SessionInner::default()),
        })
    }

    /// Returns the normalized gateway URL string (e.g. `https://192.168.1.1`).
    pub fn gateway_str(&self) -> String {
        security::normalize_gateway_str(&self.gateway_url)
    }

    /// Performs the 3-step ZTE F670L login handshake and stores session state in memory.
    async fn authenticate_with(&self, username: &str, password: &str) -> Result<(), RouterError> {
        let boot = auth::bootstrap_login_entry(&self.client, &self.gateway_url).await?;
        auth::classify_login_response(&boot)?;
        let boot_token = boot.sess_token.unwrap_or_default();

        let login_token = auth::fetch_login_token(&self.client, &self.gateway_url).await?;
        let login_resp = auth::submit_login(
            &self.client,
            &self.gateway_url,
            username,
            password,
            &login_token,
            &boot_token,
        )
        .await?;

        let latest_token = login_resp
            .sess_token
            .filter(|t| !t.trim().is_empty())
            .or_else(|| (!boot_token.trim().is_empty()).then_some(boot_token));

        let mut guard = self.session.lock().await;
        guard.username = Some(username.to_string());
        guard.password = Some(password.to_string());
        guard.session_token = latest_token;
        guard.authenticated = true;

        Ok(())
    }

    /// Re-authenticates once using the active in-memory session credentials.
    async fn reauthenticate(&self) -> Result<(), RouterError> {
        let creds = {
            let guard = self.session.lock().await;
            match (&guard.username, &guard.password) {
                (Some(u), Some(p)) => Some((u.clone(), p.clone())),
                _ => None,
            }
        };

        let Some((username, password)) = creds else {
            return Err(RouterError::SessionExpired);
        };

        self.authenticate_with(&username, &password).await
    }

    async fn update_session_token(&self, token: Option<String>) {
        if let Some(tok) = token
            && !tok.trim().is_empty()
        {
            let mut guard = self.session.lock().await;
            guard.session_token = Some(tok);
        }
    }

    async fn current_session_token(&self) -> Option<String> {
        self.session.lock().await.session_token.clone()
    }

    async fn clear_session(&self) -> Option<String> {
        let mut guard = self.session.lock().await;
        guard.username = None;
        guard.password = None;
        guard.authenticated = false;
        guard.session_token.take()
    }

    /// Primes a ZTE `menuView` page and extracts any refreshed `_sessionTOKEN`.
    async fn prime_menu_view(&self, menu_view_tag: &str) -> Result<Option<String>, RouterError> {
        let ts = auth::unix_timestamp_ms().to_string();
        let url = auth::build_query_url(
            &self.gateway_url,
            &[
                ("_type", "menuView"),
                ("_tag", menu_view_tag),
                ("_", &ts),
            ],
        )?;

        let resp = self.client.get(url).send().await?;
        let status = resp.status();
        if status.as_u16() == 401 || status.as_u16() == 403 || status.as_u16() == 404 {
            return Err(RouterError::UnsupportedPrivilege(format!(
                "Router denied access to view '{menu_view_tag}' (HTTP {}).",
                status.as_u16()
            )));
        }
        if !status.is_success() {
            return Err(RouterError::HttpError(format!(
                "Router returned HTTP {} while priming view '{menu_view_tag}'.",
                status.as_u16()
            )));
        }

        let html = resp.text().await?;
        let token = auth::extract_session_token(&html);
        self.update_session_token(token.clone()).await;
        Ok(token)
    }

    /// Single attempt: primes `menuView` then fetches `menuData`.
    async fn fetch_menu_data_once(
        &self,
        menu_view_tag: &str,
        menu_data_tag: &str,
    ) -> Result<String, RouterError> {
        self.prime_menu_view(menu_view_tag).await?;

        let ts = auth::unix_timestamp_ms().to_string();
        let url = auth::build_query_url(
            &self.gateway_url,
            &[
                ("_type", "menuData"),
                ("_tag", menu_data_tag),
                ("_", &ts),
            ],
        )?;

        let resp = self.client.get(url).send().await?;
        let status = resp.status();
        if status.is_redirection() {
            return Err(RouterError::SessionExpired);
        }
        if !status.is_success() {
            return Err(RouterError::HttpError(format!(
                "Router returned HTTP {} for endpoint '{menu_data_tag}'.",
                status.as_u16()
            )));
        }

        let body = resp.text().await?;
        self.update_session_token(auth::extract_session_token(&body))
            .await;
        Ok(body)
    }

    /// DRY helper that primes `menuView`, extracts refreshed `_sessionTOKEN`, fetches `menuData`,
    /// and transparently re-authenticates ONCE on `<IF_ERRORSTR>SessionTimeout</IF_ERRORSTR>`.
    async fn get_primed_menu_data(
        &self,
        menu_view_tag: &str,
        menu_data_tag: &str,
    ) -> Result<String, RouterError> {
        let first_attempt = self.fetch_menu_data_once(menu_view_tag, menu_data_tag).await;
        let needs_reauth = match &first_attempt {
            Ok(body) => xml::is_session_timeout(body),
            Err(RouterError::SessionExpired) => true,
            Err(_) => false,
        };

        if !needs_reauth {
            return first_attempt;
        }

        self.reauthenticate().await?;
        let retry_body = self
            .fetch_menu_data_once(menu_view_tag, menu_data_tag)
            .await?;

        if xml::is_session_timeout(&retry_body) {
            return Err(RouterError::SessionExpired);
        }

        Ok(retry_body)
    }

    /// Submits a single Wi-Fi update POST using the latest `_sessionTOKEN`.
    async fn post_wifi_update_once(
        &self,
        payload: &WifiUpdatePayload,
        psk_id: &str,
        beacon_type: &str,
    ) -> Result<Option<String>, RouterError> {
        let session_token = self
            .current_session_token()
            .await
            .ok_or(RouterError::SessionExpired)?;

        let url = auth::build_query_url(
            &self.gateway_url,
            &[("_type", "menuData"), ("_tag", DATA_WLAN_SSID_CONF)],
        )?;

        let enable_str = if payload.enabled { "1" } else { "0" };
        let hidden_str = if payload.hidden { "1" } else { "0" };

        let form = [
            ("IF_ACTION", "Apply"),
            ("_InstID", payload.id.as_str()),
            ("_InstID_PSK", psk_id),
            ("_PSKCONIG", "1"),
            ("Enable", enable_str),
            ("ESSID", payload.ssid.as_str()),
            ("ESSIDHideEnable", hidden_str),
            ("BeaconType", beacon_type),
            ("WPAEncryptType", "AESEncryption"),
            ("11iEncryptType", "AESEncryption"),
            ("KeyPassphrase", payload.password.as_str()),
            ("_sessionTOKEN", session_token.as_str()),
        ];

        match self.client.post(url).form(&form).send().await {
            Ok(resp) => {
                if !resp.status().is_success() {
                    return Err(RouterError::HttpError(format!(
                        "Router rejected Wi-Fi update with HTTP status {}.",
                        resp.status().as_u16()
                    )));
                }
                match resp.text().await {
                    Ok(body) => {
                        self.update_session_token(auth::extract_session_token(&body))
                            .await;
                        Ok(Some(body))
                    }
                    Err(err) if is_mid_flight_reset(&err) => Ok(None),
                    Err(err) => Err(err.into()),
                }
            }
            Err(err) if is_mid_flight_reset(&err) => Ok(None),
            Err(err) => Err(err.into()),
        }
    }
}

/// Returns `true` when an HTTP error indicates the router dropped the connection
/// mid-flight (e.g. while restarting its Wi-Fi radio or rebooting after receiving the POST).
fn is_mid_flight_reset(err: &reqwest::Error) -> bool {
    !err.is_connect() && (err.is_body() || err.is_request() || err.is_timeout())
}

/// Maps a normalized `security_mode` back to the ZTE `BeaconType` form value.
fn beacon_type_from_security_mode(security_mode: &str) -> &'static str {
    let upper = security_mode.to_ascii_uppercase();
    if upper.contains("WPA/WPA2") || upper.contains("WPAAND11I") {
        "WPAand11i"
    } else if upper.contains("WPA3") {
        "WPA3"
    } else {
        "11i"
    }
}

/// Merges wired LAN and Wi-Fi client lists cleanly, deduplicating by uppercase MAC address.
///
/// Wi-Fi entries take precedence if the same MAC appears in both lists because they carry
/// richer metadata (band, SSID, RSSI, Tx/Rx link rates).
fn merge_connected_devices(
    lan_devices: Vec<ConnectedDevice>,
    wlan_clients: Vec<ConnectedDevice>,
) -> Vec<ConnectedDevice> {
    let mut seen_macs = HashSet::with_capacity(wlan_clients.len() + lan_devices.len());
    let mut merged = Vec::with_capacity(wlan_clients.len() + lan_devices.len());

    for device in wlan_clients {
        let key = device.mac_address.trim().to_ascii_uppercase();
        if key.is_empty() || seen_macs.insert(key) {
            merged.push(device);
        }
    }

    for device in lan_devices {
        let key = device.mac_address.trim().to_ascii_uppercase();
        if key.is_empty() || seen_macs.insert(key) {
            merged.push(device);
        }
    }

    merged
}

impl RouterAdapter for ZteF670lAdapter {
    fn login<'a>(
        &'a self,
        gateway: &'a str,
        username: &'a str,
        password: &'a str,
    ) -> BoxFuture<'a, Result<RouterInfo, RouterError>> {
        Box::pin(async move {
            let validated_gateway = security::validate_gateway_url(gateway)?;
            if security::normalize_gateway_str(&validated_gateway) != self.gateway_str() {
                return Err(RouterError::InvalidGateway(
                    "Gateway URL does not match the initialized router adapter.".into(),
                ));
            }

            let trimmed_user = username.trim();
            if trimmed_user.is_empty() {
                return Err(RouterError::ValidationError(
                    "Username cannot be empty.".into(),
                ));
            }

            self.authenticate_with(trimmed_user, password).await?;

            let gateway_str = self.gateway_str();
            match self
                .get_primed_menu_data(VIEW_STATUS_MGR, DATA_STATUS_MGR)
                .await
            {
                Ok(status_xml) => match xml::parse_router_status(&status_xml, &gateway_str) {
                    Ok((info, _uptime)) => Ok(info),
                    Err(_) => Ok(RouterInfo {
                        model: "ZTE F670L".into(),
                        gateway_url: gateway_str,
                        firmware_version: None,
                        hardware_version: None,
                        serial_number: None,
                    }),
                },
                Err(_) => Ok(RouterInfo {
                    model: "ZTE F670L".into(),
                    gateway_url: gateway_str,
                    firmware_version: None,
                    hardware_version: None,
                    serial_number: None,
                }),
            }
        })
    }

    fn logout(&self) -> BoxFuture<'_, Result<(), RouterError>> {
        Box::pin(async move {
            let token = self.clear_session().await;
            if let Some(tok) = token {
                auth::submit_logout(&self.client, &self.gateway_url, &tok).await?;
            }
            Ok(())
        })
    }

    fn get_status(&self) -> BoxFuture<'_, Result<RouterStatus, RouterError>> {
        Box::pin(async move {
            let status_xml = self
                .get_primed_menu_data(VIEW_STATUS_MGR, DATA_STATUS_MGR)
                .await?;
            let (uptime, cpu, mem) = xml::parse_router_metrics(&status_xml)?;
            let devices = self.get_connected_devices().await?;

            Ok(RouterStatus::from_devices(
                &devices,
                uptime,
                cpu,
                mem,
                auth::unix_timestamp_ms(),
            ))
        })
    }

    fn get_connected_devices(&self) -> BoxFuture<'_, Result<Vec<ConnectedDevice>, RouterError>> {
        Box::pin(async move {
            let lan_xml = self
                .get_primed_menu_data(VIEW_LOCAL_NET_STATUS, DATA_LAN_DEVICES)
                .await?;
            let wlan_xml = self
                .get_primed_menu_data(VIEW_LOCAL_NET_STATUS, DATA_WLAN_CLIENTS)
                .await?;

            let lan_devices = xml::parse_lan_devices(&lan_xml)?;
            let wlan_clients = xml::parse_wlan_clients(&wlan_xml)?;

            Ok(merge_connected_devices(lan_devices, wlan_clients))
        })
    }

    fn get_wifi_networks(&self) -> BoxFuture<'_, Result<Vec<WifiNetwork>, RouterError>> {
        Box::pin(async move {
            let wifi_xml = self
                .get_primed_menu_data(VIEW_WLAN_BASIC, DATA_WLAN_SSID_CONF)
                .await?;
            xml::parse_wifi_networks(&wifi_xml)
        })
    }

    fn update_wifi_network<'a>(
        &'a self,
        payload: WifiUpdatePayload,
    ) -> BoxFuture<'a, Result<(), RouterError>> {
        Box::pin(async move {
            let validated = security::validate_wifi_update(&payload)?;

            // Prime wlanBasic and read current config to get a fresh _sessionTOKEN & PSK instance ID.
            let current_xml = self
                .get_primed_menu_data(VIEW_WLAN_BASIC, DATA_WLAN_SSID_CONF)
                .await?;
            let networks = xml::parse_wifi_networks(&current_xml)?;

            let target = networks
                .into_iter()
                .find(|net| net.id == validated.id)
                .ok_or_else(|| {
                    RouterError::ValidationError(
                        "Selected Wi-Fi network was not found on the router.".into(),
                    )
                })?;

            let psk_id = target
                .psk_id
                .unwrap_or_else(|| format!("{}.PSK1", validated.id));
            let beacon_type = beacon_type_from_security_mode(&target.security_mode);

            let maybe_body = self
                .post_wifi_update_once(&validated, &psk_id, beacon_type)
                .await?;

            let Some(body) = maybe_body else {
                // Mid-flight connection reset while router applies Wi-Fi settings & restarts radio.
                return Ok(());
            };

            if xml::is_session_timeout(&body) {
                self.reauthenticate().await?;
                self.prime_menu_view(VIEW_WLAN_BASIC).await?;

                let retry_body = self
                    .post_wifi_update_once(&validated, &psk_id, beacon_type)
                    .await?;
                if let Some(xml_resp) = retry_body {
                    if xml::is_session_timeout(&xml_resp) {
                        return Err(RouterError::SessionExpired);
                    }
                    xml::check_xml_error(&xml_resp)?;
                }
                return Ok(());
            }

            xml::check_xml_error(&body)
        })
    }

    fn reboot(&self) -> BoxFuture<'_, Result<(), RouterError>> {
        Box::pin(async move {
            // Standard PLDT admin accounts typically do not expose the reboot view.
            match self.prime_menu_view(VIEW_DEVICE_REBOOT).await {
                Ok(_) => {}
                Err(RouterError::UnsupportedPrivilege(_)) => {
                    return Err(RouterError::UnsupportedPrivilege(
                        "Router reboot is not available for this account on ZTE F670L firmware."
                            .into(),
                    ));
                }
                Err(err) => return Err(err),
            }

            let session_token = self
                .current_session_token()
                .await
                .ok_or(RouterError::SessionExpired)?;

            let url = auth::build_query_url(
                &self.gateway_url,
                &[("_type", "menuData"), ("_tag", DATA_DEVICE_REBOOT)],
            )?;
            let form = [
                ("IF_ACTION", "Restart"),
                ("_sessionTOKEN", session_token.as_str()),
            ];

            match self.client.post(url).form(&form).send().await {
                Ok(resp) => {
                    let status = resp.status();
                    if status.as_u16() == 401 || status.as_u16() == 403 || status.as_u16() == 404 {
                        return Err(RouterError::UnsupportedPrivilege(
                            "Router reboot requires elevated privileges on this ZTE F670L firmware."
                                .into(),
                        ));
                    }
                    if !status.is_success() {
                        return Err(RouterError::HttpError(format!(
                            "Router rejected reboot request with HTTP status {}.",
                            status.as_u16()
                        )));
                    }

                    match resp.text().await {
                        Ok(body) => {
                            if xml::is_session_timeout(&body) {
                                return Err(RouterError::SessionExpired);
                            }
                            if let Err(err) = xml::check_xml_error(&body) {
                                return Err(RouterError::UnsupportedPrivilege(format!(
                                    "Router rejected reboot request ({err})."
                                )));
                            }
                            let _ = self.clear_session().await;
                            Ok(())
                        }
                        Err(err) if is_mid_flight_reset(&err) => {
                            let _ = self.clear_session().await;
                            Ok(())
                        }
                        Err(err) => Err(err.into()),
                    }
                }
                Err(err) if is_mid_flight_reset(&err) => {
                    let _ = self.clear_session().await;
                    Ok(())
                }
                Err(err) => Err(err.into()),
            }
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::DeviceInterface;

    #[test]
    fn session_inner_debug_redacts_password_and_token() {
        let session = SessionInner {
            username: Some("admin".into()),
            password: Some("SuperSecretAdminPass!".into()),
            session_token: Some("tok_super_secret_999".into()),
            authenticated: true,
        };
        let debug_str = format!("{session:?}");
        assert!(debug_str.contains("admin"));
        assert!(!debug_str.contains("SuperSecretAdminPass!"));
        assert!(!debug_str.contains("tok_super_secret_999"));
        assert!(debug_str.contains("[REDACTED]"));
    }

    #[test]
    fn adapter_rejects_public_gateway_and_redacts_debug() {
        assert!(matches!(
            ZteF670lAdapter::new("https://8.8.8.8"),
            Err(RouterError::InvalidGateway(_))
        ));

        let adapter = ZteF670lAdapter::new("https://192.168.1.1/").unwrap();
        assert_eq!(adapter.gateway_str(), "https://192.168.1.1");
        let debug_str = format!("{adapter:?}");
        assert!(debug_str.contains("https://192.168.1.1"));
    }

    #[test]
    fn merge_connected_devices_deduplicates_preferring_wifi() {
        let lan = vec![
            ConnectedDevice {
                id: "AA:BB:CC:DD:EE:01".into(),
                hostname: "Desktop-LAN".into(),
                ip_address: "192.168.1.10".into(),
                ipv6_address: None,
                mac_address: "AA:BB:CC:DD:EE:01".into(),
                interface: DeviceInterface::Lan,
                ssid_index: None,
                ssid_name: None,
                lan_port: Some("LAN2".into()),
                active: true,
                signal_strength: None,
                tx_rate_mbps: None,
                rx_rate_mbps: None,
            },
            ConnectedDevice {
                id: "aa:bb:cc:dd:ee:02".into(),
                hostname: "Phone-Dup".into(),
                ip_address: "192.168.1.20".into(),
                ipv6_address: None,
                mac_address: "aa:bb:cc:dd:ee:02".into(),
                interface: DeviceInterface::Lan,
                ssid_index: None,
                ssid_name: None,
                lan_port: None,
                active: true,
                signal_strength: None,
                tx_rate_mbps: None,
                rx_rate_mbps: None,
            },
        ];

        let wlan = vec![ConnectedDevice {
            id: "AA:BB:CC:DD:EE:02".into(),
            hostname: "Phone-5G".into(),
            ip_address: "192.168.1.20".into(),
            ipv6_address: None,
            mac_address: "AA:BB:CC:DD:EE:02".into(),
            interface: DeviceInterface::Wifi5g,
            ssid_index: Some(5),
            ssid_name: Some("HomeWiFi_5G".into()),
            lan_port: None,
            active: true,
            signal_strength: Some(-52),
            tx_rate_mbps: Some(866),
            rx_rate_mbps: Some(780),
        }];

        let merged = merge_connected_devices(lan, wlan);
        assert_eq!(merged.len(), 2);
        assert_eq!(merged[0].interface, DeviceInterface::Wifi5g);
        assert_eq!(merged[0].signal_strength, Some(-52));
        assert_eq!(merged[1].interface, DeviceInterface::Lan);
        assert_eq!(merged[1].lan_port.as_deref(), Some("LAN2"));
    }
}
