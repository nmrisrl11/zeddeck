use std::fmt;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use serde::Deserialize;
use tauri::{AppHandle, State};
use tauri_plugin_autostart::ManagerExt as AutostartManagerExt;
use tauri_plugin_opener::OpenerExt;

use crate::adapters::registry;
use crate::diagnostics::{self, DiagnosticRequest, DiagnosticResult};
use crate::error::RouterError;
use crate::models::{
    AdminPasswordPayload, BandSteeringConfig, DashboardState, DdnsConfig, DdnsUpdatePayload,
    DhcpState, DhcpStaticLeasePayload, DmzPayload, FirewallConfigPayload, NearbyWifiNetwork,
    NetworkTelemetry, ParentalControlPayload, PonOpticalInfo, PortForwardingPayload,
    PortForwardingRule, RouterDiagnosticRequest, RouterDiagnosticResult, RouterInfo,
    RouterLogState, RouterSecurityState, RouterStatus, SavedProfile, UpnpConfigPayload,
    UrlFilterPolicyPayload, UrlFilterRulePayload, UrlFilterState, WifiAdvancedSettings, WifiBand,
    WifiRadioRfConfig, WifiRadioRfPayload, WifiRadioSchedule, WifiUpdatePayload, WlanMacFilterMode,
    WlanMacFilterRulePayload, WlanMacFilterState,
};
use crate::notifications::{self, NotificationState, NotificationStatus};
use crate::security;
use crate::state::{self, AppState, SavedProfilesStore, SavedRouterProfile};
use crate::tray::TrayState;
use crate::updater::{self, AppUpdateStatus};
use crate::wol::{self, WakeOnLanResult};

const LOGOUT_TIMEOUT: Duration = Duration::from_secs(2);
const PROJECT_GITHUB_URL: &str = "https://github.com/nmrisrl11/zeddeck";
const PROJECT_SUPPORT_URL: &str = "https://buymeacoffee.com/nmrisrl11";

fn current_epoch_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

/// Strictly allowlisted external project links that may be opened in the OS browser.
///
/// Security invariant: No arbitrary URLs are accepted from the WebView; every variant
/// maps exclusively to a hardcoded HTTPS destination.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ProjectLink {
    GitHub,
    Support,
}

impl ProjectLink {
    pub const fn url(self) -> &'static str {
        match self {
            Self::GitHub => PROJECT_GITHUB_URL,
            Self::Support => PROJECT_SUPPORT_URL,
        }
    }
}

/// Credentials and persistence options submitted by the Connect screen.
///
/// Security invariant: `password` is redacted in `Debug` output and never logged.
#[derive(Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConnectRouterPayload {
    pub gateway: String,
    pub username: String,
    pub password: String,
    pub save: bool,
    #[serde(default)]
    pub profile_id: Option<String>,
    #[serde(default)]
    pub profile_name: Option<String>,
    #[serde(default)]
    pub login_path: Option<String>,
    #[serde(default)]
    pub adapter_id: Option<String>,
}

impl fmt::Debug for ConnectRouterPayload {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("ConnectRouterPayload")
            .field("gateway", &self.gateway)
            .field("username", &self.username)
            .field("password", &"[REDACTED]")
            .field("save", &self.save)
            .field("profile_id", &self.profile_id)
            .field("profile_name", &self.profile_name)
            .field("login_path", &self.login_path)
            .field("adapter_id", &self.adapter_id)
            .finish()
    }
}

/// Payload for creating or updating a saved multi-router profile.
///
/// Security invariant: `password` is redacted in `Debug` output, persisted strictly
/// in the native OS keychain when provided, and never returned back to the WebView.
#[derive(Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveRouterProfilePayload {
    #[serde(default)]
    pub id: Option<String>,
    pub name: String,
    pub gateway_url: String,
    pub username: String,
    #[serde(default)]
    pub password: Option<String>,
    #[serde(default)]
    pub save_password: Option<bool>,
    #[serde(default)]
    pub login_path: Option<String>,
    #[serde(default)]
    pub adapter_id: Option<String>,
}

impl fmt::Debug for SaveRouterProfilePayload {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("SaveRouterProfilePayload")
            .field("id", &self.id)
            .field("name", &self.name)
            .field("gateway_url", &self.gateway_url)
            .field("username", &self.username)
            .field("password", &self.password.as_ref().map(|_| "[REDACTED]"))
            .field("save_password", &self.save_password)
            .field("login_path", &self.login_path)
            .field("adapter_id", &self.adapter_id)
            .finish()
    }
}

/// Shared session-establishment flow used by both manual and saved-credential login.
///
/// Validates the LAN gateway, username, optional custom login portal path, and optional adapter ID,
/// logs out any prior active session cleanly, probes the gateway via [`registry::probe_gateway`]
/// when `adapter_id` is unset, instantiates the adapter via [`registry::create_adapter`],
/// authenticates, and stores the active session in `AppState`.
async fn establish_session(
    state: &AppState,
    gateway: &str,
    username: &str,
    password: &str,
    login_path: Option<&str>,
    adapter_id: Option<&str>,
) -> Result<(RouterInfo, &'static str), RouterError> {
    let validated_gateway = security::validate_gateway_url(gateway)?;
    let normalized_gateway = security::normalize_gateway_str(&validated_gateway);
    let validated_login_path = security::validate_login_path(login_path)?;
    let validated_adapter_id = state::validate_optional_adapter_id(adapter_id)?;

    let trimmed_user = username.trim();
    if trimmed_user.is_empty() {
        return Err(RouterError::ValidationError(
            "Username cannot be empty.".into(),
        ));
    }

    // Release any prior admin session slot cleanly before starting a new session.
    state.best_effort_logout(LOGOUT_TIMEOUT).await;

    let resolved_adapter_id = match validated_adapter_id.as_deref() {
        Some(explicit_id) => explicit_id.to_string(),
        None => registry::probe_gateway(&normalized_gateway, validated_login_path.as_deref())
            .await?
            .to_string(),
    };

    let adapter = registry::create_adapter(&resolved_adapter_id, &normalized_gateway)?;
    let canonical_adapter_id = adapter.adapter_id();
    let mut info = adapter
        .login(
            &normalized_gateway,
            trimmed_user,
            password,
            validated_login_path.as_deref(),
        )
        .await?;
    if info.capabilities.adapter_id.trim().is_empty()
        || info.capabilities.adapter_label.trim().is_empty()
    {
        info.capabilities = adapter.capabilities();
    }

    state
        .set_session(
            adapter,
            info.clone(),
            normalized_gateway,
            trimmed_user.to_string(),
        )
        .await;

    Ok((info, canonical_adapter_id))
}

fn validate_non_empty_id<'a>(
    raw: &'a str,
    empty_message: &str,
    reject_sentinel: bool,
) -> Result<&'a str, RouterError> {
    let trimmed = raw.trim();
    if trimmed.is_empty()
        || trimmed.chars().any(char::is_control)
        || (reject_sentinel && trimmed == "-1")
    {
        return Err(RouterError::ValidationError(empty_message.into()));
    }
    Ok(trimmed)
}

fn validate_wifi_radio_schedule_input(
    schedule: &WifiRadioSchedule,
) -> Result<WifiRadioSchedule, RouterError> {
    let start_time = security::validate_time_hhmm(&schedule.start_time)?;
    let end_time = security::validate_time_hhmm(&schedule.end_time)?;
    if schedule.enabled && start_time == end_time {
        return Err(RouterError::ValidationError(
            "Wi-Fi schedule start and end times must be different when enabled.".into(),
        ));
    }
    Ok(WifiRadioSchedule {
        enabled: schedule.enabled,
        start_time,
        end_time,
    })
}

fn validate_band_steering_config_input(
    config: &BandSteeringConfig,
) -> Result<BandSteeringConfig, RouterError> {
    let rssi_limit_24g = security::validate_rssi_limit(config.rssi_limit_24g)?;
    let rssi_limit_5g = security::validate_rssi_limit(config.rssi_limit_5g)?;
    Ok(BandSteeringConfig {
        enabled: config.enabled,
        load_balance_enabled: config.load_balance_enabled,
        rssi_limit_24g,
        rssi_limit_5g,
    })
}

/// Connects to a local ZTE F670L router using user-supplied credentials.
///
/// When `payload.save` is `true`, persists the password strictly in the native OS
/// keychain via `keyring` and writes only non-sensitive metadata to `profiles.json`.
#[tauri::command]
pub async fn connect_router(
    app: AppHandle,
    state: State<'_, AppState>,
    payload: ConnectRouterPayload,
) -> Result<RouterInfo, RouterError> {
    let validated_login_path = security::validate_login_path(payload.login_path.as_deref())?;
    let validated_adapter_id = state::validate_optional_adapter_id(payload.adapter_id.as_deref())?;

    let (info, resolved_adapter_id) = establish_session(
        &state,
        &payload.gateway,
        &payload.username,
        &payload.password,
        validated_login_path.as_deref(),
        validated_adapter_id.as_deref(),
    )
    .await?;

    if payload.save {
        let trimmed_user = payload.username.trim();
        security::save_password(&info.gateway_url, trimmed_user, &payload.password)?;

        let existing_store = state::load_saved_profiles(&app).unwrap_or_default();
        let requested_id = payload
            .profile_id
            .as_deref()
            .map(str::trim)
            .filter(|id| !id.is_empty());
        let matched = requested_id
            .and_then(|id| existing_store.find_by_id(id))
            .or_else(|| {
                existing_store
                    .profiles
                    .iter()
                    .find(|p| p.gateway_url == info.gateway_url && p.username == trimmed_user)
            });

        let resolved_name = match payload
            .profile_name
            .as_deref()
            .map(str::trim)
            .filter(|name| !name.is_empty())
        {
            Some(custom) => security::validate_profile_name(custom)?,
            None => matched
                .map(|p| p.name.clone())
                .unwrap_or_else(|| state::default_profile_name(&info.gateway_url)),
        };

        let profile = SavedRouterProfile {
            id: requested_id
                .map(ToString::to_string)
                .or_else(|| matched.map(|p| p.id.clone()))
                .unwrap_or_default(),
            name: resolved_name,
            gateway_url: info.gateway_url.clone(),
            username: trimmed_user.to_string(),
            has_saved_password: true,
            last_connected_at: Some(current_epoch_ms()),
            login_path: validated_login_path,
            adapter_id: Some(resolved_adapter_id.to_string()),
        };
        let _ = state::upsert_saved_profile(&app, profile)?;
    }

    Ok(info)
}

/// Connects using the active saved profile metadata and password stored in the native OS keychain.
///
/// Security invariant: The password is read directly inside Rust and never returned to the WebView.
#[tauri::command]
pub async fn connect_saved_router(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<RouterInfo, RouterError> {
    let store = state::load_saved_profiles(&app)?;
    let profile = store
        .active_profile()
        .cloned()
        .ok_or_else(|| RouterError::KeychainError("No saved router profile found.".into()))?;

    let password =
        security::load_password(&profile.gateway_url, &profile.username)?.ok_or_else(|| {
            RouterError::KeychainError(
                "No saved password found in the OS credential manager.".into(),
            )
        })?;

    let (info, resolved_adapter_id) = establish_session(
        &state,
        &profile.gateway_url,
        &profile.username,
        &password,
        profile.login_path.as_deref(),
        profile.adapter_id.as_deref(),
    )
    .await?;
    let _ = state::touch_profile_last_connected(
        &app,
        &profile.id,
        current_epoch_ms(),
        Some(resolved_adapter_id),
    );
    Ok(info)
}

/// Connects using a specific saved profile ID from `profiles.json` and its OS keychain password.
///
/// Security invariant: The password is read directly inside Rust and never returned to the WebView.
#[tauri::command]
pub async fn connect_saved_profile(
    app: AppHandle,
    state: State<'_, AppState>,
    profile_id: String,
) -> Result<RouterInfo, RouterError> {
    let trimmed_id =
        validate_non_empty_id(&profile_id, "Profile identifier cannot be empty.", false)?;
    let store = state::load_saved_profiles(&app)?;
    let profile = store
        .find_by_id(trimmed_id)
        .cloned()
        .ok_or_else(|| RouterError::KeychainError("Saved router profile not found.".into()))?;

    let password =
        security::load_password(&profile.gateway_url, &profile.username)?.ok_or_else(|| {
            RouterError::KeychainError(
                "No saved password found in the OS credential manager for this profile.".into(),
            )
        })?;

    let (info, resolved_adapter_id) = establish_session(
        &state,
        &profile.gateway_url,
        &profile.username,
        &password,
        profile.login_path.as_deref(),
        profile.adapter_id.as_deref(),
    )
    .await?;
    let _ = state::touch_profile_last_connected(
        &app,
        &profile.id,
        current_epoch_ms(),
        Some(resolved_adapter_id),
    );
    Ok(info)
}

/// Performs a bounded best-effort logout on the router and clears the active session.
#[tauri::command]
pub async fn disconnect_router(state: State<'_, AppState>) -> Result<(), RouterError> {
    state.best_effort_logout(LOGOUT_TIMEOUT).await;
    Ok(())
}

/// Returns non-sensitive active saved profile metadata with a verified OS keychain password check.
///
/// Backwards-compatible wrapper over `profiles.json`. Never returns the saved password.
#[tauri::command]
pub async fn get_saved_profile(app: AppHandle) -> Result<Option<SavedProfile>, RouterError> {
    let Some(profile) = state::load_saved_profile(&app)? else {
        return Ok(None);
    };

    let has_saved_password =
        security::load_password(&profile.gateway_url, &profile.username)?.is_some();

    Ok(Some(SavedProfile {
        gateway_url: profile.gateway_url,
        username: profile.username,
        has_saved_password,
        login_path: profile.login_path,
        adapter_id: profile.adapter_id,
    }))
}

/// Returns all saved multi-router profiles with live OS keychain password presence flags.
///
/// Security invariant: Never returns saved passwords to the WebView.
#[tauri::command]
pub async fn get_saved_profiles(app: AppHandle) -> Result<SavedProfilesStore, RouterError> {
    let mut store = state::load_saved_profiles(&app)?;
    for profile in &mut store.profiles {
        profile.has_saved_password = matches!(
            security::load_password(&profile.gateway_url, &profile.username),
            Ok(Some(_))
        );
    }
    Ok(store)
}

/// Creates or updates a saved router profile in `profiles.json` and optionally saves or removes
/// its password in the native OS credential manager.
///
/// Security invariant: Never writes passwords to disk and never returns passwords to the WebView.
#[tauri::command]
pub async fn save_router_profile(
    app: AppHandle,
    payload: SaveRouterProfilePayload,
) -> Result<SavedRouterProfile, RouterError> {
    let validated_name = security::validate_profile_name(&payload.name)?;
    let validated_gateway =
        security::normalize_gateway_str(&security::validate_gateway_url(&payload.gateway_url)?);
    let trimmed_user = payload.username.trim();
    if trimmed_user.is_empty() || trimmed_user.chars().any(char::is_control) {
        return Err(RouterError::ValidationError(
            "Username cannot be empty or contain control characters.".into(),
        ));
    }
    let validated_login_path = security::validate_login_path(payload.login_path.as_deref())?;
    let validated_adapter_id = state::validate_optional_adapter_id(payload.adapter_id.as_deref())?;

    let existing_store = state::load_saved_profiles(&app)?;
    let requested_id = payload
        .id
        .as_deref()
        .map(str::trim)
        .unwrap_or_default()
        .to_string();

    let has_saved_password = if payload.save_password == Some(false) {
        let remaining_pairs: Vec<(&str, &str)> = existing_store
            .profiles
            .iter()
            .filter(|p| {
                if !requested_id.is_empty() {
                    p.id != requested_id
                } else {
                    !(p.gateway_url == validated_gateway && p.username == trimmed_user)
                }
            })
            .map(|p| (p.gateway_url.as_str(), p.username.as_str()))
            .collect();
        let _ = security::delete_profile_credentials_if_unused(
            &validated_gateway,
            trimmed_user,
            remaining_pairs,
        );
        false
    } else if let Some(password) = payload.password.as_deref().filter(|pw| !pw.is_empty()) {
        security::save_password(&validated_gateway, trimmed_user, password)?;
        true
    } else {
        matches!(
            security::load_password(&validated_gateway, trimmed_user),
            Ok(Some(_))
        )
    };

    let existing_profile = if !requested_id.is_empty() {
        existing_store.find_by_id(&requested_id)
    } else {
        existing_store
            .profiles
            .iter()
            .find(|p| p.gateway_url == validated_gateway && p.username == trimmed_user)
    };
    let existing_last_connected = existing_profile.and_then(|p| p.last_connected_at);
    let resolved_adapter_id = validated_adapter_id.or_else(|| {
        existing_profile
            .filter(|p| p.gateway_url == validated_gateway)
            .and_then(|p| p.adapter_id.clone())
    });

    let profile = SavedRouterProfile {
        id: requested_id,
        name: validated_name,
        gateway_url: validated_gateway,
        username: trimmed_user.to_string(),
        has_saved_password,
        last_connected_at: existing_last_connected,
        login_path: validated_login_path,
        adapter_id: resolved_adapter_id,
    };

    state::upsert_saved_profile(&app, profile)
}

/// Deletes a saved router profile by ID and cleans up its OS keychain password if unused
/// by any remaining profile.
#[tauri::command]
pub async fn delete_router_profile(app: AppHandle, profile_id: String) -> Result<(), RouterError> {
    let trimmed_id =
        validate_non_empty_id(&profile_id, "Profile identifier cannot be empty.", false)?;
    let removed = state::delete_saved_profile_by_id(&app, trimmed_id)?;
    if let Some(profile) = removed {
        let remaining_store = state::load_saved_profiles(&app).unwrap_or_default();
        let remaining_pairs: Vec<(&str, &str)> = remaining_store
            .profiles
            .iter()
            .map(|p| (p.gateway_url.as_str(), p.username.as_str()))
            .collect();
        let _ = security::delete_profile_credentials_if_unused(
            &profile.gateway_url,
            &profile.username,
            remaining_pairs,
        );
    }
    Ok(())
}

/// Deletes the active saved password from the native OS keychain (if unused by other profiles)
/// and removes the active profile entry.
#[tauri::command]
pub async fn clear_saved_profile(app: AppHandle) -> Result<(), RouterError> {
    let active = state::load_saved_profile(&app).ok().flatten();
    state::delete_saved_profile(&app)?;
    if let Some(profile) = active {
        let remaining_store = state::load_saved_profiles(&app).unwrap_or_default();
        let remaining_pairs: Vec<(&str, &str)> = remaining_store
            .profiles
            .iter()
            .map(|p| (p.gateway_url.as_str(), p.username.as_str()))
            .collect();
        let _ = security::delete_profile_credentials_if_unused(
            &profile.gateway_url,
            &profile.username,
            remaining_pairs,
        );
    }
    Ok(())
}

/// Fetches a batched dashboard snapshot (`info`, `status`, `devices`, `wifi`, `parental_controls`)
/// reusing the active session.
#[tauri::command]
pub async fn fetch_dashboard_state(
    state: State<'_, AppState>,
) -> Result<DashboardState, RouterError> {
    let adapter = state.active_adapter().await?;
    let info = state
        .cached_info()
        .await
        .ok_or(RouterError::SessionExpired)?;

    let devices = adapter.get_connected_devices().await?;
    let wifi = adapter.get_wifi_networks().await?;
    let parental_controls = match adapter.get_parental_controls().await {
        Ok(rules) => rules,
        Err(RouterError::UnsupportedPrivilege(_) | RouterError::UnsupportedFeature(_)) => {
            Vec::new()
        }
        Err(err) => return Err(err),
    };
    let raw_status = adapter.get_status().await?;
    let status = RouterStatus::from_devices(
        &devices,
        raw_status.uptime_seconds,
        raw_status.cpu_usage_percent,
        raw_status.memory_usage_percent,
        raw_status.last_synced_at,
    );

    Ok(DashboardState {
        info,
        status,
        devices,
        wifi,
        parental_controls,
    })
}

/// Validates and creates or updates a parental control / MAC blocking rule on the router.
#[tauri::command]
pub async fn save_parental_control(
    state: State<'_, AppState>,
    payload: ParentalControlPayload,
) -> Result<(), RouterError> {
    let validated = security::validate_parental_control_payload(&payload)?;
    let adapter = state.active_adapter().await?;
    adapter.save_parental_control(validated).await
}

/// Deletes an existing parental control / MAC blocking rule by router instance ID.
#[tauri::command]
pub async fn delete_parental_control(
    state: State<'_, AppState>,
    id: String,
) -> Result<(), RouterError> {
    let trimmed_id = validate_non_empty_id(
        &id,
        "Parental control rule identifier cannot be empty.",
        false,
    )?;
    let adapter = state.active_adapter().await?;
    adapter.delete_parental_control(trimmed_id).await
}

/// Reads per-SSID WLAN MAC filter policies (`disabled`/`ban`/`allow`) and rules.
#[tauri::command]
pub async fn get_wlan_mac_filter_state(
    state: State<'_, AppState>,
) -> Result<WlanMacFilterState, RouterError> {
    let adapter = state.active_adapter().await?;
    adapter.get_wlan_mac_filter_state().await
}

/// Updates the WLAN MAC filter policy mode for a single SSID.
#[tauri::command]
pub async fn set_wlan_mac_filter_policy(
    state: State<'_, AppState>,
    ssid_id: String,
    mode: WlanMacFilterMode,
) -> Result<(), RouterError> {
    let trimmed_ssid_id =
        validate_non_empty_id(&ssid_id, "Wi-Fi SSID identifier cannot be empty.", false)?;
    let adapter = state.active_adapter().await?;
    adapter
        .set_wlan_mac_filter_policy(trimmed_ssid_id, mode)
        .await
}

/// Validates and creates or updates a WLAN MAC filter rule on the router.
#[tauri::command]
pub async fn save_wlan_mac_filter_rule(
    state: State<'_, AppState>,
    payload: WlanMacFilterRulePayload,
) -> Result<(), RouterError> {
    let validated = security::validate_wlan_mac_filter_rule(&payload)?;
    let adapter = state.active_adapter().await?;
    adapter.save_wlan_mac_filter_rule(validated).await
}

/// Deletes a WLAN MAC filter rule by router instance ID (`_InstID`).
#[tauri::command]
pub async fn delete_wlan_mac_filter_rule(
    state: State<'_, AppState>,
    id: String,
) -> Result<(), RouterError> {
    let trimmed_id =
        validate_non_empty_id(&id, "MAC filter rule identifier cannot be empty.", true)?;
    let adapter = state.active_adapter().await?;
    adapter.delete_wlan_mac_filter_rule(trimmed_id).await
}

/// Lists NAT port forwarding rules configured on the router (requires superadmin `adminpldt` on ZTE F670L).
#[tauri::command]
pub async fn get_port_forwarding_rules(
    state: State<'_, AppState>,
) -> Result<Vec<PortForwardingRule>, RouterError> {
    let adapter = state.active_adapter().await?;
    adapter.get_port_forwarding_rules().await
}

/// Validates and creates (`id: None`) or updates (`id: Some(...)`) a NAT port forwarding rule.
#[tauri::command]
pub async fn save_port_forwarding_rule(
    state: State<'_, AppState>,
    payload: PortForwardingPayload,
) -> Result<(), RouterError> {
    let validated = security::validate_port_forwarding_payload(&payload)?;
    let adapter = state.active_adapter().await?;
    adapter.save_port_forwarding_rule(validated).await
}

/// Deletes an existing NAT port forwarding rule by router instance ID (`_InstID`).
#[tauri::command]
pub async fn delete_port_forwarding_rule(
    state: State<'_, AppState>,
    id: String,
) -> Result<(), RouterError> {
    let validated_id = security::validate_port_forwarding_rule_id(&id)?;
    let adapter = state.active_adapter().await?;
    adapter.delete_port_forwarding_rule(&validated_id).await
}

/// Reads LAN IPv4 DHCP server pool configuration and static IP reservations.
#[tauri::command]
pub async fn get_dhcp_state(state: State<'_, AppState>) -> Result<DhcpState, RouterError> {
    let adapter = state.active_adapter().await?;
    adapter.get_dhcp_state().await
}

/// Validates and creates (`id: None`) or updates (`id: Some(...)`) a static DHCP IP reservation.
#[tauri::command]
pub async fn save_dhcp_static_lease(
    state: State<'_, AppState>,
    payload: DhcpStaticLeasePayload,
) -> Result<(), RouterError> {
    let validated = security::validate_dhcp_static_lease_payload(&payload)?;
    let adapter = state.active_adapter().await?;
    adapter.save_dhcp_static_lease(validated).await
}

/// Deletes an existing static DHCP IP reservation by router instance ID (`_InstID`).
#[tauri::command]
pub async fn delete_dhcp_static_lease(
    state: State<'_, AppState>,
    id: String,
) -> Result<(), RouterError> {
    let validated_id = security::validate_dhcp_static_lease_id(&id)?;
    let adapter = state.active_adapter().await?;
    adapter.delete_dhcp_static_lease(&validated_id).await
}

/// Reads per-band Wi-Fi RF channel, channel width, and transmit power settings.
#[tauri::command]
pub async fn get_wifi_rf_configs(
    state: State<'_, AppState>,
) -> Result<Vec<WifiRadioRfConfig>, RouterError> {
    let adapter = state.active_adapter().await?;
    adapter.get_wifi_rf_configs().await
}

/// Validates and updates a Wi-Fi radio's channel, bandwidth, and transmit power settings.
#[tauri::command]
pub async fn update_wifi_rf_config(
    state: State<'_, AppState>,
    payload: WifiRadioRfPayload,
) -> Result<(), RouterError> {
    let validated = security::validate_wifi_rf_payload(&payload)?;
    let adapter = state.active_adapter().await?;
    adapter.update_wifi_rf_config(validated).await
}

/// Reads aggregated DMZ, Firewall/Anti-DoS, and UPnP IGD configuration.
#[tauri::command]
pub async fn get_router_security_state(
    state: State<'_, AppState>,
) -> Result<RouterSecurityState, RouterError> {
    let adapter = state.active_adapter().await?;
    adapter.get_router_security_state().await
}

/// Validates and updates the router's IPv4 DMZ host configuration.
#[tauri::command]
pub async fn update_dmz_config(
    state: State<'_, AppState>,
    payload: DmzPayload,
) -> Result<(), RouterError> {
    let validated = security::validate_dmz_payload(&payload)?;
    let adapter = state.active_adapter().await?;
    adapter.update_dmz_config(validated).await
}

/// Validates and updates the router's Firewall level and Anti-DoS protection settings.
#[tauri::command]
pub async fn update_firewall_config(
    state: State<'_, AppState>,
    payload: FirewallConfigPayload,
) -> Result<(), RouterError> {
    let validated = security::validate_firewall_config_payload(&payload)?;
    let adapter = state.active_adapter().await?;
    adapter.update_firewall_config(validated).await
}

/// Validates and updates the router's UPnP IGD service configuration.
#[tauri::command]
pub async fn update_upnp_config(
    state: State<'_, AppState>,
    payload: UpnpConfigPayload,
) -> Result<(), RouterError> {
    let validated = security::validate_upnp_config_payload(&payload)?;
    let adapter = state.active_adapter().await?;
    adapter.update_upnp_config(validated).await
}

/// Reads the router's global URL filtering policy and configured URL filter rules.
#[tauri::command]
pub async fn get_url_filter_state(
    state: State<'_, AppState>,
) -> Result<UrlFilterState, RouterError> {
    let adapter = state.active_adapter().await?;
    adapter.get_url_filter_state().await
}

/// Updates the router's global URL filter enable state and blacklist/whitelist mode.
#[tauri::command]
pub async fn set_url_filter_policy(
    state: State<'_, AppState>,
    payload: UrlFilterPolicyPayload,
) -> Result<(), RouterError> {
    let adapter = state.active_adapter().await?;
    adapter.set_url_filter_policy(payload).await
}

/// Validates and creates (`id: None`) or updates (`id: Some(...)`) a URL filter rule.
#[tauri::command]
pub async fn save_url_filter_rule(
    state: State<'_, AppState>,
    payload: UrlFilterRulePayload,
) -> Result<(), RouterError> {
    let validated = security::validate_url_filter_rule_payload(&payload)?;
    let adapter = state.active_adapter().await?;
    adapter.save_url_filter_rule(validated).await
}

/// Deletes an existing URL filter rule by router instance ID (`_InstID`).
#[tauri::command]
pub async fn delete_url_filter_rule(
    state: State<'_, AppState>,
    id: String,
) -> Result<(), RouterError> {
    let validated_id = security::validate_url_filter_rule_id(&id)?;
    let adapter = state.active_adapter().await?;
    adapter.delete_url_filter_rule(&validated_id).await
}

/// Runs a ping or traceroute diagnostic directly on the router.
#[tauri::command]
pub async fn run_router_diagnostic(
    state: State<'_, AppState>,
    request: RouterDiagnosticRequest,
) -> Result<RouterDiagnosticResult, RouterError> {
    let validated = security::validate_router_diagnostic_request(&request)?;
    let adapter = state.active_adapter().await?;
    adapter.run_router_diagnostic(validated).await
}

/// Reads a bounded, sanitized snapshot of the router's internal syslog.
#[tauri::command]
pub async fn get_router_logs(state: State<'_, AppState>) -> Result<RouterLogState, RouterError> {
    let adapter = state.active_adapter().await?;
    adapter.get_router_logs().await
}

/// Reads the router's Dynamic DNS configuration without returning any plaintext password.
#[tauri::command]
pub async fn get_ddns_config(state: State<'_, AppState>) -> Result<DdnsConfig, RouterError> {
    let adapter = state.active_adapter().await?;
    adapter.get_ddns_config().await
}

/// Validates and updates the router's Dynamic DNS client configuration.
#[tauri::command]
pub async fn update_ddns_config(
    state: State<'_, AppState>,
    payload: DdnsUpdatePayload,
) -> Result<(), RouterError> {
    let validated = security::validate_ddns_update_payload(&payload)?;
    let adapter = state.active_adapter().await?;
    adapter.update_ddns_config(validated).await
}

/// Validates a Wi-Fi SSID/password update (including optional VAP isolation and max clients)
/// and applies it through the active router adapter.
#[tauri::command]
pub async fn update_wifi_network(
    state: State<'_, AppState>,
    payload: WifiUpdatePayload,
) -> Result<(), RouterError> {
    let validated = security::validate_wifi_update(&payload)?;
    let adapter = state.active_adapter().await?;
    adapter.update_wifi_network(validated).await
}

/// Reads physical Wi-Fi radio states and advanced toggles (Band Steering, Isolation, WPS, Schedule).
#[tauri::command]
pub async fn get_wifi_advanced_settings(
    state: State<'_, AppState>,
) -> Result<WifiAdvancedSettings, RouterError> {
    let adapter = state.active_adapter().await?;
    adapter.get_wifi_advanced_settings().await
}

/// Enables or disables a physical Wi-Fi radio (`DEV.WIFI.RD1` / `DEV.WIFI.RD2`).
#[tauri::command]
pub async fn set_wifi_radio_enabled(
    state: State<'_, AppState>,
    radio_id: String,
    enabled: bool,
) -> Result<(), RouterError> {
    let trimmed_radio_id =
        validate_non_empty_id(&radio_id, "Wi-Fi radio identifier cannot be empty.", false)?;
    let adapter = state.active_adapter().await?;
    adapter
        .set_wifi_radio_enabled(trimmed_radio_id, enabled)
        .await
}

/// Validates and updates the router's Wi-Fi radio sleep/timer schedule (`HH:MM` 24-hour clock).
#[tauri::command]
pub async fn set_wifi_radio_schedule(
    state: State<'_, AppState>,
    schedule: WifiRadioSchedule,
) -> Result<(), RouterError> {
    let validated = validate_wifi_radio_schedule_input(&schedule)?;
    let adapter = state.active_adapter().await?;
    adapter.set_wifi_radio_schedule(validated).await
}

/// Enables or disables Wi-Fi Band Steering / primary SSID sync.
#[tauri::command]
pub async fn set_band_steering_enabled(
    state: State<'_, AppState>,
    enabled: bool,
) -> Result<(), RouterError> {
    let adapter = state.active_adapter().await?;
    adapter.set_band_steering_enabled(enabled).await
}

/// Validates and updates Band Steering tuning parameters (enablement, load balancing, RSSI limits).
#[tauri::command]
pub async fn update_band_steering_config(
    state: State<'_, AppState>,
    config: BandSteeringConfig,
) -> Result<(), RouterError> {
    let validated = validate_band_steering_config_input(&config)?;
    let adapter = state.active_adapter().await?;
    adapter.update_band_steering_config(validated).await
}

/// Enables or disables client isolation across all SSIDs.
#[tauri::command]
pub async fn set_isolate_all_ssid(
    state: State<'_, AppState>,
    enabled: bool,
) -> Result<(), RouterError> {
    let adapter = state.active_adapter().await?;
    adapter.set_isolate_all_ssid(enabled).await
}

/// Enables or disables WPS across Wi-Fi radios.
#[tauri::command]
pub async fn set_wps_enabled(state: State<'_, AppState>, enabled: bool) -> Result<(), RouterError> {
    let adapter = state.active_adapter().await?;
    adapter.set_wps_enabled(enabled).await
}

/// Triggers an automatic Wi-Fi channel refresh scan on the router.
#[tauri::command]
pub async fn trigger_channel_refresh(state: State<'_, AppState>) -> Result<(), RouterError> {
    let adapter = state.active_adapter().await?;
    adapter.trigger_channel_refresh().await
}

/// Scans neighboring Wi-Fi access points on the requested frequency band (`2.4G` or `5G`).
#[tauri::command]
pub async fn scan_surrounding_wifi(
    state: State<'_, AppState>,
    band: WifiBand,
) -> Result<Vec<NearbyWifiNetwork>, RouterError> {
    let adapter = state.active_adapter().await?;
    adapter.scan_surrounding_wifi(band).await
}

/// Reads WAN uplink status and physical LAN Ethernet port telemetry (`LAN1`–`LAN4`).
#[tauri::command]
pub async fn get_network_telemetry(
    state: State<'_, AppState>,
) -> Result<NetworkTelemetry, RouterError> {
    let adapter = state.active_adapter().await?;
    adapter.get_network_telemetry().await
}

/// Reads Fiber / GPON optical transceiver telemetry (requires superadmin `adminpldt` on ZTE F670L).
#[tauri::command]
pub async fn get_pon_optical_info(
    state: State<'_, AppState>,
) -> Result<PonOpticalInfo, RouterError> {
    let adapter = state.active_adapter().await?;
    adapter.get_pon_optical_info().await
}

/// Validates and updates the active router admin password.
///
/// If a saved OS keychain entry exists for the active gateway and username,
/// updates the stored password in the native OS keychain automatically.
///
/// Security invariant: Never logs or returns passwords to the WebView.
#[tauri::command]
pub async fn change_admin_password(
    app: AppHandle,
    state: State<'_, AppState>,
    payload: AdminPasswordPayload,
) -> Result<(), RouterError> {
    security::validate_admin_password_change(&payload)?;

    let adapter = state.active_adapter().await?;
    let new_password = payload.new_password.clone();
    adapter.change_admin_password(payload).await?;

    if let Some(meta) = state.active_metadata().await {
        let store = state::load_saved_profiles(&app).unwrap_or_default();
        let has_matching_profile = store.profiles.iter().any(|profile| {
            profile.gateway_url == meta.gateway_url
                && profile.username == meta.username
                && profile.has_saved_password
        });
        let has_saved_entry = matches!(
            security::load_password(&meta.gateway_url, &meta.username),
            Ok(Some(_))
        );
        if has_matching_profile || has_saved_entry {
            security::save_password(&meta.gateway_url, &meta.username, &new_password).map_err(
                |_| {
                    RouterError::KeychainError(
                        "Router admin password was updated, but the saved password in the OS credential manager could not be updated. Forget and re-save your credentials.".into(),
                    )
                },
            )?;
        }
    }

    Ok(())
}

/// Enables or disables hiding the main window to the system tray on close.
#[tauri::command]
pub fn set_minimize_to_tray(
    tray_state: State<'_, TrayState>,
    enabled: bool,
) -> Result<(), RouterError> {
    tray_state.set_minimize_to_tray(enabled);
    Ok(())
}

/// Updates the system tray tooltip and status menu item text.
#[tauri::command]
pub fn update_tray_status(
    app: AppHandle,
    tray_state: State<'_, TrayState>,
    label: String,
) -> Result<(), RouterError> {
    tray_state.update_status(&app, &label);
    Ok(())
}

/// Returns native OS desktop notification availability and permission status.
#[tauri::command]
pub fn get_native_notification_status(app: AppHandle) -> Result<NotificationStatus, RouterError> {
    Ok(notifications::get_native_notification_status(&app))
}

/// Sanitizes, rate-limits, and sends a native OS desktop toast notification.
///
/// Returns `true` when dispatched, or `false` when suppressed by the 2-second burst cooldown.
#[tauri::command]
pub fn send_native_notification(
    app: AppHandle,
    notification_state: State<'_, NotificationState>,
    title: String,
    body: String,
) -> Result<bool, RouterError> {
    notifications::send_native_notification(&app, &notification_state, &title, &body)
}

/// Returns whether ZedDeck is registered to launch automatically at OS login.
#[tauri::command]
pub fn get_autostart_enabled(app: AppHandle) -> Result<bool, RouterError> {
    app.autolaunch().is_enabled().map_err(|_| {
        RouterError::HttpError(
            "Could not read launch-at-login status from the operating system.".into(),
        )
    })
}

/// Enables or disables automatic launch of ZedDeck (minimized to tray) at OS login.
#[tauri::command]
pub fn set_autostart_enabled(app: AppHandle, enabled: bool) -> Result<bool, RouterError> {
    let manager = app.autolaunch();
    let result = if enabled {
        manager.enable()
    } else {
        manager.disable()
    };
    result.map_err(|_| {
        RouterError::HttpError(
            "Could not update launch-at-login preference in the operating system.".into(),
        )
    })?;
    Ok(manager.is_enabled().unwrap_or(enabled))
}

/// Checks GitHub Releases for a newer signed ZedDeck release (strictly user-triggered or opt-in).
#[tauri::command]
pub async fn check_for_app_update(app: AppHandle) -> Result<AppUpdateStatus, RouterError> {
    updater::check_for_app_update(&app).await
}

/// Downloads, cryptographically verifies, installs a signed ZedDeck update, logs out of the
/// active router cleanly, and restarts the application.
#[tauri::command]
pub async fn install_app_update(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<(), RouterError> {
    updater::install_app_update(&app, &state).await
}

/// Sends a local Wake-on-LAN UDP magic packet (`:9`) to a validated MAC address on the LAN.
#[tauri::command]
pub async fn send_wake_on_lan(
    mac_address: String,
    broadcast_ip: Option<String>,
) -> Result<WakeOnLanResult, RouterError> {
    wol::send_magic_packet(&mac_address, broadcast_ip.as_deref()).await
}

/// Runs a read-only local host network diagnostic (`ping`, `dnsLookup`, `traceroute`, `gatewayLatency`).
#[tauri::command]
pub async fn run_local_diagnostic(
    request: DiagnosticRequest,
) -> Result<DiagnosticResult, RouterError> {
    diagnostics::run_local_diagnostic(request).await
}

/// Opens one of the strictly allowlisted ZedDeck project links in the host OS default browser.
#[tauri::command]
pub fn open_project_link(app: AppHandle, target: ProjectLink) -> Result<(), RouterError> {
    app.opener()
        .open_url(target.url(), None::<&str>)
        .map_err(|_| {
            RouterError::HttpError(
                "Could not open the external link in your default browser.".into(),
            )
        })
}

/// Sends a reboot command to the router and clears the in-memory session on success.
#[tauri::command]
pub async fn reboot_router(state: State<'_, AppState>) -> Result<(), RouterError> {
    let adapter = state.active_adapter().await?;
    adapter.reboot().await?;
    state.clear_session().await;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn connect_payload_debug_redacts_password() {
        let payload = ConnectRouterPayload {
            gateway: "https://192.168.1.1".into(),
            username: "admin".into(),
            password: "SuperSecretRouterPassword!99".into(),
            save: true,
            profile_id: Some("profile-abc123".into()),
            profile_name: Some("Home Fiber".into()),
            login_path: Some("/PLDTadminLogin".into()),
            adapter_id: Some("zte_lua_v9".into()),
        };

        let debug_str = format!("{payload:?}");
        assert!(debug_str.contains("https://192.168.1.1"));
        assert!(debug_str.contains("admin"));
        assert!(debug_str.contains("/PLDTadminLogin"));
        assert!(debug_str.contains("zte_lua_v9"));
        assert!(debug_str.contains("[REDACTED]"));
        assert!(!debug_str.contains("SuperSecretRouterPassword!99"));
    }

    #[test]
    fn connect_payload_deserializes_camel_case_with_optional_profile_fields() {
        let legacy_json = r#"{"gateway":"https://192.168.1.1","username":"admin","password":"secret","save":false}"#;
        let legacy: ConnectRouterPayload = serde_json::from_str(legacy_json)
            .expect("legacy ConnectRouterPayload should deserialize");
        assert_eq!(legacy.gateway, "https://192.168.1.1");
        assert_eq!(legacy.username, "admin");
        assert!(!legacy.save);
        assert_eq!(legacy.profile_id, None);
        assert_eq!(legacy.profile_name, None);
        assert_eq!(legacy.login_path, None);
        assert_eq!(legacy.adapter_id, None);

        let extended_json = r#"{"gateway":"https://192.168.1.1","username":"admin","password":"secret","save":true,"profileId":"profile-1","profileName":"Office","loginPath":"/PLDTadminLogin","adapterId":"zte_lua_v9"}"#;
        let extended: ConnectRouterPayload = serde_json::from_str(extended_json)
            .expect("extended ConnectRouterPayload should deserialize");
        assert_eq!(extended.profile_id.as_deref(), Some("profile-1"));
        assert_eq!(extended.profile_name.as_deref(), Some("Office"));
        assert_eq!(extended.login_path.as_deref(), Some("/PLDTadminLogin"));
        assert_eq!(extended.adapter_id.as_deref(), Some("zte_lua_v9"));
    }

    #[test]
    fn save_router_profile_payload_debug_redacts_password() {
        let payload = SaveRouterProfilePayload {
            id: Some("profile-1".into()),
            name: "Home Router".into(),
            gateway_url: "https://192.168.1.1".into(),
            username: "admin".into(),
            password: Some("UltraSecretKeychainPass!42".into()),
            save_password: Some(true),
            login_path: Some("/fh".into()),
            adapter_id: Some("zte_lua_v9".into()),
        };
        let debug_str = format!("{payload:?}");
        assert!(debug_str.contains("Home Router"));
        assert!(debug_str.contains("/fh"));
        assert!(debug_str.contains("zte_lua_v9"));
        assert!(debug_str.contains("[REDACTED]"));
        assert!(!debug_str.contains("UltraSecretKeychainPass!42"));

        let json = r#"{"name":"Home Router","gatewayUrl":"https://192.168.1.1","username":"admin","loginPath":"/PLDTadminLogin","adapterId":"zte_lua_v9"}"#;
        let parsed: SaveRouterProfilePayload = serde_json::from_str(json)
            .expect("SaveRouterProfilePayload with loginPath and adapterId should deserialize");
        assert_eq!(parsed.login_path.as_deref(), Some("/PLDTadminLogin"));
        assert_eq!(parsed.adapter_id.as_deref(), Some("zte_lua_v9"));
    }

    #[tokio::test]
    async fn establish_session_rejects_public_gateway_empty_username_and_bad_login_path() {
        let state = AppState::new();

        let bad_gw =
            establish_session(&state, "https://8.8.8.8", "admin", "password", None, None).await;
        assert!(matches!(bad_gw, Err(RouterError::InvalidGateway(_))));

        let bad_user =
            establish_session(&state, "https://192.168.1.1", "   ", "password", None, None).await;
        assert!(matches!(bad_user, Err(RouterError::ValidationError(_))));

        let bad_login_path = establish_session(
            &state,
            "https://192.168.1.1",
            "admin",
            "password",
            Some("/../etc"),
            None,
        )
        .await;
        assert!(matches!(
            bad_login_path,
            Err(RouterError::ValidationError(_))
        ));

        let unsupported_adapter = establish_session(
            &state,
            "https://192.168.1.1",
            "admin",
            "password",
            None,
            Some("unknown_vendor_v1"),
        )
        .await;
        assert!(matches!(
            unsupported_adapter,
            Err(RouterError::UnsupportedRouter(_))
        ));
    }

    #[test]
    fn validate_non_empty_id_rejects_blank_control_and_sentinel_values() {
        assert_eq!(
            validate_non_empty_id(" IGD.PCTRL1 ", "empty", false).unwrap(),
            "IGD.PCTRL1"
        );
        assert_eq!(
            validate_non_empty_id(" DEV.ACL3 ", "empty", true).unwrap(),
            "DEV.ACL3"
        );
        assert!(matches!(
            validate_non_empty_id("", "empty", false),
            Err(RouterError::ValidationError(_))
        ));
        assert!(matches!(
            validate_non_empty_id("   ", "empty", false),
            Err(RouterError::ValidationError(_))
        ));
        assert!(matches!(
            validate_non_empty_id("DEV\nACL1", "empty", true),
            Err(RouterError::ValidationError(_))
        ));
        assert!(matches!(
            validate_non_empty_id("-1", "empty", true),
            Err(RouterError::ValidationError(_))
        ));
    }

    #[test]
    fn validate_wifi_radio_schedule_accepts_overnight_and_rejects_equal_when_enabled() {
        let valid = validate_wifi_radio_schedule_input(&WifiRadioSchedule {
            enabled: true,
            start_time: "23:00".into(),
            end_time: "06:30".into(),
        })
        .expect("overnight schedule should pass");
        assert_eq!(valid.start_time, "23:00");
        assert_eq!(valid.end_time, "06:30");

        let equal_disabled = validate_wifi_radio_schedule_input(&WifiRadioSchedule {
            enabled: false,
            start_time: "00:00".into(),
            end_time: "00:00".into(),
        });
        assert!(equal_disabled.is_ok());

        let equal_enabled = validate_wifi_radio_schedule_input(&WifiRadioSchedule {
            enabled: true,
            start_time: "08:00".into(),
            end_time: "08:00".into(),
        });
        assert!(matches!(
            equal_enabled,
            Err(RouterError::ValidationError(_))
        ));

        let bad_clock = validate_wifi_radio_schedule_input(&WifiRadioSchedule {
            enabled: true,
            start_time: "25:00".into(),
            end_time: "06:00".into(),
        });
        assert!(matches!(bad_clock, Err(RouterError::ValidationError(_))));
    }

    #[test]
    fn validate_band_steering_config_enforces_rssi_bounds() {
        let valid = validate_band_steering_config_input(&BandSteeringConfig {
            enabled: true,
            load_balance_enabled: true,
            rssi_limit_24g: -70,
            rssi_limit_5g: -78,
        });
        assert!(valid.is_ok());

        let too_low = validate_band_steering_config_input(&BandSteeringConfig {
            enabled: true,
            load_balance_enabled: false,
            rssi_limit_24g: -96,
            rssi_limit_5g: -75,
        });
        assert!(matches!(too_low, Err(RouterError::ValidationError(_))));

        let too_high = validate_band_steering_config_input(&BandSteeringConfig {
            enabled: true,
            load_balance_enabled: false,
            rssi_limit_24g: -75,
            rssi_limit_5g: -29,
        });
        assert!(matches!(too_high, Err(RouterError::ValidationError(_))));
    }

    #[test]
    fn project_link_maps_only_to_allowlisted_https_urls() {
        assert_eq!(
            ProjectLink::GitHub.url(),
            "https://github.com/nmrisrl11/zeddeck"
        );
        assert_eq!(
            ProjectLink::Support.url(),
            "https://buymeacoffee.com/nmrisrl11"
        );
    }

    #[test]
    fn project_link_deserializes_allowlisted_variants_and_rejects_arbitrary_urls() {
        let github: ProjectLink =
            serde_json::from_str(r#""github""#).expect("github variant should deserialize");
        assert_eq!(github, ProjectLink::GitHub);

        let support: ProjectLink =
            serde_json::from_str(r#""support""#).expect("support variant should deserialize");
        assert_eq!(support, ProjectLink::Support);

        assert!(serde_json::from_str::<ProjectLink>(r#""https://example.com""#).is_err());
        assert!(serde_json::from_str::<ProjectLink>(r#""git-hub""#).is_err());
        assert!(serde_json::from_str::<ProjectLink>(r#""""#).is_err());
    }
}
