use std::fmt;
use std::sync::Arc;
use std::time::Duration;

use serde::Deserialize;
use tauri::{AppHandle, State};
use tauri_plugin_opener::OpenerExt;

use crate::adapters::RouterAdapter;
use crate::adapters::zte_f670l::ZteF670lAdapter;
use crate::error::RouterError;
use crate::models::{
    AdminPasswordPayload, DashboardState, NearbyWifiNetwork, NetworkTelemetry,
    ParentalControlPayload, ParentalControlRule, RouterInfo, RouterStatus, SavedProfile,
    WifiAdvancedSettings, WifiBand, WifiUpdatePayload, WlanMacFilterMode, WlanMacFilterRulePayload,
    WlanMacFilterState,
};
use crate::security;
use crate::state::{self, AppState};
use crate::tray::TrayState;

const LOGOUT_TIMEOUT: Duration = Duration::from_secs(2);
const PROJECT_GITHUB_URL: &str = "https://github.com/nmrisrl11/zeddeck";
const PROJECT_SUPPORT_URL: &str = "https://buymeacoffee.com/nmrisrl11";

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
}

impl fmt::Debug for ConnectRouterPayload {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("ConnectRouterPayload")
            .field("gateway", &self.gateway)
            .field("username", &self.username)
            .field("password", &"[REDACTED]")
            .field("save", &self.save)
            .finish()
    }
}

/// Shared session-establishment flow used by both manual and saved-credential login.
///
/// Validates the LAN gateway and username, logs out any prior active session cleanly,
/// authenticates a fresh `ZteF670lAdapter`, and stores the active session in `AppState`.
async fn establish_session(
    state: &AppState,
    gateway: &str,
    username: &str,
    password: &str,
) -> Result<RouterInfo, RouterError> {
    let validated_gateway = security::validate_gateway_url(gateway)?;
    let normalized_gateway = security::normalize_gateway_str(&validated_gateway);

    let trimmed_user = username.trim();
    if trimmed_user.is_empty() {
        return Err(RouterError::ValidationError(
            "Username cannot be empty.".into(),
        ));
    }

    // Release any prior admin session slot cleanly before starting a new session.
    state.best_effort_logout(LOGOUT_TIMEOUT).await;

    let adapter: Arc<dyn RouterAdapter> = Arc::new(ZteF670lAdapter::new(&normalized_gateway)?);
    let info = adapter
        .login(&normalized_gateway, trimmed_user, password)
        .await?;

    state
        .set_session(
            adapter,
            info.clone(),
            normalized_gateway,
            trimmed_user.to_string(),
        )
        .await;

    Ok(info)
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

/// Connects to a local ZTE F670L router using user-supplied credentials.
///
/// When `payload.save` is `true`, persists the password strictly in the native OS
/// keychain via `keyring` and writes only non-sensitive metadata to `profile.json`.
#[tauri::command]
pub async fn connect_router(
    app: AppHandle,
    state: State<'_, AppState>,
    payload: ConnectRouterPayload,
) -> Result<RouterInfo, RouterError> {
    let info = establish_session(
        &state,
        &payload.gateway,
        &payload.username,
        &payload.password,
    )
    .await?;

    if payload.save {
        let trimmed_user = payload.username.trim();
        security::save_password(&info.gateway_url, trimmed_user, &payload.password)?;
        let profile = SavedProfile {
            gateway_url: info.gateway_url.clone(),
            username: trimmed_user.to_string(),
            has_saved_password: true,
        };
        state::save_saved_profile(&app, &profile)?;
    }

    Ok(info)
}

/// Connects using the saved profile metadata and password stored in the native OS keychain.
///
/// Security invariant: The password is read directly inside Rust and never returned to the WebView.
#[tauri::command]
pub async fn connect_saved_router(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<RouterInfo, RouterError> {
    let profile = state::load_saved_profile(&app)?
        .ok_or_else(|| RouterError::KeychainError("No saved router profile found.".into()))?;

    let password =
        security::load_password(&profile.gateway_url, &profile.username)?.ok_or_else(|| {
            RouterError::KeychainError(
                "No saved password found in the OS credential manager.".into(),
            )
        })?;

    establish_session(&state, &profile.gateway_url, &profile.username, &password).await
}

/// Performs a bounded best-effort logout on the router and clears the active session.
#[tauri::command]
pub async fn disconnect_router(state: State<'_, AppState>) -> Result<(), RouterError> {
    state.best_effort_logout(LOGOUT_TIMEOUT).await;
    Ok(())
}

/// Returns non-sensitive saved profile metadata with a verified OS keychain password check.
///
/// Security invariant: Never returns the saved password to the WebView.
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
    }))
}

/// Deletes the saved password from the native OS keychain (best-effort) and removes `profile.json`.
#[tauri::command]
pub async fn clear_saved_profile(app: AppHandle) -> Result<(), RouterError> {
    if let Ok(Some(profile)) = state::load_saved_profile(&app) {
        let _ = security::delete_password(&profile.gateway_url, &profile.username);
    }
    state::delete_saved_profile(&app)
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
        Err(RouterError::UnsupportedPrivilege(_)) => Vec::new(),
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

/// Lists MAC-based parental control / internet access rules configured on the router.
#[tauri::command]
pub async fn get_parental_controls(
    state: State<'_, AppState>,
) -> Result<Vec<ParentalControlRule>, RouterError> {
    let adapter = state.active_adapter().await?;
    adapter.get_parental_controls().await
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

/// Validates a Wi-Fi SSID/password update and applies it through the active router adapter.
#[tauri::command]
pub async fn update_wifi_network(
    state: State<'_, AppState>,
    payload: WifiUpdatePayload,
) -> Result<(), RouterError> {
    let validated = security::validate_wifi_update(&payload)?;
    let adapter = state.active_adapter().await?;
    adapter.update_wifi_network(validated).await
}

/// Reads physical Wi-Fi radio states and advanced toggles (Band Steering, Isolation, WPS).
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

/// Enables or disables Wi-Fi Band Steering / primary SSID sync.
#[tauri::command]
pub async fn set_band_steering_enabled(
    state: State<'_, AppState>,
    enabled: bool,
) -> Result<(), RouterError> {
    let adapter = state.active_adapter().await?;
    adapter.set_band_steering_enabled(enabled).await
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

    if let Some(meta) = state.active_metadata().await
        && let Ok(Some(profile)) = state::load_saved_profile(&app)
        && profile.gateway_url == meta.gateway_url
        && profile.username == meta.username
    {
        let has_saved_entry = matches!(
            security::load_password(&profile.gateway_url, &profile.username),
            Ok(Some(_))
        );
        if profile.has_saved_password || has_saved_entry {
            security::save_password(&profile.gateway_url, &profile.username, &new_password)
                .map_err(|_| {
                    RouterError::KeychainError(
                        "Router admin password was updated, but the saved password in the OS credential manager could not be updated. Forget and re-save your credentials.".into(),
                    )
                })?;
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
        };

        let debug_str = format!("{payload:?}");
        assert!(debug_str.contains("https://192.168.1.1"));
        assert!(debug_str.contains("admin"));
        assert!(debug_str.contains("[REDACTED]"));
        assert!(!debug_str.contains("SuperSecretRouterPassword!99"));
    }

    #[test]
    fn connect_payload_deserializes_camel_case() {
        let json = r#"{"gateway":"https://192.168.1.1","username":"admin","password":"secret","save":false}"#;
        let payload: ConnectRouterPayload =
            serde_json::from_str(json).expect("ConnectRouterPayload should deserialize");
        assert_eq!(payload.gateway, "https://192.168.1.1");
        assert_eq!(payload.username, "admin");
        assert!(!payload.save);
    }

    #[tokio::test]
    async fn establish_session_rejects_public_gateway_and_empty_username() {
        let state = AppState::new();

        let bad_gw = establish_session(&state, "https://8.8.8.8", "admin", "password").await;
        assert!(matches!(bad_gw, Err(RouterError::InvalidGateway(_))));

        let bad_user = establish_session(&state, "https://192.168.1.1", "   ", "password").await;
        assert!(matches!(bad_user, Err(RouterError::ValidationError(_))));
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
