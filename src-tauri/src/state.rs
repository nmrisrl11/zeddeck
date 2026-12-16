use std::fmt;
use std::fs;
use std::io::ErrorKind;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::Duration;

use tauri::{AppHandle, Manager};
use tokio::sync::Mutex;

use crate::adapters::RouterAdapter;
use crate::error::RouterError;
use crate::models::{RouterInfo, SavedProfile};

/// Non-sensitive connection profile metadata stored at `<app_config_dir>/profile.json`.
///
/// Security invariant: Never contains the router admin password. Passwords live
/// strictly in Windows Credential Manager via `crate::security`.
pub type ProfileMetadata = SavedProfile;

/// Filename for the non-sensitive local connection profile inside the app config directory.
pub const PROFILE_FILE_NAME: &str = "profile.json";

/// Non-sensitive metadata describing the currently authenticated router session.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SessionMetadata {
    pub gateway_url: String,
    pub username: String,
}

#[derive(Default)]
struct ActiveSession {
    adapter: Option<Arc<dyn RouterAdapter>>,
    info: Option<RouterInfo>,
    gateway_url: Option<String>,
    username: Option<String>,
}

impl ActiveSession {
    fn clear(&mut self) {
        self.adapter = None;
        self.info = None;
        self.gateway_url = None;
        self.username = None;
    }

    fn take_adapter_and_clear(&mut self) -> Option<Arc<dyn RouterAdapter>> {
        let adapter = self.adapter.take();
        self.info = None;
        self.gateway_url = None;
        self.username = None;
        adapter
    }
}

impl fmt::Debug for ActiveSession {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("ActiveSession")
            .field("connected", &self.adapter.is_some())
            .field("gateway_url", &self.gateway_url)
            .field("username", &self.username)
            .field("info", &self.info)
            .finish()
    }
}

/// Tauri managed state holding the active local router session.
///
/// Security invariant: Never stores plaintext router passwords or session tokens
/// directly and never exposes secrets in `Debug` output.
#[derive(Clone, Default)]
pub struct AppState {
    session: Arc<Mutex<ActiveSession>>,
}

impl fmt::Debug for AppState {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        let mut debug = f.debug_struct("AppState");
        match self.session.try_lock() {
            Ok(guard) => debug.field("session", &*guard),
            Err(_) => debug.field("session", &"<locked>"),
        };
        debug.finish()
    }
}

impl AppState {
    /// Creates an empty, disconnected `AppState`.
    pub fn new() -> Self {
        Self::default()
    }

    /// Stores a newly authenticated router adapter along with its metadata.
    pub async fn set_session(
        &self,
        adapter: Arc<dyn RouterAdapter>,
        info: RouterInfo,
        gateway_url: String,
        username: String,
    ) {
        let mut guard = self.session.lock().await;
        guard.adapter = Some(adapter);
        guard.info = Some(info);
        guard.gateway_url = Some(gateway_url);
        guard.username = Some(username);
    }

    /// Clears the active session and drops the adapter reference without logging out.
    pub async fn clear_session(&self) {
        let mut guard = self.session.lock().await;
        guard.clear();
    }

    /// Returns a cloned handle to the active `RouterAdapter`, or
    /// `RouterError::SessionExpired` if not currently connected.
    pub async fn active_adapter(&self) -> Result<Arc<dyn RouterAdapter>, RouterError> {
        let guard = self.session.lock().await;
        guard
            .adapter
            .as_ref()
            .map(Arc::clone)
            .ok_or(RouterError::SessionExpired)
    }

    /// Returns the cached `RouterInfo` for the active session, if connected.
    pub async fn cached_info(&self) -> Option<RouterInfo> {
        let guard = self.session.lock().await;
        guard.info.clone()
    }

    /// Updates the cached `RouterInfo` for the active session.
    pub async fn update_cached_info(&self, info: RouterInfo) {
        let mut guard = self.session.lock().await;
        guard.info = Some(info);
    }

    /// Returns the active gateway URL and username metadata, if connected.
    pub async fn active_metadata(&self) -> Option<SessionMetadata> {
        let guard = self.session.lock().await;
        match (&guard.gateway_url, &guard.username) {
            (Some(gateway_url), Some(username)) => Some(SessionMetadata {
                gateway_url: gateway_url.clone(),
                username: username.clone(),
            }),
            _ => None,
        }
    }

    /// Takes the active adapter out of state, clears all session fields, and attempts
    /// a bounded router logout so disconnecting or closing the app never hangs.
    pub async fn best_effort_logout(&self, timeout: Duration) {
        let adapter = {
            let mut guard = self.session.lock().await;
            guard.take_adapter_and_clear()
        };

        if let Some(adapter) = adapter {
            let _ = tokio::time::timeout(timeout, adapter.logout()).await;
        }
    }
}

/// Resolves `<app_config_dir>/profile.json` using the Tauri runtime's path resolver.
pub fn profile_file_path(app: &AppHandle) -> Result<PathBuf, RouterError> {
    let config_dir = app.path().app_config_dir().map_err(|_| {
        RouterError::KeychainError("Could not resolve local app configuration directory.".into())
    })?;
    Ok(config_dir.join(PROFILE_FILE_NAME))
}

/// Reads non-sensitive profile metadata from `path`.
///
/// Returns `Ok(None)` when the file does not exist.
pub fn read_profile_from(path: &Path) -> Result<Option<ProfileMetadata>, RouterError> {
    let contents = match fs::read_to_string(path) {
        Ok(text) => text,
        Err(err) if err.kind() == ErrorKind::NotFound => return Ok(None),
        Err(_) => {
            return Err(RouterError::KeychainError(
                "Failed to read saved connection profile.".into(),
            ));
        }
    };

    let profile: ProfileMetadata = serde_json::from_str(&contents)
        .map_err(|_| RouterError::ParseError("Saved connection profile is malformed.".into()))?;
    Ok(Some(profile))
}

/// Writes non-sensitive profile metadata to `path`, creating parent directories as needed.
///
/// Security invariant: `SavedProfile` only contains `gateway_url`, `username`, and
/// `has_saved_password`; passwords are never written to disk.
pub fn write_profile_to(path: &Path, profile: &SavedProfile) -> Result<(), RouterError> {
    if let Some(parent) = path.parent()
        && !parent.as_os_str().is_empty()
    {
        fs::create_dir_all(parent).map_err(|_| {
            RouterError::KeychainError("Failed to prepare local profile directory.".into())
        })?;
    }

    let json = serde_json::to_string_pretty(profile).map_err(|_| {
        RouterError::ParseError("Failed to serialize saved connection profile.".into())
    })?;

    fs::write(path, json)
        .map_err(|_| RouterError::KeychainError("Failed to write saved connection profile.".into()))
}

/// Deletes the profile metadata file at `path`. Succeeds cleanly if the file does not exist.
pub fn delete_profile_at(path: &Path) -> Result<(), RouterError> {
    match fs::remove_file(path) {
        Ok(()) => Ok(()),
        Err(err) if err.kind() == ErrorKind::NotFound => Ok(()),
        Err(_) => Err(RouterError::KeychainError(
            "Failed to delete saved connection profile.".into(),
        )),
    }
}

/// Convenience wrapper to read the saved profile from `<app_config_dir>/profile.json`.
pub fn load_saved_profile(app: &AppHandle) -> Result<Option<ProfileMetadata>, RouterError> {
    let path = profile_file_path(app)?;
    read_profile_from(&path)
}

/// Convenience wrapper to write the saved profile to `<app_config_dir>/profile.json`.
pub fn save_saved_profile(app: &AppHandle, profile: &SavedProfile) -> Result<(), RouterError> {
    let path = profile_file_path(app)?;
    write_profile_to(&path, profile)
}

/// Convenience wrapper to delete `<app_config_dir>/profile.json`.
pub fn delete_saved_profile(app: &AppHandle) -> Result<(), RouterError> {
    let path = profile_file_path(app)?;
    delete_profile_at(&path)
}

#[cfg(test)]
mod tests {
    use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};

    use super::*;
    use crate::adapters::BoxFuture;
    use crate::models::{ConnectedDevice, RouterStatus, WifiNetwork, WifiUpdatePayload};

    static TEMP_COUNTER: AtomicU64 = AtomicU64::new(0);

    struct TempDirGuard {
        path: PathBuf,
    }

    impl TempDirGuard {
        fn new(label: &str) -> Self {
            let unique = TEMP_COUNTER.fetch_add(1, Ordering::Relaxed);
            let path = std::env::temp_dir().join(format!(
                "zeddeck-state-test-{}-{}-{}",
                label,
                std::process::id(),
                unique
            ));
            Self { path }
        }

        fn profile_path(&self) -> PathBuf {
            self.path.join(PROFILE_FILE_NAME)
        }
    }

    impl Drop for TempDirGuard {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.path);
        }
    }

    struct MockAdapter {
        logout_called: Arc<AtomicBool>,
        logout_delay: Duration,
    }

    impl MockAdapter {
        fn new(logout_called: Arc<AtomicBool>, logout_delay: Duration) -> Self {
            Self {
                logout_called,
                logout_delay,
            }
        }
    }

    impl RouterAdapter for MockAdapter {
        fn login<'a>(
            &'a self,
            _gateway: &'a str,
            _username: &'a str,
            _password: &'a str,
        ) -> BoxFuture<'a, Result<RouterInfo, RouterError>> {
            Box::pin(async { Err(RouterError::InvalidCredentials) })
        }

        fn logout(&self) -> BoxFuture<'_, Result<(), RouterError>> {
            let called = Arc::clone(&self.logout_called);
            let delay = self.logout_delay;
            Box::pin(async move {
                if !delay.is_zero() {
                    tokio::time::sleep(delay).await;
                }
                called.store(true, Ordering::SeqCst);
                Ok(())
            })
        }

        fn get_status(&self) -> BoxFuture<'_, Result<RouterStatus, RouterError>> {
            Box::pin(async { Err(RouterError::SessionExpired) })
        }

        fn get_connected_devices(
            &self,
        ) -> BoxFuture<'_, Result<Vec<ConnectedDevice>, RouterError>> {
            Box::pin(async { Ok(Vec::new()) })
        }

        fn get_wifi_networks(&self) -> BoxFuture<'_, Result<Vec<WifiNetwork>, RouterError>> {
            Box::pin(async { Ok(Vec::new()) })
        }

        fn update_wifi_network<'a>(
            &'a self,
            _payload: WifiUpdatePayload,
        ) -> BoxFuture<'a, Result<(), RouterError>> {
            Box::pin(async { Ok(()) })
        }

        fn reboot(&self) -> BoxFuture<'_, Result<(), RouterError>> {
            Box::pin(async { Ok(()) })
        }
    }

    fn sample_info(firmware: &str) -> RouterInfo {
        RouterInfo {
            model: "ZTE F670L".into(),
            gateway_url: "https://192.168.1.1".into(),
            firmware_version: Some(firmware.into()),
            hardware_version: Some("V9.0".into()),
            serial_number: Some("ZTEGC1234567".into()),
        }
    }

    #[test]
    fn profile_round_trip_and_never_serializes_password_fields() {
        let temp = TempDirGuard::new("roundtrip");
        let path = temp.profile_path();

        let profile = SavedProfile {
            gateway_url: "https://192.168.1.1".into(),
            username: "admin".into(),
            has_saved_password: true,
        };

        write_profile_to(&path, &profile).expect("profile write should succeed");

        let raw = fs::read_to_string(&path).expect("profile file should be readable");
        let parsed: serde_json::Value =
            serde_json::from_str(&raw).expect("profile file should be valid JSON");
        let obj = parsed
            .as_object()
            .expect("profile JSON should be an object");

        // Strictly verify only the three non-sensitive keys are persisted.
        assert_eq!(obj.len(), 3);
        assert_eq!(
            obj.get("gatewayUrl").and_then(|v| v.as_str()),
            Some("https://192.168.1.1")
        );
        assert_eq!(obj.get("username").and_then(|v| v.as_str()), Some("admin"));
        assert_eq!(
            obj.get("hasSavedPassword").and_then(|v| v.as_bool()),
            Some(true)
        );
        assert!(!obj.contains_key("password"));
        assert!(!obj.contains_key("passphrase"));
        assert!(!obj.contains_key("secret"));
        assert!(!obj.contains_key("token"));

        let loaded = read_profile_from(&path).expect("profile read should succeed");
        assert_eq!(loaded, Some(profile));
    }

    #[test]
    fn read_profile_missing_file_returns_ok_none() {
        let temp = TempDirGuard::new("missing");
        let path = temp.profile_path();

        let loaded = read_profile_from(&path).expect("missing file should not error");
        assert_eq!(loaded, None);
    }

    #[test]
    fn delete_profile_is_idempotent() {
        let temp = TempDirGuard::new("delete");
        let path = temp.profile_path();

        // Deleting a non-existent profile succeeds cleanly.
        delete_profile_at(&path).expect("deleting missing profile should succeed");

        let profile = SavedProfile {
            gateway_url: "https://192.168.1.1".into(),
            username: "admin".into(),
            has_saved_password: false,
        };
        write_profile_to(&path, &profile).expect("profile write should succeed");
        assert!(path.exists());

        delete_profile_at(&path).expect("first delete should succeed");
        assert!(!path.exists());
        assert_eq!(read_profile_from(&path).unwrap(), None);

        // Second delete on already-removed file also succeeds cleanly.
        delete_profile_at(&path).expect("second delete should succeed");
    }

    #[test]
    fn read_profile_corrupted_json_returns_parse_error() {
        let temp = TempDirGuard::new("corrupt");
        let path = temp.profile_path();
        fs::create_dir_all(&temp.path).expect("temp dir should be created");
        fs::write(&path, "{ not valid json").expect("corrupt fixture should be written");

        let res = read_profile_from(&path);
        assert!(matches!(res, Err(RouterError::ParseError(_))));
    }

    #[tokio::test]
    async fn app_state_session_lifecycle_and_debug_output() {
        let state = AppState::new();
        assert!(matches!(
            state.active_adapter().await,
            Err(RouterError::SessionExpired)
        ));
        assert_eq!(state.cached_info().await, None);
        assert_eq!(state.active_metadata().await, None);

        let logout_called = Arc::new(AtomicBool::new(false));
        let adapter: Arc<dyn RouterAdapter> =
            Arc::new(MockAdapter::new(Arc::clone(&logout_called), Duration::ZERO));
        let initial_info = sample_info("V9.0.10P1N1");

        state
            .set_session(
                adapter,
                initial_info.clone(),
                "https://192.168.1.1".into(),
                "admin".into(),
            )
            .await;

        assert!(state.active_adapter().await.is_ok());
        assert_eq!(state.cached_info().await, Some(initial_info));
        assert_eq!(
            state.active_metadata().await,
            Some(SessionMetadata {
                gateway_url: "https://192.168.1.1".into(),
                username: "admin".into(),
            })
        );

        let debug_str = format!("{state:?}");
        assert!(debug_str.contains("connected: true"));
        assert!(debug_str.contains("https://192.168.1.1"));

        let updated_info = sample_info("V9.0.10P1N2");
        state.update_cached_info(updated_info.clone()).await;
        assert_eq!(state.cached_info().await, Some(updated_info));

        state.clear_session().await;
        assert!(matches!(
            state.active_adapter().await,
            Err(RouterError::SessionExpired)
        ));
        assert_eq!(state.cached_info().await, None);
        assert_eq!(state.active_metadata().await, None);
        assert!(!logout_called.load(Ordering::SeqCst));
    }

    #[tokio::test]
    async fn best_effort_logout_invokes_adapter_and_clears_state() {
        let state = AppState::new();
        let logout_called = Arc::new(AtomicBool::new(false));
        let adapter: Arc<dyn RouterAdapter> =
            Arc::new(MockAdapter::new(Arc::clone(&logout_called), Duration::ZERO));

        state
            .set_session(
                adapter,
                sample_info("V9.0.10P1N1"),
                "https://192.168.1.1".into(),
                "admin".into(),
            )
            .await;

        state.best_effort_logout(Duration::from_secs(1)).await;

        assert!(logout_called.load(Ordering::SeqCst));
        assert!(matches!(
            state.active_adapter().await,
            Err(RouterError::SessionExpired)
        ));
        assert_eq!(state.cached_info().await, None);
        assert_eq!(state.active_metadata().await, None);
    }

    #[tokio::test]
    async fn best_effort_logout_bounds_slow_router_without_hanging() {
        let state = AppState::new();
        let logout_called = Arc::new(AtomicBool::new(false));
        let adapter: Arc<dyn RouterAdapter> = Arc::new(MockAdapter::new(
            Arc::clone(&logout_called),
            Duration::from_secs(5),
        ));

        state
            .set_session(
                adapter,
                sample_info("V9.0.10P1N1"),
                "https://192.168.1.1".into(),
                "admin".into(),
            )
            .await;

        let started = tokio::time::Instant::now();
        state.best_effort_logout(Duration::from_millis(40)).await;
        let elapsed = started.elapsed();

        assert!(elapsed < Duration::from_secs(1));
        assert!(!logout_called.load(Ordering::SeqCst));
        assert!(matches!(
            state.active_adapter().await,
            Err(RouterError::SessionExpired)
        ));
    }
}
