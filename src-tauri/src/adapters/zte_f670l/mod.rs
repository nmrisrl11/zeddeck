mod auth;
mod controls;
mod controls_lan;
mod controls_security;
mod controls_system;
mod crypto;
mod xml;

use std::collections::HashSet;
use std::fmt;
use std::time::Duration;

use reqwest::header::{CONTENT_TYPE, REFERER};
use tokio::sync::Mutex;
use url::Url;

use crate::adapters::registry::{ZTE_LUA_V9_ADAPTER_ID, ZTE_LUA_V9_ADAPTER_LABEL};
use crate::adapters::{BoxFuture, RouterAdapter};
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
use crate::security;

const VIEW_STATUS_MGR: &str = "statusMgr";
const DATA_STATUS_MGR: &str = "devmgr_statusmgr_lua.lua";

const VIEW_LOCAL_NET_STATUS: &str = "localNetStatus";
const DATA_LAN_DEVICES: &str = "accessdev_landevs_lua.lua";
const DATA_WLAN_CLIENTS: &str = "wlan_client_stat_lua.lua";

const VIEW_WLAN_BASIC: &str = "wlanBasic";
const DATA_WLAN_SSID_CONF: &str = "wlan_wlansssidconf_lua.lua";

const VIEW_PARENT_CTRL: &str = "parentCtrl";
const DATA_PARENT_CTRL: &str = "firewall_parentctrl_lua.lua";

const VIEW_DEVICE_REBOOT: &str = "devMgr";
const DATA_DEVICE_REBOOT: &str = "devmgr_restartmgr_lua.lua";

const VIEW_MENU3_PARAMS: &[(&str, &str)] = &[("Menu3Location", "0")];

const FORM_URLENCODED_UTF8: &str = "application/x-www-form-urlencoded; charset=UTF-8";

/// Shared DRY helper classifying HTTP status codes from ZTE `menuView` / `menuData` endpoints:
/// - `3xx` -> `SessionExpired`
/// - `401` / `403` -> `UnsupportedPrivilege` (account role lacks permission)
/// - `404` -> `UnsupportedFeature` (ISP firmware omits this view/endpoint `_tag`)
/// - other non-2xx -> `HttpError`
fn classify_endpoint_http_status(
    status_code: u16,
    kind: &str,
    tag: &str,
) -> Result<(), RouterError> {
    if (200..=299).contains(&status_code) {
        return Ok(());
    }
    if (300..=399).contains(&status_code) {
        return Err(RouterError::SessionExpired);
    }
    if status_code == 401 || status_code == 403 {
        return Err(RouterError::UnsupportedPrivilege(format!(
            "Router denied access to {kind} '{tag}' (HTTP {status_code})."
        )));
    }
    if status_code == 404 {
        return Err(RouterError::UnsupportedFeature(format!(
            "Router firmware does not expose {kind} '{tag}' (HTTP 404)."
        )));
    }
    Err(RouterError::HttpError(format!(
        "Router returned HTTP {status_code} for {kind} '{tag}'."
    )))
}

/// Shared DRY helper verifying that a `menuView` HTML response rendered an expected UI marker
/// (returning `SessionExpired` on timeout, `UnsupportedFeature` on missing `_tag`, or
/// `UnsupportedPrivilege(err_msg)` on standard-account denial).
fn check_view_markers_or_err(
    html: &str,
    markers: &[&str],
    err_msg: &str,
) -> Result<(), RouterError> {
    if xml::is_session_timeout(html) {
        return Err(RouterError::SessionExpired);
    }
    if xml::is_unsupported_tag_body(html) {
        return Err(RouterError::UnsupportedFeature(
            "This feature is not exposed on this router model or ISP firmware.".into(),
        ));
    }
    if markers.iter().any(|marker| html.contains(marker)) {
        Ok(())
    } else {
        Err(RouterError::UnsupportedPrivilege(err_msg.into()))
    }
}

/// Shared DRY helper verifying that a `menuData` XML response contains at least one expected
/// `<OBJ_*` container (returning `SessionExpired` on timeout, `UnsupportedFeature` on missing
/// `_tag`, or `UnsupportedPrivilege(err_msg)` on denial).
fn check_xml_objects_or_err(
    body: &str,
    expected_objects: &[&str],
    err_msg: &str,
) -> Result<(), RouterError> {
    if xml::is_session_timeout(body) {
        return Err(RouterError::SessionExpired);
    }
    if xml::is_unsupported_tag_body(body) {
        return Err(RouterError::UnsupportedFeature(
            "This feature is not exposed on this router model or ISP firmware.".into(),
        ));
    }
    if expected_objects.iter().any(|obj| body.contains(obj)) {
        Ok(())
    } else {
        Err(RouterError::UnsupportedPrivilege(err_msg.into()))
    }
}

/// In-memory session state for an active ZTE Lua/XML (`V9+`) connection.
///
/// Security invariant: `password` and `session_token` are kept strictly in memory
/// (for transparent auto-relogin on idle timeout) and redacted in `Debug`.
#[derive(Default)]
struct SessionInner {
    username: Option<String>,
    password: Option<String>,
    effective_portal_path: Option<String>,
    session_token: Option<String>,
    comm_conf: crypto::CommConfFlags,
    rsa_pubkey_pem: Option<String>,
    authenticated: bool,
}

impl fmt::Debug for SessionInner {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("SessionInner")
            .field("username", &self.username)
            .field("password", &self.password.as_ref().map(|_| "[REDACTED]"))
            .field("effective_portal_path", &self.effective_portal_path)
            .field(
                "session_token",
                &self.session_token.as_ref().map(|_| "[REDACTED]"),
            )
            .field("comm_conf", &self.comm_conf)
            .field("has_custom_rsa_pubkey", &self.rsa_pubkey_pem.is_some())
            .field("authenticated", &self.authenticated)
            .finish()
    }
}

/// Local LAN adapter for ZTE Lua/XML (`V9+`) ISP fiber routers (e.g. F670L, F670, F680, F6600P, F6605P).
pub(crate) struct ZteF670lAdapter {
    client: reqwest::Client,
    gateway_url: Url,
    session: Mutex<SessionInner>,
}

impl fmt::Debug for ZteF670lAdapter {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("ZteF670lAdapter")
            .field("adapter_id", &self.adapter_id())
            .field("adapter_label", &self.adapter_label())
            .field(
                "gateway_url",
                &security::normalize_gateway_str(&self.gateway_url),
            )
            .field("session", &"[Mutex<SessionInner>]")
            .finish()
    }
}

impl ZteF670lAdapter {
    /// Creates a new LAN-scoped adapter for the given gateway URL.
    ///
    /// Enforces RFC1918 LAN IPv4 validation before constructing the TLS-relaxed `reqwest::Client`.
    pub(crate) fn new(gateway: &str) -> Result<Self, RouterError> {
        let gateway_url = security::validate_gateway_url(gateway)?;
        let client = security::build_lan_http_client(&gateway_url)?;

        Ok(Self {
            client,
            gateway_url,
            session: Mutex::new(SessionInner::default()),
        })
    }

    /// Returns the normalized gateway URL string (e.g. `https://192.168.1.1`).
    fn gateway_str(&self) -> String {
        security::normalize_gateway_str(&self.gateway_url)
    }

    /// Performs the ZTE Lua/XML (`V9+`) login handshake using a resolved 3-layer [`auth::LoginPortalPlan`]
    /// and stores session state (including the effective portal path for `reauthenticate`) in memory.
    async fn authenticate_with_plan(
        &self,
        username: &str,
        password: &str,
        plan: &auth::LoginPortalPlan,
    ) -> Result<(), RouterError> {
        let effective_portal_path =
            auth::prime_login_portal(&self.client, &self.gateway_url, plan).await?;
        let referer =
            auth::referer_url_for_path(&self.gateway_url, effective_portal_path.as_deref());

        let boot = auth::bootstrap_login_entry(&self.client, &self.gateway_url, referer.as_deref())
            .await?;
        auth::classify_login_response(&boot)?;
        let boot_token = boot.sess_token.unwrap_or_default();

        let login_token =
            auth::fetch_login_token(&self.client, &self.gateway_url, referer.as_deref()).await?;
        let login_resp = auth::submit_login(
            &self.client,
            &self.gateway_url,
            username,
            password,
            &login_token,
            &boot_token,
            referer.as_deref(),
        )
        .await?;

        let latest_token = login_resp
            .sess_token
            .filter(|t| !t.trim().is_empty())
            .or_else(|| (!boot_token.trim().is_empty()).then_some(boot_token));

        let mut guard = self.session.lock().await;
        guard.username = Some(username.to_string());
        guard.password = Some(password.to_string());
        guard.effective_portal_path = effective_portal_path.clone();
        guard.session_token = latest_token;
        guard.authenticated = true;
        drop(guard);

        // Best-effort shell fetch to capture firmware-specific commConf flags, RSA public key,
        // and refreshed `_sessionTmpToken` using the resolved effective login portal path.
        self.refresh_shell_crypto_config(effective_portal_path.as_deref())
            .await;

        Ok(())
    }

    /// Performs the ZTE Lua/XML (`V9+`) login handshake with 3-layer portal resolution.
    async fn authenticate_with(
        &self,
        username: &str,
        password: &str,
        login_path: Option<&str>,
    ) -> Result<(), RouterError> {
        let plan = auth::resolve_login_portal_plan(username, login_path)?;
        self.authenticate_with_plan(username, password, &plan).await
    }

    /// Best-effort fetch of the resolved portal shell after login to detect firmware-specific
    /// `commConf` flags (encrypted vs. plaintext ISP builds), RSA public key, and `_sessionTmpToken`.
    async fn refresh_shell_crypto_config(&self, effective_portal_path: Option<&str>) {
        let shell_url = auth::portal_shell_url_for_path(&self.gateway_url, effective_portal_path);
        let mut req = self.client.get(shell_url);
        if let Some(referer) = auth::referer_url_for_path(&self.gateway_url, effective_portal_path)
        {
            req = req.header(REFERER, referer);
        }

        let Ok(resp) = req.send().await else {
            return;
        };
        if !resp.status().is_success() {
            return;
        }
        let Ok(html) = resp.text().await else {
            return;
        };

        let detected_crypto = crypto::detect_shell_crypto_config(&html);
        let token = auth::extract_session_token(&html);

        let mut guard = self.session.lock().await;
        if let Some(detected) = detected_crypto {
            guard.comm_conf = detected.comm_conf;
            if let Some(pem) = detected.rsa_pubkey_pem {
                guard.rsa_pubkey_pem = Some(pem);
            }
        }
        if let Some(tok) = token.filter(|t| !t.trim().is_empty()) {
            guard.session_token = Some(tok);
        }
    }

    async fn crypto_context(&self) -> (crypto::CommConfFlags, Option<String>) {
        let guard = self.session.lock().await;
        (guard.comm_conf, guard.rsa_pubkey_pem.clone())
    }

    /// Re-authenticates once using the active in-memory session credentials and resolved portal path.
    async fn reauthenticate(&self) -> Result<(), RouterError> {
        let creds = {
            let guard = self.session.lock().await;
            match (&guard.username, &guard.password) {
                (Some(u), Some(p)) => {
                    Some((u.clone(), p.clone(), guard.effective_portal_path.clone()))
                }
                _ => None,
            }
        };

        let Some((username, password, effective_portal_path)) = creds else {
            return Err(RouterError::SessionExpired);
        };

        // Reuse the already-resolved effective portal path directly so 404 fallbacks stay on `/`
        // and custom/mapped portals re-prime their exact working path cleanly.
        let plan = match effective_portal_path {
            Some(path) => auth::LoginPortalPlan::Explicit(path),
            None => auth::LoginPortalPlan::Root,
        };
        self.authenticate_with_plan(&username, &password, &plan)
            .await
    }

    async fn session_referer(&self) -> Option<String> {
        let guard = self.session.lock().await;
        auth::referer_url_for_path(&self.gateway_url, guard.effective_portal_path.as_deref())
    }

    async fn update_session_token(&self, token: Option<String>) {
        if let Some(tok) = token.filter(|t| !t.trim().is_empty()) {
            let mut guard = self.session.lock().await;
            guard.session_token = Some(tok);
        }
    }

    async fn current_session_token(&self) -> Option<String> {
        self.session.lock().await.session_token.clone()
    }

    async fn current_session_username(&self) -> Option<String> {
        self.session.lock().await.username.clone()
    }

    async fn update_session_password(&self, new_password: String) {
        let mut guard = self.session.lock().await;
        guard.password = Some(new_password);
    }

    async fn clear_session(&self) -> Option<String> {
        let mut guard = self.session.lock().await;
        guard.username = None;
        guard.password = None;
        guard.effective_portal_path = None;
        guard.authenticated = false;
        guard.session_token.take()
    }

    /// Primes a ZTE `menuView` page with optional extra query parameters, extracts any
    /// refreshed `_sessionTOKEN`, and returns the raw HTML body.
    async fn prime_menu_view_with_params(
        &self,
        menu_view_tag: &str,
        extra_params: &[(&str, &str)],
    ) -> Result<String, RouterError> {
        let ts = auth::unix_timestamp_ms().to_string();
        let mut query: Vec<(&str, &str)> = Vec::with_capacity(3 + extra_params.len());
        query.push(("_type", "menuView"));
        query.push(("_tag", menu_view_tag));
        query.extend_from_slice(extra_params);
        query.push(("_", &ts));

        let url = auth::build_query_url(&self.gateway_url, &query)?;
        let mut req = self.client.get(url);
        if let Some(referer) = self.session_referer().await {
            req = req.header(REFERER, referer);
        }

        let resp = req.send().await?;
        classify_endpoint_http_status(resp.status().as_u16(), "view", menu_view_tag)?;

        let html = resp.text().await?;
        if xml::is_unsupported_tag_body(&html) {
            return Err(RouterError::UnsupportedFeature(format!(
                "Router firmware does not expose view '{menu_view_tag}'."
            )));
        }
        let token = auth::extract_session_token(&html);
        self.update_session_token(token).await;
        Ok(html)
    }

    /// Primes a ZTE `menuView` page and refreshes the in-memory `_sessionTOKEN`.
    async fn prime_menu_view(&self, menu_view_tag: &str) -> Result<(), RouterError> {
        let _html = self.prime_menu_view_with_params(menu_view_tag, &[]).await?;
        Ok(())
    }

    /// Fetches a `menuData` endpoint directly (caller is responsible for priming `menuView`).
    async fn get_menu_data_once(
        &self,
        menu_data_tag: &str,
        extra_params: &[(&str, &str)],
        include_session_token: bool,
        custom_timeout: Option<Duration>,
    ) -> Result<String, RouterError> {
        let ts = auth::unix_timestamp_ms().to_string();
        let session_token = if include_session_token {
            Some(
                self.current_session_token()
                    .await
                    .ok_or(RouterError::SessionExpired)?,
            )
        } else {
            None
        };

        let mut query: Vec<(&str, &str)> = Vec::with_capacity(3 + extra_params.len() + 1);
        query.push(("_type", "menuData"));
        query.push(("_tag", menu_data_tag));
        query.extend_from_slice(extra_params);
        if let Some(ref tok) = session_token {
            query.push(("_sessionTOKEN", tok.as_str()));
        }
        query.push(("_", &ts));

        let url = auth::build_query_url(&self.gateway_url, &query)?;

        let mut req = self.client.get(url);
        if let Some(referer) = self.session_referer().await {
            req = req.header(REFERER, referer);
        }
        if let Some(timeout) = custom_timeout {
            req = req.timeout(timeout);
        }

        let resp = req.send().await?;
        classify_endpoint_http_status(resp.status().as_u16(), "endpoint", menu_data_tag)?;

        let body = resp.text().await?;
        if xml::is_unsupported_tag_body(&body) {
            return Err(RouterError::UnsupportedFeature(format!(
                "Router firmware does not expose endpoint '{menu_data_tag}'."
            )));
        }
        self.update_session_token(auth::extract_session_token(&body))
            .await;
        Ok(body)
    }

    /// Single attempt: primes `menuView` then fetches `menuData` with optional query parameters.
    async fn fetch_menu_data_once_with_params(
        &self,
        menu_view_tag: &str,
        menu_data_tag: &str,
        extra_params: &[(&str, &str)],
        include_session_token: bool,
        custom_timeout: Option<Duration>,
    ) -> Result<String, RouterError> {
        self.prime_menu_view(menu_view_tag).await?;
        self.get_menu_data_once(
            menu_data_tag,
            extra_params,
            include_session_token,
            custom_timeout,
        )
        .await
    }

    /// DRY helper that primes `menuView`, extracts refreshed `_sessionTOKEN`, fetches `menuData`
    /// with optional extra query parameters, and transparently re-authenticates ONCE on
    /// `<IF_ERRORSTR>SessionTimeout</IF_ERRORSTR>`.
    async fn get_primed_menu_data_with_params(
        &self,
        menu_view_tag: &str,
        menu_data_tag: &str,
        extra_params: &[(&str, &str)],
        include_session_token: bool,
        custom_timeout: Option<Duration>,
    ) -> Result<String, RouterError> {
        let first_attempt = self
            .fetch_menu_data_once_with_params(
                menu_view_tag,
                menu_data_tag,
                extra_params,
                include_session_token,
                custom_timeout,
            )
            .await;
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
            .fetch_menu_data_once_with_params(
                menu_view_tag,
                menu_data_tag,
                extra_params,
                include_session_token,
                custom_timeout,
            )
            .await?;

        if xml::is_session_timeout(&retry_body) {
            return Err(RouterError::SessionExpired);
        }

        Ok(retry_body)
    }

    /// DRY helper that primes `menuView`, extracts refreshed `_sessionTOKEN`, fetches `menuData`,
    /// and transparently re-authenticates ONCE on `<IF_ERRORSTR>SessionTimeout</IF_ERRORSTR>`.
    async fn get_primed_menu_data(
        &self,
        menu_view_tag: &str,
        menu_data_tag: &str,
    ) -> Result<String, RouterError> {
        self.get_primed_menu_data_with_params(menu_view_tag, menu_data_tag, &[], false, None)
            .await
    }

    async fn fetch_menu_data_pair_once(
        &self,
        menu_view_tag: &str,
        first_data_tag: &str,
        second_data_tag: &str,
    ) -> Result<(String, String), RouterError> {
        self.prime_menu_view(menu_view_tag).await?;
        let first = self
            .get_menu_data_once(first_data_tag, &[], false, None)
            .await?;
        if xml::is_session_timeout(&first) {
            return Err(RouterError::SessionExpired);
        }
        let second = self
            .get_menu_data_once(second_data_tag, &[], false, None)
            .await?;
        if xml::is_session_timeout(&second) {
            return Err(RouterError::SessionExpired);
        }
        Ok((first, second))
    }

    /// DRY helper that primes `menuView` ONCE and fetches two `menuData` endpoints on the same
    /// view (eliminating a redundant `menuView` GET roundtrip), with single-retry on `SessionTimeout`.
    async fn get_primed_menu_data_pair(
        &self,
        menu_view_tag: &str,
        first_data_tag: &str,
        second_data_tag: &str,
    ) -> Result<(String, String), RouterError> {
        match self
            .fetch_menu_data_pair_once(menu_view_tag, first_data_tag, second_data_tag)
            .await
        {
            Ok(pair) => Ok(pair),
            Err(RouterError::SessionExpired) => {
                self.reauthenticate().await?;
                self.fetch_menu_data_pair_once(menu_view_tag, first_data_tag, second_data_tag)
                    .await
            }
            Err(err) => Err(err),
        }
    }

    /// Submits a `menuData` POST request with fresh `_sessionTOKEN` and ZTE `Check` integrity header.
    ///
    /// When `allow_mid_flight_reset` is `true`, treats connection drops while the router restarts
    /// its Wi-Fi radio or reboots as `Ok(None)`.
    async fn post_menu_data_once(
        &self,
        menu_data_tag: &str,
        fields: &[(String, String)],
        allow_mid_flight_reset: bool,
    ) -> Result<Option<String>, RouterError> {
        let session_token = self
            .current_session_token()
            .await
            .ok_or(RouterError::SessionExpired)?;
        let (comm_conf, rsa_pubkey_pem) = self.crypto_context().await;

        let url = auth::build_query_url(
            &self.gateway_url,
            &[("_type", "menuData"), ("_tag", menu_data_tag)],
        )?;

        let mut pairs: Vec<(&str, &str)> = fields
            .iter()
            .map(|(k, v)| (k.as_str(), v.as_str()))
            .collect();
        pairs.push(("_sessionTOKEN", session_token.as_str()));

        let body = crypto::encode_zte_form_body(&pairs);
        let mut req = self
            .client
            .post(url)
            .header(CONTENT_TYPE, FORM_URLENCODED_UTF8);

        if let Some(referer) = self.session_referer().await {
            req = req.header(REFERER, referer);
        }

        if comm_conf.integ_check {
            let check = crypto::compute_integrity_check_header(&body, rsa_pubkey_pem.as_deref())?;
            req = req.header("Check", check);
        }

        match req.body(body).send().await {
            Ok(resp) => {
                classify_endpoint_http_status(resp.status().as_u16(), "endpoint", menu_data_tag)?;
                match resp.text().await {
                    Ok(resp_body) => {
                        if xml::is_unsupported_tag_body(&resp_body) {
                            return Err(RouterError::UnsupportedFeature(format!(
                                "Router firmware does not expose endpoint '{menu_data_tag}'."
                            )));
                        }
                        self.update_session_token(auth::extract_session_token(&resp_body))
                            .await;
                        Ok(Some(resp_body))
                    }
                    Err(err) if allow_mid_flight_reset && is_mid_flight_reset(&err) => Ok(None),
                    Err(err) => Err(err.into()),
                }
            }
            Err(err) if allow_mid_flight_reset && is_mid_flight_reset(&err) => Ok(None),
            Err(err) => Err(err.into()),
        }
    }

    /// Submits a `menuData` POST, transparently re-authenticating ONCE and re-priming
    /// `menu_view_tag` (with `view_params`) on `<IF_ERRORSTR>SessionTimeout</IF_ERRORSTR>`.
    async fn post_primed_menu_data_with_view_params(
        &self,
        menu_view_tag: &str,
        view_params: &[(&str, &str)],
        menu_data_tag: &str,
        fields: &[(String, String)],
        allow_mid_flight_reset: bool,
    ) -> Result<Option<String>, RouterError> {
        let maybe_body = self
            .post_menu_data_once(menu_data_tag, fields, allow_mid_flight_reset)
            .await?;

        let Some(body) = maybe_body else {
            return Ok(None);
        };

        if xml::is_session_timeout(&body) {
            self.reauthenticate().await?;
            self.prime_menu_view_with_params(menu_view_tag, view_params)
                .await?;

            let retry_body = self
                .post_menu_data_once(menu_data_tag, fields, allow_mid_flight_reset)
                .await?;
            if retry_body.as_deref().is_some_and(xml::is_session_timeout) {
                return Err(RouterError::SessionExpired);
            }
            return Ok(retry_body);
        }

        Ok(Some(body))
    }

    /// Submits a `menuData` POST, transparently re-authenticating ONCE and re-priming
    /// `menu_view_tag` on `<IF_ERRORSTR>SessionTimeout</IF_ERRORSTR>`.
    async fn post_primed_menu_data(
        &self,
        menu_view_tag: &str,
        menu_data_tag: &str,
        fields: &[(String, String)],
        allow_mid_flight_reset: bool,
    ) -> Result<Option<String>, RouterError> {
        self.post_primed_menu_data_with_view_params(
            menu_view_tag,
            &[],
            menu_data_tag,
            fields,
            allow_mid_flight_reset,
        )
        .await
    }
}

/// Builds the exact form fields for `wlan_wlansssidconf_lua.lua` (`IF_ACTION=Apply`),
/// encrypting `KeyPassphrase` with AES-256-CBC + RSA-wrapped `encode` parameter when
/// `encode_passphrase` is `true` (matching ZTE's `commConf.setEncode` + `<encode>KeyPassphrase</encode>`).
///
/// Writes `VapIsolationEnable` and `MaxUserNum` from `payload` when provided, falling back to the
/// router's existing values (`existing_vap_isolation` / `existing_max_clients`) when omitted.
fn build_wifi_update_fields(
    payload: &WifiUpdatePayload,
    psk_id: &str,
    security_mode: &str,
    existing_vap_isolation: Option<bool>,
    existing_max_clients: Option<u16>,
    encode_passphrase: bool,
    rsa_pubkey_pem: Option<&str>,
) -> Result<Vec<(String, String)>, RouterError> {
    if let Some(limit) = payload.max_clients {
        security::validate_max_clients(limit)?;
    }

    let (beacon_type, wpa_enc, i11_enc) = encryption_params_from_security_mode(security_mode);
    let enable_str = if payload.enabled { "1" } else { "0" };
    let hidden_str = if payload.hidden { "1" } else { "0" };

    let effective_vap_isolation = payload.vap_isolation_enabled.or(existing_vap_isolation);
    let effective_max_clients = payload.max_clients.or(existing_max_clients);

    let (passphrase_value, encode_key_value) = if encode_passphrase {
        let crypto_key = crypto::generate_random_digits(16);
        let crypto_iv = crypto::generate_random_digits(16);
        let encrypted_pass = crypto::encode_para_value(&payload.password, &crypto_key, &crypto_iv)?;
        let encoded_key = crypto::encode_key(&crypto_key, &crypto_iv, rsa_pubkey_pem)?;
        (encrypted_pass, Some(encoded_key))
    } else {
        (payload.password.clone(), None)
    };

    let mut fields = vec![
        ("IF_ACTION".into(), "Apply".into()),
        ("_InstID".into(), payload.id.clone()),
        ("_InstID_PSK".into(), psk_id.to_string()),
        ("_PSKCONIG".into(), "Y".into()),
        ("_WEPCONIG".into(), "N".into()),
        ("Enable".into(), enable_str.into()),
        ("ESSID".into(), payload.ssid.clone()),
        ("ESSIDHideEnable".into(), hidden_str.into()),
        ("BeaconType".into(), beacon_type.into()),
        ("WPAAuthMode".into(), "PSKAuthentication".into()),
        ("11iAuthMode".into(), "PSKAuthentication".into()),
        ("WPAEncryptType".into(), wpa_enc.into()),
        ("11iEncryptType".into(), i11_enc.into()),
    ];

    if let Some(vap_iso) = effective_vap_isolation {
        fields.push((
            "VapIsolationEnable".into(),
            if vap_iso { "1" } else { "0" }.into(),
        ));
    }

    if let Some(max_c) = effective_max_clients {
        fields.push(("MaxUserNum".into(), max_c.to_string()));
    }

    fields.push(("KeyPassphrase".into(), passphrase_value));

    if let Some(encoded_kv) = encode_key_value {
        fields.push(("encode".into(), encoded_kv));
    }

    Ok(fields)
}

/// Builds the exact form fields for `firewall_parentctrl_lua.lua` (`IF_ACTION=Apply`).
fn build_parental_control_save_fields(
    payload: &ParentalControlPayload,
) -> Result<Vec<(String, String)>, RouterError> {
    let (start_h, start_m, _) = security::parse_clock_time(&payload.start_time)?;
    let (end_h, end_m, _) = security::parse_clock_time(&payload.end_time)?;

    let inst_id = payload.id.as_deref().unwrap_or("-1");
    let enable_str = if payload.enabled { "1" } else { "0" };

    Ok(vec![
        ("IF_ACTION".into(), "Apply".into()),
        ("_InstID".into(), inst_id.to_string()),
        ("Enable".into(), enable_str.into()),
        ("Name".into(), payload.name.clone()),
        ("ChildId".into(), payload.mac_address.clone()),
        ("Week".into(), payload.days_mask.to_string()),
        ("StartHour".into(), start_h.to_string()),
        ("StartMin".into(), start_m.to_string()),
        ("EndHour".into(), end_h.to_string()),
        ("EndMin".into(), end_m.to_string()),
        ("FilterMode".into(), "NotAllowed".into()),
    ])
}

/// Builds the exact form fields for `firewall_parentctrl_lua.lua` (`IF_ACTION=Delete`).
fn build_parental_control_delete_fields(id: &str) -> Vec<(String, String)> {
    vec![
        ("IF_ACTION".into(), "Delete".into()),
        ("_InstID".into(), id.to_string()),
    ]
}

/// Returns `true` when an HTTP error indicates the router dropped the connection
/// mid-flight (e.g. while restarting its Wi-Fi radio or rebooting after receiving the POST).
fn is_mid_flight_reset(err: &reqwest::Error) -> bool {
    !err.is_connect() && (err.is_body() || err.is_request() || err.is_timeout())
}

/// Maps a normalized `security_mode` back to ZTE `(BeaconType, WPAEncryptType, 11iEncryptType)` form values.
fn encryption_params_from_security_mode(
    security_mode: &str,
) -> (&'static str, &'static str, &'static str) {
    let upper = security_mode.to_ascii_uppercase();
    if upper.contains("WPA/WPA2") || upper.contains("WPAAND11I") {
        let enc = if upper.contains("TKIP/AES") {
            "TKIPandAESEncryption"
        } else if upper.contains("TKIP") {
            "TKIPEncryption"
        } else {
            "AESEncryption"
        };
        ("WPAand11i", enc, enc)
    } else if upper.contains("WPA3") {
        ("WPA3", "AESEncryption", "AESEncryption")
    } else {
        ("11i", "AESEncryption", "AESEncryption")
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
    fn adapter_id(&self) -> &'static str {
        ZTE_LUA_V9_ADAPTER_ID
    }

    fn adapter_label(&self) -> &'static str {
        ZTE_LUA_V9_ADAPTER_LABEL
    }

    fn capabilities(&self) -> RouterCapabilities {
        RouterCapabilities {
            adapter_id: self.adapter_id().into(),
            adapter_label: self.adapter_label().into(),
            ..RouterCapabilities::zte_lua_v9_full()
        }
    }

    fn login<'a>(
        &'a self,
        gateway: &'a str,
        username: &'a str,
        password: &'a str,
        login_path: Option<&'a str>,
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

            self.authenticate_with(trimmed_user, password, login_path)
                .await?;

            let gateway_str = self.gateway_str();
            let capabilities = self.capabilities();
            match self
                .get_primed_menu_data(VIEW_STATUS_MGR, DATA_STATUS_MGR)
                .await
            {
                Ok(status_xml) => match xml::parse_router_status(&status_xml, &gateway_str) {
                    Ok((mut info, _uptime)) => {
                        info.capabilities = capabilities;
                        Ok(info)
                    }
                    Err(_) => Ok(RouterInfo {
                        model: "ZTE Router".into(),
                        gateway_url: gateway_str,
                        firmware_version: None,
                        hardware_version: None,
                        serial_number: None,
                        capabilities,
                    }),
                },
                Err(_) => Ok(RouterInfo {
                    model: "ZTE Router".into(),
                    gateway_url: gateway_str,
                    firmware_version: None,
                    hardware_version: None,
                    serial_number: None,
                    capabilities,
                }),
            }
        })
    }

    fn logout(&self) -> BoxFuture<'_, Result<(), RouterError>> {
        Box::pin(async move {
            let referer = self.session_referer().await;
            let token = self.clear_session().await;
            if let Some(tok) = token {
                auth::submit_logout(&self.client, &self.gateway_url, &tok, referer.as_deref())
                    .await?;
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

            // Return router health telemetry directly without re-fetching connected devices;
            // `commands::fetch_dashboard_state` merges the already-fetched device list via `RouterStatus::from_devices`.
            Ok(RouterStatus::from_devices(
                &[],
                uptime,
                cpu,
                mem,
                auth::unix_timestamp_ms(),
            ))
        })
    }

    fn get_connected_devices(&self) -> BoxFuture<'_, Result<Vec<ConnectedDevice>, RouterError>> {
        Box::pin(async move {
            let (lan_xml, wlan_xml) = self
                .get_primed_menu_data_pair(
                    VIEW_LOCAL_NET_STATUS,
                    DATA_LAN_DEVICES,
                    DATA_WLAN_CLIENTS,
                )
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
            let token = self.current_session_token().await;
            xml::parse_wifi_networks_with_token(&wifi_xml, token.as_deref())
        })
    }

    fn update_wifi_network<'a>(
        &'a self,
        payload: WifiUpdatePayload,
    ) -> BoxFuture<'a, Result<(), RouterError>> {
        Box::pin(async move {
            let validated = security::validate_wifi_update(&payload)?;

            // Prime wlanBasic and read current config to get a fresh _sessionTOKEN, PSK ID, and <encode> flags.
            let current_xml = self
                .get_primed_menu_data(VIEW_WLAN_BASIC, DATA_WLAN_SSID_CONF)
                .await?;
            let token = self.current_session_token().await;
            let networks = xml::parse_wifi_networks_with_token(&current_xml, token.as_deref())?;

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

            let (comm_conf, rsa_pubkey_pem) = self.crypto_context().await;
            let encode_passphrase = crypto::should_encode_write_field(
                comm_conf,
                xml::is_field_encoded(&current_xml, "KeyPassphrase"),
            );

            let fields = build_wifi_update_fields(
                &validated,
                &psk_id,
                &target.security_mode,
                target.vap_isolation_enabled,
                target.max_clients,
                encode_passphrase,
                rsa_pubkey_pem.as_deref(),
            )?;

            let maybe_body = self
                .post_primed_menu_data(VIEW_WLAN_BASIC, DATA_WLAN_SSID_CONF, &fields, true)
                .await?;

            if let Some(body) = maybe_body {
                xml::check_xml_error(&body)?;
            }

            Ok(())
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

            let fields = vec![("IF_ACTION".into(), "Restart".into())];
            match self
                .post_menu_data_once(DATA_DEVICE_REBOOT, &fields, true)
                .await
            {
                Ok(Some(body)) => {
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
                Ok(None) => {
                    let _ = self.clear_session().await;
                    Ok(())
                }
                Err(RouterError::UnsupportedPrivilege(_)) => {
                    Err(RouterError::UnsupportedPrivilege(
                        "Router reboot requires elevated privileges on this ZTE F670L firmware."
                            .into(),
                    ))
                }
                Err(err) => Err(err),
            }
        })
    }

    fn get_parental_controls(
        &self,
    ) -> BoxFuture<'_, Result<Vec<ParentalControlRule>, RouterError>> {
        Box::pin(async move {
            let xml_body = self
                .get_primed_menu_data(VIEW_PARENT_CTRL, DATA_PARENT_CTRL)
                .await?;
            xml::parse_parental_controls(&xml_body)
        })
    }

    fn save_parental_control<'a>(
        &'a self,
        payload: ParentalControlPayload,
    ) -> BoxFuture<'a, Result<(), RouterError>> {
        Box::pin(async move {
            let validated = security::validate_parental_control_payload(&payload)?;
            self.prime_menu_view(VIEW_PARENT_CTRL).await?;

            let fields = build_parental_control_save_fields(&validated)?;
            let maybe_body = self
                .post_primed_menu_data(VIEW_PARENT_CTRL, DATA_PARENT_CTRL, &fields, false)
                .await?;

            if let Some(body) = maybe_body {
                xml::check_xml_error(&body)?;
            }

            Ok(())
        })
    }

    fn delete_parental_control<'a>(
        &'a self,
        id: &'a str,
    ) -> BoxFuture<'a, Result<(), RouterError>> {
        Box::pin(async move {
            let trimmed_id = id.trim();
            if trimmed_id.is_empty() || trimmed_id == "-1" {
                return Err(RouterError::ValidationError(
                    "Parental control rule identifier is required.".into(),
                ));
            }

            self.prime_menu_view(VIEW_PARENT_CTRL).await?;

            let fields = build_parental_control_delete_fields(trimmed_id);
            let maybe_body = self
                .post_primed_menu_data(VIEW_PARENT_CTRL, DATA_PARENT_CTRL, &fields, false)
                .await?;

            if let Some(body) = maybe_body {
                xml::check_xml_error(&body)?;
            }

            Ok(())
        })
    }

    fn get_wlan_mac_filter_state(&self) -> BoxFuture<'_, Result<WlanMacFilterState, RouterError>> {
        Box::pin(async move { self.fetch_wlan_mac_filter_state().await })
    }

    fn set_wlan_mac_filter_policy<'a>(
        &'a self,
        ssid_id: &'a str,
        mode: WlanMacFilterMode,
    ) -> BoxFuture<'a, Result<(), RouterError>> {
        Box::pin(async move { self.apply_wlan_mac_filter_policy(ssid_id, mode).await })
    }

    fn save_wlan_mac_filter_rule<'a>(
        &'a self,
        payload: WlanMacFilterRulePayload,
    ) -> BoxFuture<'a, Result<(), RouterError>> {
        Box::pin(async move { self.apply_wlan_mac_filter_rule(payload).await })
    }

    fn delete_wlan_mac_filter_rule<'a>(
        &'a self,
        id: &'a str,
    ) -> BoxFuture<'a, Result<(), RouterError>> {
        Box::pin(async move { self.remove_wlan_mac_filter_rule(id).await })
    }

    fn get_wifi_advanced_settings(
        &self,
    ) -> BoxFuture<'_, Result<WifiAdvancedSettings, RouterError>> {
        Box::pin(async move { self.fetch_wifi_advanced_settings().await })
    }

    fn set_wifi_radio_enabled<'a>(
        &'a self,
        radio_id: &'a str,
        enabled: bool,
    ) -> BoxFuture<'a, Result<(), RouterError>> {
        Box::pin(async move { self.apply_wifi_radio_enabled(radio_id, enabled).await })
    }

    fn set_wifi_radio_schedule<'a>(
        &'a self,
        schedule: WifiRadioSchedule,
    ) -> BoxFuture<'a, Result<(), RouterError>> {
        Box::pin(async move { self.apply_wifi_radio_schedule(schedule).await })
    }

    fn set_band_steering_enabled(&self, enabled: bool) -> BoxFuture<'_, Result<(), RouterError>> {
        Box::pin(async move { self.apply_band_steering_enabled(enabled).await })
    }

    fn update_band_steering_config<'a>(
        &'a self,
        config: BandSteeringConfig,
    ) -> BoxFuture<'a, Result<(), RouterError>> {
        Box::pin(async move { self.apply_band_steering_config(config).await })
    }

    fn set_isolate_all_ssid(&self, enabled: bool) -> BoxFuture<'_, Result<(), RouterError>> {
        Box::pin(async move { self.apply_isolate_all_ssid(enabled).await })
    }

    fn set_wps_enabled(&self, enabled: bool) -> BoxFuture<'_, Result<(), RouterError>> {
        Box::pin(async move { self.apply_wps_enabled(enabled).await })
    }

    fn trigger_channel_refresh(&self) -> BoxFuture<'_, Result<(), RouterError>> {
        Box::pin(async move { self.run_channel_refresh().await })
    }

    fn scan_surrounding_wifi(
        &self,
        band: WifiBand,
    ) -> BoxFuture<'_, Result<Vec<NearbyWifiNetwork>, RouterError>> {
        Box::pin(async move { self.fetch_surrounding_wifi(band).await })
    }

    fn get_network_telemetry(&self) -> BoxFuture<'_, Result<NetworkTelemetry, RouterError>> {
        Box::pin(async move { self.fetch_network_telemetry().await })
    }

    fn get_pon_optical_info(&self) -> BoxFuture<'_, Result<PonOpticalInfo, RouterError>> {
        Box::pin(async move { self.fetch_pon_optical_info().await })
    }

    fn change_admin_password<'a>(
        &'a self,
        payload: AdminPasswordPayload,
    ) -> BoxFuture<'a, Result<(), RouterError>> {
        Box::pin(async move { self.apply_admin_password_change(payload).await })
    }

    fn get_port_forwarding_rules(
        &self,
    ) -> BoxFuture<'_, Result<Vec<PortForwardingRule>, RouterError>> {
        Box::pin(async move { self.fetch_port_forwarding_rules().await })
    }

    fn save_port_forwarding_rule<'a>(
        &'a self,
        payload: PortForwardingPayload,
    ) -> BoxFuture<'a, Result<(), RouterError>> {
        Box::pin(async move { self.apply_port_forwarding_rule(payload).await })
    }

    fn delete_port_forwarding_rule<'a>(
        &'a self,
        id: &'a str,
    ) -> BoxFuture<'a, Result<(), RouterError>> {
        Box::pin(async move { self.remove_port_forwarding_rule(id).await })
    }

    fn get_dhcp_state(&self) -> BoxFuture<'_, Result<DhcpState, RouterError>> {
        Box::pin(async move { self.fetch_dhcp_state().await })
    }

    fn save_dhcp_static_lease<'a>(
        &'a self,
        payload: DhcpStaticLeasePayload,
    ) -> BoxFuture<'a, Result<(), RouterError>> {
        Box::pin(async move { self.apply_dhcp_static_lease(payload).await })
    }

    fn delete_dhcp_static_lease<'a>(
        &'a self,
        id: &'a str,
    ) -> BoxFuture<'a, Result<(), RouterError>> {
        Box::pin(async move { self.remove_dhcp_static_lease(id).await })
    }

    fn get_wifi_rf_configs(&self) -> BoxFuture<'_, Result<Vec<WifiRadioRfConfig>, RouterError>> {
        Box::pin(async move { self.fetch_wifi_rf_configs().await })
    }

    fn update_wifi_rf_config<'a>(
        &'a self,
        payload: WifiRadioRfPayload,
    ) -> BoxFuture<'a, Result<(), RouterError>> {
        Box::pin(async move { self.apply_wifi_rf_config(payload).await })
    }

    fn get_router_security_state(&self) -> BoxFuture<'_, Result<RouterSecurityState, RouterError>> {
        Box::pin(async move { self.fetch_router_security_state().await })
    }

    fn update_dmz_config<'a>(
        &'a self,
        payload: DmzPayload,
    ) -> BoxFuture<'a, Result<(), RouterError>> {
        Box::pin(async move { self.apply_dmz_config(payload).await })
    }

    fn update_firewall_config<'a>(
        &'a self,
        payload: FirewallConfigPayload,
    ) -> BoxFuture<'a, Result<(), RouterError>> {
        Box::pin(async move { self.apply_firewall_config(payload).await })
    }

    fn update_upnp_config<'a>(
        &'a self,
        payload: UpnpConfigPayload,
    ) -> BoxFuture<'a, Result<(), RouterError>> {
        Box::pin(async move { self.apply_upnp_config(payload).await })
    }

    fn get_url_filter_state(&self) -> BoxFuture<'_, Result<UrlFilterState, RouterError>> {
        Box::pin(async move { self.fetch_url_filter_state().await })
    }

    fn set_url_filter_policy<'a>(
        &'a self,
        payload: UrlFilterPolicyPayload,
    ) -> BoxFuture<'a, Result<(), RouterError>> {
        Box::pin(async move { self.apply_url_filter_policy(payload).await })
    }

    fn save_url_filter_rule<'a>(
        &'a self,
        payload: UrlFilterRulePayload,
    ) -> BoxFuture<'a, Result<(), RouterError>> {
        Box::pin(async move { self.apply_url_filter_rule(payload).await })
    }

    fn delete_url_filter_rule<'a>(&'a self, id: &'a str) -> BoxFuture<'a, Result<(), RouterError>> {
        Box::pin(async move { self.remove_url_filter_rule(id).await })
    }

    fn run_router_diagnostic<'a>(
        &'a self,
        request: RouterDiagnosticRequest,
    ) -> BoxFuture<'a, Result<RouterDiagnosticResult, RouterError>> {
        Box::pin(async move { self.execute_router_diagnostic(request).await })
    }

    fn get_router_logs(&self) -> BoxFuture<'_, Result<RouterLogState, RouterError>> {
        Box::pin(async move { self.fetch_router_logs().await })
    }

    fn get_ddns_config(&self) -> BoxFuture<'_, Result<DdnsConfig, RouterError>> {
        Box::pin(async move { self.fetch_ddns_config().await })
    }

    fn update_ddns_config<'a>(
        &'a self,
        payload: DdnsUpdatePayload,
    ) -> BoxFuture<'a, Result<(), RouterError>> {
        Box::pin(async move { self.apply_ddns_config(payload).await })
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
            effective_portal_path: Some("/PLDTadminLogin".into()),
            session_token: Some("tok_super_secret_999".into()),
            comm_conf: crypto::CommConfFlags::default(),
            rsa_pubkey_pem: None,
            authenticated: true,
        };
        let debug_str = format!("{session:?}");
        assert!(debug_str.contains("admin"));
        assert!(debug_str.contains("/PLDTadminLogin"));
        assert!(!debug_str.contains("SuperSecretAdminPass!"));
        assert!(!debug_str.contains("tok_super_secret_999"));
        assert!(debug_str.contains("[REDACTED]"));
    }

    #[test]
    fn classify_endpoint_http_status_and_tag_helpers_distinguish_privilege_and_unsupported() {
        assert!(classify_endpoint_http_status(200, "view", "ponopticalinfo").is_ok());
        assert!(matches!(
            classify_endpoint_http_status(302, "view", "ponopticalinfo"),
            Err(RouterError::SessionExpired)
        ));
        assert!(matches!(
            classify_endpoint_http_status(401, "view", "ponopticalinfo"),
            Err(RouterError::UnsupportedPrivilege(_))
        ));
        assert!(matches!(
            classify_endpoint_http_status(403, "endpoint", "optical_info_lua.lua"),
            Err(RouterError::UnsupportedPrivilege(_))
        ));
        assert!(matches!(
            classify_endpoint_http_status(404, "endpoint", "optical_info_lua.lua"),
            Err(RouterError::UnsupportedFeature(_))
        ));
        assert!(matches!(
            classify_endpoint_http_status(500, "endpoint", "optical_info_lua.lua"),
            Err(RouterError::HttpError(_))
        ));

        assert!(matches!(
            check_view_markers_or_err("<html>NoSuchPage</html>", &["id=\"Pon\""], "denied"),
            Err(RouterError::UnsupportedFeature(_))
        ));
        assert!(matches!(
            check_xml_objects_or_err(
                "<ajax_response_xml_root><IF_ERRORSTR>InvalidTag</IF_ERRORSTR></ajax_response_xml_root>",
                &["<OBJ_OPTICAL_ID"],
                "denied"
            ),
            Err(RouterError::UnsupportedFeature(_))
        ));
        assert!(matches!(
            check_xml_objects_or_err(
                "<ajax_response_xml_root><IF_ERRORSTR>SUCC</IF_ERRORSTR></ajax_response_xml_root>",
                &["<OBJ_OPTICAL_ID"],
                "denied"
            ),
            Err(RouterError::UnsupportedPrivilege(_))
        ));
    }

    #[tokio::test]
    async fn login_and_reauthenticate_preserve_resolved_portal_path_and_referer() {
        use tokio::io::{AsyncReadExt, AsyncWriteExt};
        use tokio::net::TcpListener;

        let listener = TcpListener::bind("127.0.0.1:0")
            .await
            .expect("loopback listener should bind");
        let addr = listener.local_addr().unwrap();
        let base_url = format!("http://{addr}");
        let expected_referer = format!("{base_url}/isp/custom");

        // Initial login does 5 HTTP requests (prime, bootstrap, login_token, submit, shell)
        // + 2 for statusMgr (menuView + menuData); reauthenticate does 5 more requests = 12 total.
        let seen_paths = std::sync::Arc::new(std::sync::Mutex::new(Vec::<String>::new()));
        let seen_paths_srv = std::sync::Arc::clone(&seen_paths);
        let expected_ref_srv = expected_referer.clone();

        let server = tokio::spawn(async move {
            for _ in 0..12 {
                let Ok((mut stream, _)) = listener.accept().await else {
                    break;
                };
                let mut buf = [0u8; 4096];
                let n = stream.read(&mut buf).await.unwrap_or(0);
                let req_str = String::from_utf8_lossy(&buf[..n]);
                let first_line = req_str.lines().next().unwrap_or("");
                let target = first_line.split_whitespace().nth(1).unwrap_or("/");
                seen_paths_srv.lock().unwrap().push(target.to_string());

                // Verify Referer is sent on login_entry and menu requests after priming.
                if target.starts_with("/?_type=") {
                    let has_ref = req_str
                        .lines()
                        .any(|l| l.eq_ignore_ascii_case(&format!("referer: {expected_ref_srv}")));
                    assert!(
                        has_ref,
                        "expected Referer {expected_ref_srv} on {target}, got headers:\n{req_str}"
                    );
                }

                let (content_type, body) = if target == "/isp/custom" {
                    (
                        "text/html",
                        r#"<html><script>var _sessionTmpToken = "tok_shell_1"; loadPage("/?_type=menuView");</script></html>"#,
                    )
                } else if target.contains("_tag=login_entry") {
                    (
                        "application/json",
                        r#"{"sess_token":"tok_boot_1","login_need_refresh":true,"loginErrMsg":"","lockingTime":0}"#,
                    )
                } else if target.contains("_tag=login_token") {
                    (
                        "application/xml",
                        "<ajax_response_xml_root>12345678</ajax_response_xml_root>",
                    )
                } else if target.contains("_tag=statusMgr") {
                    (
                        "text/html",
                        r#"<html><script>var _sessionTmpToken = "tok_view_1";</script></html>"#,
                    )
                } else {
                    (
                        "application/xml",
                        r#"<ajax_response_xml_root><IF_ERRORSTR>SUCC</IF_ERRORSTR><OBJ_DEVINFO_ID><Instance><ParaName>ModelName</ParaName><ParaValue>F680</ParaValue></Instance></OBJ_DEVINFO_ID></ajax_response_xml_root>"#,
                    )
                };

                let resp = format!(
                    "HTTP/1.1 200 OK\r\nContent-Type: {content_type}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
                    body.len()
                );
                let _ = stream.write_all(resp.as_bytes()).await;
                let _ = stream.shutdown().await;
            }
        });

        let adapter = ZteF670lAdapter::new(&base_url).unwrap();
        let info = adapter
            .login(&base_url, "telecomadmin", "pass1234", Some("/isp/custom/"))
            .await
            .expect("HTTP login with explicit login_path should succeed");
        assert_eq!(info.model, "F680");
        assert_eq!(info.capabilities.adapter_id, ZTE_LUA_V9_ADAPTER_ID);
        assert_eq!(
            adapter.session_referer().await.as_deref(),
            Some(expected_referer.as_str())
        );

        // Plaintext ZTE shell without commConf/RSA markers detected cleanly.
        let (comm_conf, rsa_pem) = adapter.crypto_context().await;
        assert_eq!(comm_conf, crypto::CommConfFlags::plaintext());
        assert_eq!(rsa_pem, None);

        // Reauthenticate preserves `/isp/custom` and its Referer header seamlessly.
        adapter
            .reauthenticate()
            .await
            .expect("reauthenticate should preserve custom portal path");
        assert_eq!(
            adapter.session_referer().await.as_deref(),
            Some(expected_referer.as_str())
        );

        let _ = server.await;
        let recorded = seen_paths.lock().unwrap();
        let custom_hits = recorded
            .iter()
            .filter(|p| p.as_str() == "/isp/custom")
            .count();
        assert_eq!(custom_hits, 4); // initial prime + initial shell + reauth prime + reauth shell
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
        }];

        let merged = merge_connected_devices(lan, wlan);
        assert_eq!(merged.len(), 2);
        assert_eq!(merged[0].interface, DeviceInterface::Wifi5g);
        assert_eq!(merged[0].signal_strength, Some(-52));
        assert_eq!(merged[0].current_mode.as_deref(), Some("11ac"));
        assert_eq!(merged[0].channel_width.as_deref(), Some("80MHz"));
        assert_eq!(merged[1].interface, DeviceInterface::Lan);
        assert_eq!(merged[1].lan_port.as_deref(), Some("LAN2"));
    }

    #[test]
    fn build_wifi_update_fields_encodes_passphrase_and_adds_rsa_key_when_enabled() {
        let payload = WifiUpdatePayload {
            id: "DEV.WIFI.AP5".into(),
            ssid: "HomeWiFi_5G".into(),
            password: "ExamplePass5G!".into(),
            enabled: true,
            hidden: false,
            vap_isolation_enabled: Some(true),
            max_clients: Some(24),
        };

        let encoded_fields = build_wifi_update_fields(
            &payload,
            "DEV.WIFI.AP5.PSK1",
            "WPA2-PSK-AES",
            Some(false),
            Some(32),
            true,
            None,
        )
        .expect("encoded Wi-Fi fields should build");
        let map: std::collections::HashMap<_, _> = encoded_fields.into_iter().collect();
        assert_eq!(map.get("IF_ACTION").map(String::as_str), Some("Apply"));
        assert_eq!(map.get("_PSKCONIG").map(String::as_str), Some("Y"));
        assert_eq!(map.get("_WEPCONIG").map(String::as_str), Some("N"));
        assert_eq!(map.get("BeaconType").map(String::as_str), Some("11i"));
        assert_eq!(map.get("VapIsolationEnable").map(String::as_str), Some("1"));
        assert_eq!(map.get("MaxUserNum").map(String::as_str), Some("24"));
        assert_ne!(
            map.get("KeyPassphrase").map(String::as_str),
            Some("ExamplePass5G!")
        );
        assert!(map.contains_key("encode"));

        let preserve_payload = WifiUpdatePayload {
            id: "DEV.WIFI.AP5".into(),
            ssid: "HomeWiFi_5G".into(),
            password: "ExamplePass5G!".into(),
            enabled: true,
            hidden: false,
            vap_isolation_enabled: None,
            max_clients: None,
        };
        let plain_fields = build_wifi_update_fields(
            &preserve_payload,
            "DEV.WIFI.AP5.PSK1",
            "WPA/WPA2-PSK-TKIP/AES",
            Some(false),
            Some(32),
            false,
            None,
        )
        .expect("plaintext Wi-Fi fields should build");
        let plain_map: std::collections::HashMap<_, _> = plain_fields.into_iter().collect();
        assert_eq!(
            plain_map.get("BeaconType").map(String::as_str),
            Some("WPAand11i")
        );
        assert_eq!(
            plain_map.get("11iEncryptType").map(String::as_str),
            Some("TKIPandAESEncryption")
        );
        assert_eq!(
            plain_map.get("VapIsolationEnable").map(String::as_str),
            Some("0")
        );
        assert_eq!(plain_map.get("MaxUserNum").map(String::as_str), Some("32"));
        assert_eq!(
            plain_map.get("KeyPassphrase").map(String::as_str),
            Some("ExamplePass5G!")
        );
        assert!(!plain_map.contains_key("encode"));

        // Rejects out-of-range max_clients (0 and 65)
        for bad_max in [0u16, 65u16] {
            let mut bad_payload = preserve_payload.clone();
            bad_payload.max_clients = Some(bad_max);
            assert!(matches!(
                build_wifi_update_fields(
                    &bad_payload,
                    "DEV.WIFI.AP5.PSK1",
                    "WPA2-PSK-AES",
                    Some(false),
                    Some(32),
                    false,
                    None,
                ),
                Err(RouterError::ValidationError(_))
            ));
        }

        // Accepts boundary max_clients (1 and 64) and omits optional fields when both payload & router are None
        for ok_max in [1u16, 64u16] {
            let mut ok_payload = preserve_payload.clone();
            ok_payload.max_clients = Some(ok_max);
            let ok_map: std::collections::HashMap<_, _> = build_wifi_update_fields(
                &ok_payload,
                "DEV.WIFI.AP5.PSK1",
                "WPA2-PSK-AES",
                None,
                None,
                false,
                None,
            )
            .expect("boundary max_clients should succeed")
            .into_iter()
            .collect();
            assert_eq!(
                ok_map.get("MaxUserNum").map(String::as_str),
                Some(ok_max.to_string().as_str())
            );
            assert!(!ok_map.contains_key("VapIsolationEnable"));
        }

        let none_map: std::collections::HashMap<_, _> = build_wifi_update_fields(
            &preserve_payload,
            "DEV.WIFI.AP5.PSK1",
            "WPA2-PSK-AES",
            None,
            None,
            false,
            None,
        )
        .expect("None optional fields should succeed")
        .into_iter()
        .collect();
        assert!(!none_map.contains_key("VapIsolationEnable"));
        assert!(!none_map.contains_key("MaxUserNum"));
    }

    #[test]
    fn build_parental_control_fields_match_zte_schema() {
        let create_payload = ParentalControlPayload {
            id: None,
            name: "Kids Tablet".into(),
            mac_address: "02:00:00:00:03:01".into(),
            enabled: true,
            days_mask: 127,
            start_time: "00:00".into(),
            end_time: "23:59".into(),
        };
        let create_map: std::collections::HashMap<_, _> =
            build_parental_control_save_fields(&create_payload)
                .expect("create fields should build")
                .into_iter()
                .collect();
        assert_eq!(
            create_map.get("IF_ACTION").map(String::as_str),
            Some("Apply")
        );
        assert_eq!(create_map.get("_InstID").map(String::as_str), Some("-1"));
        assert_eq!(create_map.get("Enable").map(String::as_str), Some("1"));
        assert_eq!(
            create_map.get("Name").map(String::as_str),
            Some("Kids Tablet")
        );
        assert_eq!(
            create_map.get("ChildId").map(String::as_str),
            Some("02:00:00:00:03:01")
        );
        assert_eq!(create_map.get("Week").map(String::as_str), Some("127"));
        assert_eq!(create_map.get("StartHour").map(String::as_str), Some("0"));
        assert_eq!(create_map.get("StartMin").map(String::as_str), Some("0"));
        assert_eq!(create_map.get("EndHour").map(String::as_str), Some("23"));
        assert_eq!(create_map.get("EndMin").map(String::as_str), Some("59"));
        assert_eq!(
            create_map.get("FilterMode").map(String::as_str),
            Some("NotAllowed")
        );

        let del_map: std::collections::HashMap<_, _> =
            build_parental_control_delete_fields("IGD.PCTRL1")
                .into_iter()
                .collect();
        assert_eq!(del_map.get("IF_ACTION").map(String::as_str), Some("Delete"));
        assert_eq!(
            del_map.get("_InstID").map(String::as_str),
            Some("IGD.PCTRL1")
        );
    }
}
