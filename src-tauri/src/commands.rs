use std::fmt;
use std::sync::Arc;
use std::time::Duration;

use serde::Deserialize;
use tauri::{AppHandle, State};

use crate::adapters::RouterAdapter;
use crate::adapters::zte_f670l::ZteF670lAdapter;
use crate::error::RouterError;
use crate::models::{
    DashboardState, ParentalControlPayload, ParentalControlRule, RouterInfo, RouterStatus,
    SavedProfile, WifiUpdatePayload,
};
use crate::security;
use crate::state::{self, AppState};

const LOGOUT_TIMEOUT: Duration = Duration::from_secs(2);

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
    let profile = state::load_saved_profile(&app)?.ok_or_else(|| {
        RouterError::KeychainError("No saved router profile found.".into())
    })?;

    let password = security::load_password(&profile.gateway_url, &profile.username)?.ok_or_else(
        || {
            RouterError::KeychainError(
                "No saved password found in the OS credential manager.".into(),
            )
        },
    )?;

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

fn validate_parental_rule_id(id: &str) -> Result<&str, RouterError> {
    let trimmed = id.trim();
    if trimmed.is_empty() {
        return Err(RouterError::ValidationError(
            "Parental control rule identifier cannot be empty.".into(),
        ));
    }
    Ok(trimmed)
}

/// Deletes an existing parental control / MAC blocking rule by router instance ID.
#[tauri::command]
pub async fn delete_parental_control(
    state: State<'_, AppState>,
    id: String,
) -> Result<(), RouterError> {
    let trimmed_id = validate_parental_rule_id(&id)?;
    let adapter = state.active_adapter().await?;
    adapter.delete_parental_control(trimmed_id).await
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
    fn validate_parental_rule_id_rejects_blank_values() {
        assert_eq!(validate_parental_rule_id(" IGD.PCTRL1 ").unwrap(), "IGD.PCTRL1");
        assert!(matches!(
            validate_parental_rule_id(""),
            Err(RouterError::ValidationError(_))
        ));
        assert!(matches!(
            validate_parental_rule_id("   "),
            Err(RouterError::ValidationError(_))
        ));
    }
}
