use std::time::Duration;

use serde::{Deserialize, Serialize};
use tauri::AppHandle;
use tauri_plugin_updater::{Error as UpdaterError, Updater, UpdaterExt};
use url::Url;

use crate::error::RouterError;
use crate::state::AppState;

/// Static GitHub Releases manifest URL for signed ZedDeck releases.
pub const UPDATER_ENDPOINT: &str =
    "https://github.com/nmrisrl11/zeddeck/releases/latest/download/latest.json";

/// Message returned when a local/unsigned build does not embed a minisign public key.
pub const UNCONFIGURED_UPDATER_MESSAGE: &str =
    "Signed updater key is not configured in this build.";

const UPDATER_CHECK_TIMEOUT: Duration = Duration::from_secs(15);
const UPDATER_LOGOUT_TIMEOUT: Duration = Duration::from_secs(2);

/// Structured status returned by [`check_for_app_update`].
///
/// Privacy invariant: This check runs strictly when triggered by the user (or behind
/// an explicit opt-in preference) and never transmits router IPs, device inventories,
/// credentials, or machine identifiers.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppUpdateStatus {
    pub configured: bool,
    pub update_available: bool,
    pub current_version: String,
    pub latest_version: Option<String>,
    pub release_notes: Option<String>,
    pub pub_date: Option<String>,
    pub message: String,
}

impl AppUpdateStatus {
    /// Builds the structured status for an unsigned/local build without a signing public key.
    pub fn unconfigured(current_version: impl Into<String>) -> Self {
        Self {
            configured: false,
            update_available: false,
            current_version: current_version.into(),
            latest_version: None,
            release_notes: None,
            pub_date: None,
            message: UNCONFIGURED_UPDATER_MESSAGE.to_string(),
        }
    }

    /// Builds the structured status when the running build is already on the latest release.
    pub fn up_to_date(current_version: impl Into<String>) -> Self {
        let current = current_version.into();
        let display = format_version_tag(&current);
        Self {
            configured: true,
            update_available: false,
            current_version: current,
            latest_version: None,
            release_notes: None,
            pub_date: None,
            message: format!("ZedDeck {display} is up to date."),
        }
    }

    /// Builds the structured status when a newer signed release is available.
    pub fn available(
        current_version: impl Into<String>,
        latest_version: impl Into<String>,
        release_notes: Option<String>,
        pub_date: Option<String>,
    ) -> Self {
        let latest = latest_version.into();
        let display = format_version_tag(&latest);
        Self {
            configured: true,
            update_available: true,
            current_version: current_version.into(),
            latest_version: Some(latest),
            release_notes: release_notes.and_then(|notes| {
                let trimmed = notes.trim();
                if trimmed.is_empty() {
                    None
                } else {
                    Some(trimmed.to_string())
                }
            }),
            pub_date,
            message: format!("ZedDeck {display} is available."),
        }
    }
}

fn format_version_tag(version: &str) -> String {
    let trimmed = version.trim();
    if trimmed.starts_with('v') || trimmed.starts_with('V') {
        trimmed.to_string()
    } else {
        format!("v{trimmed}")
    }
}

/// Resolves the minisign public key, preferring compile-time `ZEDDECK_UPDATER_PUBKEY`
/// and falling back to a non-empty `plugins.updater.pubkey` entry in `tauri.conf.json`.
pub fn pick_configured_pubkey(
    compile_time: Option<&str>,
    runtime_config: Option<&str>,
) -> Option<String> {
    compile_time
        .into_iter()
        .chain(runtime_config)
        .map(str::trim)
        .find(|value| !value.is_empty())
        .map(ToString::to_string)
}

fn resolve_updater_pubkey(app: &AppHandle) -> Option<String> {
    let compile_time = option_env!("ZEDDECK_UPDATER_PUBKEY");
    let runtime_config = app
        .config()
        .plugins
        .0
        .get("updater")
        .and_then(|value| value.get("pubkey"))
        .and_then(serde_json::Value::as_str);

    pick_configured_pubkey(compile_time, runtime_config)
}

fn build_updater(app: &AppHandle, pubkey: &str) -> Result<Updater, RouterError> {
    let endpoint = Url::parse(UPDATER_ENDPOINT)
        .map_err(|_| RouterError::HttpError("Updater endpoint URL is invalid.".into()))?;

    app.updater_builder()
        .pubkey(pubkey)
        .endpoints(vec![endpoint])
        .map_err(|err| map_updater_error(&err))?
        .timeout(UPDATER_CHECK_TIMEOUT)
        .build()
        .map_err(|err| map_updater_error(&err))
}

fn map_updater_error(err: &UpdaterError) -> RouterError {
    match err {
        UpdaterError::Reqwest(req_err) => {
            if req_err.is_timeout() {
                RouterError::Unreachable(
                    "Timed out while checking GitHub Releases for updates.".into(),
                )
            } else if req_err.is_connect() {
                RouterError::Unreachable(
                    "Could not reach GitHub Releases. Check your internet connection and try again."
                        .into(),
                )
            } else {
                RouterError::HttpError(
                    "Network error while contacting the release update server.".into(),
                )
            }
        }
        UpdaterError::ReleaseNotFound => {
            RouterError::HttpError("No published release manifest was found yet.".into())
        }
        UpdaterError::TargetNotFound(_) | UpdaterError::TargetsNotFound(_) => {
            RouterError::HttpError(
                "The latest release does not include a signed installer for this platform.".into(),
            )
        }
        UpdaterError::Minisign(_)
        | UpdaterError::Base64(_)
        | UpdaterError::SignatureUtf8(_)
        | UpdaterError::SignedVersionMismatch { .. }
        | UpdaterError::MissingSignedVersion => RouterError::ValidationError(
            "Update signature verification failed. The download was rejected for your safety."
                .into(),
        ),
        UpdaterError::AuthenticationFailed => RouterError::UnsupportedPrivilege(
            "Administrator permission was cancelled before installing the update.".into(),
        ),
        UpdaterError::InsecureTransportProtocol => RouterError::ValidationError(
            "Refused to check for updates over an insecure (non-HTTPS) connection.".into(),
        ),
        _ => RouterError::HttpError(
            "Unable to complete the application update right now. Try downloading the release manually from GitHub."
                .into(),
        ),
    }
}

/// Checks GitHub Releases for a newer signed version of ZedDeck.
///
/// Never runs automatically on boot — only invoked via explicit user action or opt-in preference.
/// Returns [`AppUpdateStatus::unconfigured`] without making any network requests when no signing
/// public key is embedded in the build.
pub async fn check_for_app_update(app: &AppHandle) -> Result<AppUpdateStatus, RouterError> {
    let current_version = app.package_info().version.to_string();

    let Some(pubkey) = resolve_updater_pubkey(app) else {
        return Ok(AppUpdateStatus::unconfigured(current_version));
    };

    let updater = build_updater(app, &pubkey)?;
    match updater.check().await {
        Ok(Some(update)) => Ok(AppUpdateStatus::available(
            current_version,
            update.version,
            update.body,
            update.date.map(|date| date.to_string()),
        )),
        Ok(None) => Ok(AppUpdateStatus::up_to_date(current_version)),
        Err(err) => Err(map_updater_error(&err)),
    }
}

/// Downloads, verifies the minisign signature, logs out any active router session cleanly,
/// installs the update, and restarts ZedDeck.
pub async fn install_app_update(app: &AppHandle, state: &AppState) -> Result<(), RouterError> {
    let Some(pubkey) = resolve_updater_pubkey(app) else {
        return Err(RouterError::ValidationError(
            UNCONFIGURED_UPDATER_MESSAGE.into(),
        ));
    };

    let updater = build_updater(app, &pubkey)?;
    let Some(update) = updater
        .check()
        .await
        .map_err(|err| map_updater_error(&err))?
    else {
        return Err(RouterError::ValidationError(
            "ZedDeck is already up to date.".into(),
        ));
    };

    // Download and verify minisign signature BEFORE logging out or touching the install.
    let bytes = update
        .download(|_, _| {}, || {})
        .await
        .map_err(|err| map_updater_error(&err))?;

    // Release the router's single admin session slot cleanly before Windows exits or Unix restarts.
    state.best_effort_logout(UPDATER_LOGOUT_TIMEOUT).await;

    // Re-verifies signature and runs the platform installer (exits automatically on Windows).
    update
        .install(&bytes)
        .map_err(|err| map_updater_error(&err))?;

    // On macOS/Linux `install` returns once the bundle is replaced; request a clean restart.
    app.request_restart();
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pick_configured_pubkey_prefers_compile_time_and_ignores_blank_values() {
        assert_eq!(pick_configured_pubkey(None, None), None);
        assert_eq!(pick_configured_pubkey(Some("   "), Some("")), None);
        assert_eq!(
            pick_configured_pubkey(Some("  compile-key  "), Some("runtime-key")),
            Some("compile-key".to_string())
        );
        assert_eq!(
            pick_configured_pubkey(Some("  "), Some("  runtime-key  ")),
            Some("runtime-key".to_string())
        );
    }

    #[test]
    fn app_update_status_unconfigured_serializes_expected_camel_case_shape() {
        let status = AppUpdateStatus::unconfigured("1.0.0");
        let json = serde_json::to_value(&status).expect("AppUpdateStatus should serialize");

        assert_eq!(json["configured"], false);
        assert_eq!(json["updateAvailable"], false);
        assert_eq!(json["currentVersion"], "1.0.0");
        assert!(json["latestVersion"].is_null());
        assert!(json["releaseNotes"].is_null());
        assert!(json["pubDate"].is_null());
        assert_eq!(json["message"], UNCONFIGURED_UPDATER_MESSAGE);
    }

    #[test]
    fn app_update_status_available_and_up_to_date_format_versions_cleanly() {
        let up_to_date = AppUpdateStatus::up_to_date("1.0.0");
        assert!(up_to_date.configured);
        assert!(!up_to_date.update_available);
        assert_eq!(up_to_date.message, "ZedDeck v1.0.0 is up to date.");

        let available = AppUpdateStatus::available(
            "1.0.0",
            "1.1.0",
            Some("  Bug fixes and improvements  ".into()),
            Some("2026-12-16T00:00:00Z".into()),
        );
        assert!(available.configured);
        assert!(available.update_available);
        assert_eq!(available.latest_version.as_deref(), Some("1.1.0"));
        assert_eq!(
            available.release_notes.as_deref(),
            Some("Bug fixes and improvements")
        );
        assert_eq!(available.message, "ZedDeck v1.1.0 is available.");

        let already_prefixed =
            AppUpdateStatus::available("1.0.0", "v1.2.0", Some("   ".into()), None);
        assert_eq!(already_prefixed.message, "ZedDeck v1.2.0 is available.");
        assert_eq!(already_prefixed.release_notes, None);
    }

    #[test]
    fn updater_endpoint_is_valid_https_github_releases_manifest() {
        let parsed = Url::parse(UPDATER_ENDPOINT).expect("updater endpoint must parse");
        assert_eq!(parsed.scheme(), "https");
        assert_eq!(parsed.host_str(), Some("github.com"));
        assert!(
            parsed
                .path()
                .ends_with("/releases/latest/download/latest.json")
        );
    }

    #[test]
    fn map_updater_error_hides_internals_and_flags_signature_failures() {
        let sig_err = map_updater_error(&UpdaterError::MissingSignedVersion);
        assert!(matches!(sig_err, RouterError::ValidationError(_)));
        assert!(sig_err.to_string().contains("signature"));

        let missing_err = map_updater_error(&UpdaterError::ReleaseNotFound);
        assert!(matches!(missing_err, RouterError::HttpError(_)));

        let insecure = map_updater_error(&UpdaterError::InsecureTransportProtocol);
        assert!(matches!(insecure, RouterError::ValidationError(_)));
    }
}
