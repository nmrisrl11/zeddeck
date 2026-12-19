use std::fmt;
use std::fs;
use std::io::ErrorKind;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::Duration;

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use tauri::{AppHandle, Manager};
use tokio::sync::Mutex;

use crate::adapters::RouterAdapter;
use crate::error::RouterError;
use crate::models::{RouterInfo, SavedProfile};
use crate::security;

/// Non-sensitive connection profile metadata stored at `<app_config_dir>/profile.json`.
///
/// Security invariant: Never contains the router admin password. Passwords live
/// strictly in the native OS credential manager via `crate::security`.
type ProfileMetadata = SavedProfile;

/// Legacy filename for a single local connection profile inside the app config directory.
const PROFILE_FILE_NAME: &str = "profile.json";

/// Filename for the multi-router profiles store inside the app config directory.
const PROFILES_FILE_NAME: &str = "profiles.json";

/// Maximum number of saved router profiles permitted in `profiles.json`.
const MAX_SAVED_PROFILES: usize = 32;

/// Non-sensitive metadata for a saved router profile stored in `<app_config_dir>/profiles.json`.
///
/// Security invariant: Never contains the router admin password. Passwords live
/// strictly in the native OS credential manager via `crate::security`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SavedRouterProfile {
    pub id: String,
    pub name: String,
    pub gateway_url: String,
    pub username: String,
    pub has_saved_password: bool,
    #[serde(default)]
    pub last_connected_at: Option<u64>,
    #[serde(default)]
    pub login_path: Option<String>,
    #[serde(default)]
    pub adapter_id: Option<String>,
}

impl SavedRouterProfile {
    /// Converts this multi-router profile into the legacy single-profile representation.
    fn to_saved_profile(&self) -> SavedProfile {
        SavedProfile {
            gateway_url: self.gateway_url.clone(),
            username: self.username.clone(),
            has_saved_password: self.has_saved_password,
            login_path: self.login_path.clone(),
            adapter_id: self.adapter_id.clone(),
        }
    }
}

/// Persistent multi-router profile store stored at `<app_config_dir>/profiles.json`.
///
/// Security invariant: Contains only non-sensitive profile metadata; never
/// persists passwords, session tokens, or cookies.
#[derive(Debug, Clone, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SavedProfilesStore {
    #[serde(default)]
    pub active_profile_id: Option<String>,
    #[serde(default)]
    pub profiles: Vec<SavedRouterProfile>,
}

impl SavedProfilesStore {
    /// Returns the currently active profile, falling back to the first profile if
    /// `active_profile_id` is unset or no longer matches an entry.
    pub fn active_profile(&self) -> Option<&SavedRouterProfile> {
        if let Some(found) = self
            .active_profile_id
            .as_deref()
            .and_then(|active_id| self.find_by_id(active_id))
        {
            return Some(found);
        }
        self.profiles.first()
    }

    /// Looks up a saved profile by its identifier.
    pub fn find_by_id(&self, id: &str) -> Option<&SavedRouterProfile> {
        let trimmed = id.trim();
        self.profiles.iter().find(|p| p.id == trimmed)
    }
}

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

fn app_config_dir(app: &AppHandle) -> Result<PathBuf, RouterError> {
    app.path().app_config_dir().map_err(|_| {
        RouterError::KeychainError("Could not resolve local app configuration directory.".into())
    })
}

/// Generates a deterministic, URL-safe profile ID from a normalized gateway URL and username.
fn generate_profile_id(gateway_url: &str, username: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(gateway_url.as_bytes());
    hasher.update(b"|");
    hasher.update(username.as_bytes());
    let digest = hex::encode(hasher.finalize());
    format!("profile-{}", &digest[..12])
}

/// Derives a friendly default profile name (within 1..=40 chars) from a gateway URL.
pub fn default_profile_name(gateway_url: &str) -> String {
    url::Url::parse(gateway_url)
        .ok()
        .and_then(|url| url.host_str().map(|host| format!("Router ({host})")))
        .filter(|label| label.chars().count() <= 40)
        .unwrap_or_else(|| "Primary Router".into())
}

fn validate_profile_username(username: &str) -> Result<String, RouterError> {
    if username.chars().any(char::is_control) {
        return Err(RouterError::ValidationError(
            "Username cannot contain control characters.".into(),
        ));
    }
    let trimmed = username.trim();
    if trimmed.is_empty() {
        return Err(RouterError::ValidationError(
            "Username cannot be empty.".into(),
        ));
    }
    if trimmed.chars().count() > 64 {
        return Err(RouterError::ValidationError(
            "Username must be 64 characters or fewer.".into(),
        ));
    }
    Ok(trimmed.to_string())
}

fn validate_optional_profile_id(id: &str) -> Result<String, RouterError> {
    let trimmed = id.trim();
    if trimmed.chars().count() > 64 || trimmed.chars().any(char::is_control) {
        return Err(RouterError::ValidationError(
            "Profile identifier is invalid.".into(),
        ));
    }
    Ok(trimmed.to_string())
}

/// Validates and normalizes an optional router adapter identifier (e.g. `"zte_lua_v9"`).
pub fn validate_optional_adapter_id(input: Option<&str>) -> Result<Option<String>, RouterError> {
    let Some(raw) = input else {
        return Ok(None);
    };
    if raw.chars().any(char::is_control) {
        return Err(RouterError::ValidationError(
            "Router adapter identifier cannot contain control characters.".into(),
        ));
    }
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Ok(None);
    }
    if trimmed.len() > 64
        || !trimmed
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'_' | b'-'))
    {
        return Err(RouterError::ValidationError(
            "Router adapter identifier may only contain letters, digits, '_', and '-' (max 64 chars)."
                .into(),
        ));
    }
    Ok(Some(trimmed.to_string()))
}

fn unique_profile_id(store: &SavedProfilesStore, gateway_url: &str, username: &str) -> String {
    let base = generate_profile_id(gateway_url, username);
    if store.find_by_id(&base).is_none() {
        return base;
    }
    for suffix in 2..=MAX_SAVED_PROFILES + 2 {
        let candidate = format!("{base}-{suffix}");
        if store.find_by_id(&candidate).is_none() {
            return candidate;
        }
    }
    base
}

/// Reads non-sensitive profile metadata from `path`.
///
/// Returns `Ok(None)` when the file does not exist.
fn read_profile_from(path: &Path) -> Result<Option<ProfileMetadata>, RouterError> {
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

/// Deletes the profile metadata file at `path`. Succeeds cleanly if the file does not exist.
fn delete_profile_at(path: &Path) -> Result<(), RouterError> {
    match fs::remove_file(path) {
        Ok(()) => Ok(()),
        Err(err) if err.kind() == ErrorKind::NotFound => Ok(()),
        Err(_) => Err(RouterError::KeychainError(
            "Failed to delete saved connection profile.".into(),
        )),
    }
}

/// Writes the multi-router `SavedProfilesStore` to `path`, creating parent directories as needed.
///
/// Security invariant: `SavedProfilesStore` contains zero password or token fields.
fn write_profiles_store_to(path: &Path, store: &SavedProfilesStore) -> Result<(), RouterError> {
    if let Some(parent) = path.parent().filter(|p| !p.as_os_str().is_empty()) {
        fs::create_dir_all(parent).map_err(|_| {
            RouterError::KeychainError("Failed to prepare local profile directory.".into())
        })?;
    }

    let json = serde_json::to_string_pretty(store).map_err(|_| {
        RouterError::ParseError("Failed to serialize saved router profiles.".into())
    })?;

    fs::write(path, json)
        .map_err(|_| RouterError::KeychainError("Failed to write saved router profiles.".into()))
}

/// Loads `profiles.json` from `config_dir`, automatically performing a one-way migration
/// from legacy `profile.json` if `profiles.json` does not exist yet.
fn load_saved_profiles_from_dir(config_dir: &Path) -> Result<SavedProfilesStore, RouterError> {
    let profiles_path = config_dir.join(PROFILES_FILE_NAME);
    match fs::read_to_string(&profiles_path) {
        Ok(contents) => {
            let mut store: SavedProfilesStore = serde_json::from_str(&contents).map_err(|_| {
                RouterError::ParseError("Saved router profiles file is malformed.".into())
            })?;
            let active_missing = store
                .active_profile_id
                .as_deref()
                .is_some_and(|active_id| store.find_by_id(active_id).is_none());
            if active_missing || (store.active_profile_id.is_none() && !store.profiles.is_empty()) {
                store.active_profile_id = store.profiles.first().map(|p| p.id.clone());
            }
            return Ok(store);
        }
        Err(err) if err.kind() == ErrorKind::NotFound => {}
        Err(_) => {
            return Err(RouterError::KeychainError(
                "Failed to read saved router profiles.".into(),
            ));
        }
    }

    // One-way migration from legacy `profile.json` when `profiles.json` does not exist yet.
    let legacy_path = config_dir.join(PROFILE_FILE_NAME);
    let Some(legacy) = read_profile_from(&legacy_path)? else {
        return Ok(SavedProfilesStore::default());
    };

    let normalized_gateway = security::validate_gateway_url(&legacy.gateway_url)
        .map(|url| security::normalize_gateway_str(&url))
        .unwrap_or_else(|_| legacy.gateway_url.trim().trim_end_matches('/').to_string());
    let username = legacy.username.trim().to_string();
    let id = generate_profile_id(&normalized_gateway, &username);
    let name = default_profile_name(&normalized_gateway);

    let login_path = security::validate_login_path(legacy.login_path.as_deref())
        .ok()
        .flatten();
    let adapter_id = validate_optional_adapter_id(legacy.adapter_id.as_deref())
        .ok()
        .flatten();

    let migrated = SavedRouterProfile {
        id: id.clone(),
        name,
        gateway_url: normalized_gateway,
        username,
        has_saved_password: legacy.has_saved_password,
        last_connected_at: None,
        login_path,
        adapter_id,
    };

    let store = SavedProfilesStore {
        active_profile_id: Some(id),
        profiles: vec![migrated],
    };
    write_profiles_store_to(&profiles_path, &store)?;
    Ok(store)
}

/// Inserts or updates a saved router profile in `config_dir/profiles.json` and marks it active.
fn upsert_saved_profile_in_dir(
    config_dir: &Path,
    profile: SavedRouterProfile,
) -> Result<SavedRouterProfile, RouterError> {
    let validated_id = validate_optional_profile_id(&profile.id)?;
    let validated_name = security::validate_profile_name(&profile.name)?;
    let validated_gateway =
        security::normalize_gateway_str(&security::validate_gateway_url(&profile.gateway_url)?);
    let validated_username = validate_profile_username(&profile.username)?;
    let validated_login_path = security::validate_login_path(profile.login_path.as_deref())?;
    let validated_adapter_id = validate_optional_adapter_id(profile.adapter_id.as_deref())?;

    let mut store = load_saved_profiles_from_dir(config_dir)?;

    let existing_index = if !validated_id.is_empty() {
        store.profiles.iter().position(|p| p.id == validated_id)
    } else {
        None
    }
    .or_else(|| {
        store
            .profiles
            .iter()
            .position(|p| p.gateway_url == validated_gateway && p.username == validated_username)
    });

    let saved = if let Some(idx) = existing_index {
        let resolved_id = if !validated_id.is_empty() {
            validated_id
        } else {
            store.profiles[idx].id.clone()
        };
        let last_connected_at = profile
            .last_connected_at
            .or(store.profiles[idx].last_connected_at);
        let updated = SavedRouterProfile {
            id: resolved_id,
            name: validated_name,
            gateway_url: validated_gateway,
            username: validated_username,
            has_saved_password: profile.has_saved_password,
            last_connected_at,
            login_path: validated_login_path,
            adapter_id: validated_adapter_id,
        };
        store.profiles[idx] = updated.clone();
        updated
    } else {
        if store.profiles.len() >= MAX_SAVED_PROFILES {
            return Err(RouterError::ValidationError(format!(
                "You can save up to {MAX_SAVED_PROFILES} router profiles."
            )));
        }
        let resolved_id = if !validated_id.is_empty() {
            validated_id
        } else {
            unique_profile_id(&store, &validated_gateway, &validated_username)
        };
        let created = SavedRouterProfile {
            id: resolved_id,
            name: validated_name,
            gateway_url: validated_gateway,
            username: validated_username,
            has_saved_password: profile.has_saved_password,
            last_connected_at: profile.last_connected_at,
            login_path: validated_login_path,
            adapter_id: validated_adapter_id,
        };
        store.profiles.push(created.clone());
        created
    };

    store.active_profile_id = Some(saved.id.clone());
    let profiles_path = config_dir.join(PROFILES_FILE_NAME);
    write_profiles_store_to(&profiles_path, &store)?;
    Ok(saved)
}

/// Deletes a saved profile by `profile_id` from `config_dir/profiles.json`.
///
/// Returns `Ok(Some(removed))` when found and removed, or `Ok(None)` if not present.
/// Always persists `profiles.json` on removal so legacy `profile.json` cannot re-migrate.
fn delete_saved_profile_by_id_in_dir(
    config_dir: &Path,
    profile_id: &str,
) -> Result<Option<SavedRouterProfile>, RouterError> {
    let trimmed_id = profile_id.trim();
    if trimmed_id.is_empty() || trimmed_id.chars().any(char::is_control) {
        return Err(RouterError::ValidationError(
            "Profile identifier cannot be empty.".into(),
        ));
    }

    let mut store = load_saved_profiles_from_dir(config_dir)?;
    let Some(idx) = store.profiles.iter().position(|p| p.id == trimmed_id) else {
        return Ok(None);
    };

    let removed = store.profiles.remove(idx);
    if store.active_profile_id.as_deref() == Some(removed.id.as_str()) {
        store.active_profile_id = store.profiles.first().map(|p| p.id.clone());
    }

    let profiles_path = config_dir.join(PROFILES_FILE_NAME);
    write_profiles_store_to(&profiles_path, &store)?;
    Ok(Some(removed))
}

/// Updates `last_connected_at` (Unix epoch milliseconds), optionally persists the resolved
/// `adapter_id`, and marks `profile_id` active.
fn touch_profile_last_connected_in_dir(
    config_dir: &Path,
    profile_id: &str,
    timestamp_ms: u64,
    adapter_id: Option<&str>,
) -> Result<Option<SavedRouterProfile>, RouterError> {
    let trimmed_id = profile_id.trim();
    if trimmed_id.is_empty() || trimmed_id.chars().any(char::is_control) {
        return Ok(None);
    }
    let validated_adapter_id = validate_optional_adapter_id(adapter_id)?;

    let mut store = load_saved_profiles_from_dir(config_dir)?;
    let Some(profile) = store.profiles.iter_mut().find(|p| p.id == trimmed_id) else {
        return Ok(None);
    };
    profile.last_connected_at = Some(timestamp_ms);
    if let Some(resolved_adapter) = validated_adapter_id {
        profile.adapter_id = Some(resolved_adapter);
    }
    let updated = profile.clone();
    store.active_profile_id = Some(updated.id.clone());

    let profiles_path = config_dir.join(PROFILES_FILE_NAME);
    write_profiles_store_to(&profiles_path, &store)?;
    Ok(Some(updated))
}

/// Reads the active profile from the multi-router store in `config_dir` (migrating legacy
/// `profile.json` automatically if needed).
fn load_active_saved_profile_in_dir(
    config_dir: &Path,
) -> Result<Option<ProfileMetadata>, RouterError> {
    let store = load_saved_profiles_from_dir(config_dir)?;
    Ok(store
        .active_profile()
        .map(SavedRouterProfile::to_saved_profile))
}

/// Deletes the active profile from the multi-router store in `config_dir` and removes any
/// legacy `profile.json` once no profiles remain.
fn delete_active_saved_profile_in_dir(config_dir: &Path) -> Result<(), RouterError> {
    let store = load_saved_profiles_from_dir(config_dir)?;
    if let Some(active) = store.active_profile() {
        let _ = delete_saved_profile_by_id_in_dir(config_dir, &active.id)?;
    }
    let updated = load_saved_profiles_from_dir(config_dir)?;
    if updated.profiles.is_empty() {
        let _ = delete_profile_at(&config_dir.join(PROFILE_FILE_NAME));
    }
    Ok(())
}

/// Loads all saved router profiles from `<app_config_dir>/profiles.json`, migrating from
/// legacy `profile.json` automatically when `profiles.json` does not exist yet.
pub fn load_saved_profiles(app: &AppHandle) -> Result<SavedProfilesStore, RouterError> {
    let dir = app_config_dir(app)?;
    load_saved_profiles_from_dir(&dir)
}

/// Inserts or updates a saved router profile in `<app_config_dir>/profiles.json` and marks it active.
pub fn upsert_saved_profile(
    app: &AppHandle,
    profile: SavedRouterProfile,
) -> Result<SavedRouterProfile, RouterError> {
    let dir = app_config_dir(app)?;
    upsert_saved_profile_in_dir(&dir, profile)
}

/// Deletes a saved router profile by ID from `<app_config_dir>/profiles.json`.
pub fn delete_saved_profile_by_id(
    app: &AppHandle,
    profile_id: &str,
) -> Result<Option<SavedRouterProfile>, RouterError> {
    let dir = app_config_dir(app)?;
    delete_saved_profile_by_id_in_dir(&dir, profile_id)
}

/// Updates a profile's `last_connected_at` timestamp (Unix epoch ms), optionally backfills
/// its resolved `adapter_id`, and marks it active.
pub fn touch_profile_last_connected(
    app: &AppHandle,
    profile_id: &str,
    timestamp_ms: u64,
    adapter_id: Option<&str>,
) -> Result<Option<SavedRouterProfile>, RouterError> {
    let dir = app_config_dir(app)?;
    touch_profile_last_connected_in_dir(&dir, profile_id, timestamp_ms, adapter_id)
}

/// Backwards-compatible wrapper returning the active saved profile from `<app_config_dir>/profiles.json`
/// (with automatic migration from legacy `profile.json`).
pub fn load_saved_profile(app: &AppHandle) -> Result<Option<ProfileMetadata>, RouterError> {
    let dir = app_config_dir(app)?;
    load_active_saved_profile_in_dir(&dir)
}

/// Backwards-compatible wrapper deleting the active saved profile from `<app_config_dir>/profiles.json`.
pub fn delete_saved_profile(app: &AppHandle) -> Result<(), RouterError> {
    let dir = app_config_dir(app)?;
    delete_active_saved_profile_in_dir(&dir)
}

#[cfg(test)]
mod tests {
    use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};

    use super::*;
    use crate::adapters::BoxFuture;
    use crate::models::{
        ConnectedDevice, RouterCapabilities, RouterStatus, WifiNetwork, WifiUpdatePayload,
    };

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
        fn adapter_id(&self) -> &'static str {
            "zte_lua_v9"
        }

        fn adapter_label(&self) -> &'static str {
            "ZTE Lua/XML (V9+)"
        }

        fn capabilities(&self) -> RouterCapabilities {
            RouterCapabilities::zte_lua_v9_full()
        }

        fn login<'a>(
            &'a self,
            _gateway: &'a str,
            _username: &'a str,
            _password: &'a str,
            _login_path: Option<&'a str>,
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

    fn write_profile_to(path: &Path, profile: &SavedProfile) -> Result<(), RouterError> {
        if let Some(parent) = path.parent().filter(|p| !p.as_os_str().is_empty()) {
            fs::create_dir_all(parent).map_err(|_| {
                RouterError::KeychainError("Failed to prepare local profile directory.".into())
            })?;
        }

        let json = serde_json::to_string_pretty(profile).map_err(|_| {
            RouterError::ParseError("Failed to serialize saved connection profile.".into())
        })?;

        fs::write(path, json).map_err(|_| {
            RouterError::KeychainError("Failed to write saved connection profile.".into())
        })
    }

    fn sample_info(firmware: &str) -> RouterInfo {
        RouterInfo {
            model: "ZTE F670L".into(),
            gateway_url: "https://192.168.1.1".into(),
            firmware_version: Some(firmware.into()),
            hardware_version: Some("V9.0".into()),
            serial_number: Some("ZTEGC1234567".into()),
            capabilities: RouterCapabilities::zte_lua_v9_full(),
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
            login_path: Some("/PLDTadminLogin".into()),
            adapter_id: Some("zte_lua_v9".into()),
        };

        write_profile_to(&path, &profile).expect("profile write should succeed");

        let raw = fs::read_to_string(&path).expect("profile file should be readable");
        let parsed: serde_json::Value =
            serde_json::from_str(&raw).expect("profile file should be valid JSON");
        let obj = parsed
            .as_object()
            .expect("profile JSON should be an object");

        // Strictly verify only the five non-sensitive keys are persisted.
        assert_eq!(obj.len(), 5);
        assert_eq!(
            obj.get("gatewayUrl").and_then(|v| v.as_str()),
            Some("https://192.168.1.1")
        );
        assert_eq!(obj.get("username").and_then(|v| v.as_str()), Some("admin"));
        assert_eq!(
            obj.get("hasSavedPassword").and_then(|v| v.as_bool()),
            Some(true)
        );
        assert_eq!(
            obj.get("loginPath").and_then(|v| v.as_str()),
            Some("/PLDTadminLogin")
        );
        assert_eq!(
            obj.get("adapterId").and_then(|v| v.as_str()),
            Some("zte_lua_v9")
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
            login_path: None,
            adapter_id: None,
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

    #[test]
    fn migrates_legacy_profile_json_to_profiles_json_once() {
        let temp = TempDirGuard::new("migrate-legacy");
        let legacy_path = temp.profile_path();
        let profiles_path = temp.path.join(PROFILES_FILE_NAME);

        let legacy = SavedProfile {
            gateway_url: "https://192.168.1.1/".into(),
            username: " admin ".into(),
            has_saved_password: true,
            login_path: None,
            adapter_id: None,
        };
        write_profile_to(&legacy_path, &legacy).expect("legacy profile write should succeed");
        assert!(!profiles_path.exists());

        let store =
            load_saved_profiles_from_dir(&temp.path).expect("migration should succeed cleanly");
        assert!(profiles_path.exists());
        assert_eq!(store.profiles.len(), 1);
        let migrated = &store.profiles[0];
        assert_eq!(
            store.active_profile_id.as_deref(),
            Some(migrated.id.as_str())
        );
        assert_eq!(migrated.gateway_url, "https://192.168.1.1");
        assert_eq!(migrated.username, "admin");
        assert_eq!(migrated.name, "Router (192.168.1.1)");
        assert!(migrated.has_saved_password);
        assert_eq!(migrated.last_connected_at, None);
        assert_eq!(migrated.login_path, None);
        assert_eq!(migrated.adapter_id, None);

        // Verify zero-secret camelCase JSON schema on disk.
        let raw = fs::read_to_string(&profiles_path).expect("profiles.json should exist");
        let parsed: serde_json::Value =
            serde_json::from_str(&raw).expect("profiles.json should be valid JSON");
        assert!(parsed.get("activeProfileId").is_some());
        let first = parsed["profiles"][0]
            .as_object()
            .expect("profile entry should be an object");
        assert_eq!(first.len(), 8);
        assert!(first.contains_key("id"));
        assert!(first.contains_key("name"));
        assert!(first.contains_key("gatewayUrl"));
        assert!(first.contains_key("username"));
        assert!(first.contains_key("hasSavedPassword"));
        assert!(first.contains_key("lastConnectedAt"));
        assert!(first.contains_key("loginPath"));
        assert!(first.contains_key("adapterId"));
        assert!(!first.contains_key("password"));
        assert!(!first.contains_key("secret"));
        assert!(!first.contains_key("token"));

        // Deleting the migrated profile leaves an empty profiles.json so legacy profile.json
        // is NOT re-migrated on subsequent loads.
        let removed = delete_saved_profile_by_id_in_dir(&temp.path, &migrated.id)
            .expect("delete should succeed");
        assert_eq!(removed, Some(migrated.clone()));

        let reloaded =
            load_saved_profiles_from_dir(&temp.path).expect("reload after delete should succeed");
        assert!(reloaded.profiles.is_empty());
        assert_eq!(reloaded.active_profile_id, None);
    }

    #[test]
    fn multi_profile_crud_and_active_profile_switching() {
        let temp = TempDirGuard::new("multi-crud");

        let home = upsert_saved_profile_in_dir(
            &temp.path,
            SavedRouterProfile {
                id: String::new(),
                name: "  Home Main  ".into(),
                gateway_url: "https://192.168.1.1/".into(),
                username: " admin ".into(),
                has_saved_password: true,
                last_connected_at: Some(1_700_000_000_000),
                login_path: Some(" /PLDTadminLogin/ ".into()),
                adapter_id: Some(" zte_lua_v9 ".into()),
            },
        )
        .expect("creating home profile should succeed");
        assert!(!home.id.is_empty());
        assert_eq!(home.name, "Home Main");
        assert_eq!(home.gateway_url, "https://192.168.1.1");
        assert_eq!(home.username, "admin");
        assert_eq!(home.login_path.as_deref(), Some("/PLDTadminLogin"));
        assert_eq!(home.adapter_id.as_deref(), Some("zte_lua_v9"));

        let office = upsert_saved_profile_in_dir(
            &temp.path,
            SavedRouterProfile {
                id: String::new(),
                name: "Office Mesh".into(),
                gateway_url: "https://192.168.100.1".into(),
                username: "adminpldt".into(),
                has_saved_password: false,
                last_connected_at: None,
                login_path: Some("/".into()),
                adapter_id: None,
            },
        )
        .expect("creating office profile should succeed");
        assert_ne!(home.id, office.id);
        assert_eq!(office.login_path, None);
        assert_eq!(office.adapter_id, None);

        let store = load_saved_profiles_from_dir(&temp.path).unwrap();
        assert_eq!(store.profiles.len(), 2);
        assert_eq!(store.active_profile_id.as_deref(), Some(office.id.as_str()));

        // Touching last_connected_at on home marks it active again and can backfill adapter_id.
        let touched_home = touch_profile_last_connected_in_dir(
            &temp.path,
            &home.id,
            1_750_000_000_000,
            Some("zte_lua_v9"),
        )
        .unwrap()
        .expect("home profile should be updated");
        assert_eq!(touched_home.last_connected_at, Some(1_750_000_000_000));
        assert_eq!(touched_home.adapter_id.as_deref(), Some("zte_lua_v9"));

        // Legacy active helper returns home including login_path and adapter_id.
        let active_legacy = load_active_saved_profile_in_dir(&temp.path)
            .unwrap()
            .expect("active profile should exist");
        assert_eq!(active_legacy.gateway_url, "https://192.168.1.1");
        assert_eq!(active_legacy.username, "admin");
        assert_eq!(active_legacy.login_path.as_deref(), Some("/PLDTadminLogin"));
        assert_eq!(active_legacy.adapter_id.as_deref(), Some("zte_lua_v9"));

        // Upserting by matching (gateway_url, username) preserves existing id and last_connected_at.
        let updated_home = upsert_saved_profile_in_dir(
            &temp.path,
            SavedRouterProfile {
                id: String::new(),
                name: "Home Main".into(),
                gateway_url: "https://192.168.1.1".into(),
                username: "admin".into(),
                has_saved_password: true,
                last_connected_at: None,
                login_path: Some("/fh".into()),
                adapter_id: Some("zte_lua_v9".into()),
            },
        )
        .unwrap();
        assert_eq!(updated_home.id, home.id);
        assert_eq!(updated_home.name, "Home Main");
        assert_eq!(updated_home.last_connected_at, Some(1_750_000_000_000));
        assert_eq!(updated_home.login_path.as_deref(), Some("/fh"));

        // Deleting active profile promotes remaining profile.
        delete_active_saved_profile_in_dir(&temp.path).unwrap();
        let after_delete = load_saved_profiles_from_dir(&temp.path).unwrap();
        assert_eq!(after_delete.profiles.len(), 1);
        assert_eq!(after_delete.profiles[0].id, office.id);
        assert_eq!(
            after_delete.active_profile_id.as_deref(),
            Some(office.id.as_str())
        );
    }

    #[test]
    fn upsert_rejects_invalid_gateway_name_or_username() {
        let temp = TempDirGuard::new("invalid-upsert");

        let bad_gw = upsert_saved_profile_in_dir(
            &temp.path,
            SavedRouterProfile {
                id: String::new(),
                name: "Public".into(),
                gateway_url: "https://8.8.8.8".into(),
                username: "admin".into(),
                has_saved_password: false,
                last_connected_at: None,
                login_path: None,
                adapter_id: None,
            },
        );
        assert!(matches!(bad_gw, Err(RouterError::InvalidGateway(_))));

        let bad_name = upsert_saved_profile_in_dir(
            &temp.path,
            SavedRouterProfile {
                id: String::new(),
                name: "   ".into(),
                gateway_url: "https://192.168.1.1".into(),
                username: "admin".into(),
                has_saved_password: false,
                last_connected_at: None,
                login_path: None,
                adapter_id: None,
            },
        );
        assert!(matches!(bad_name, Err(RouterError::ValidationError(_))));

        let bad_user = upsert_saved_profile_in_dir(
            &temp.path,
            SavedRouterProfile {
                id: String::new(),
                name: "Home".into(),
                gateway_url: "https://192.168.1.1".into(),
                username: "admin\n".into(),
                has_saved_password: false,
                last_connected_at: None,
                login_path: None,
                adapter_id: None,
            },
        );
        assert!(matches!(bad_user, Err(RouterError::ValidationError(_))));

        let bad_login_path = upsert_saved_profile_in_dir(
            &temp.path,
            SavedRouterProfile {
                id: String::new(),
                name: "Home".into(),
                gateway_url: "https://192.168.1.1".into(),
                username: "admin".into(),
                has_saved_password: false,
                last_connected_at: None,
                login_path: Some("/../secret".into()),
                adapter_id: None,
            },
        );
        assert!(matches!(
            bad_login_path,
            Err(RouterError::ValidationError(_))
        ));
    }

    #[test]
    fn loads_legacy_profiles_json_without_login_path_or_adapter_id() {
        let temp = TempDirGuard::new("legacy-profiles-schema");
        let profiles_path = temp.path.join(PROFILES_FILE_NAME);
        fs::create_dir_all(&temp.path).expect("temp dir should be created");

        let legacy_json = r#"{
            "activeProfileId": "profile-legacy1",
            "profiles": [
                {
                    "id": "profile-legacy1",
                    "name": "Home F670L",
                    "gatewayUrl": "https://192.168.1.1",
                    "username": "adminpldt",
                    "hasSavedPassword": true,
                    "lastConnectedAt": 1700000000000
                }
            ]
        }"#;
        fs::write(&profiles_path, legacy_json).expect("legacy profiles.json should be written");

        let store = load_saved_profiles_from_dir(&temp.path)
            .expect("existing v1.1 profiles.json should load cleanly");
        assert_eq!(store.active_profile_id.as_deref(), Some("profile-legacy1"));
        assert_eq!(store.profiles.len(), 1);
        assert_eq!(store.profiles[0].login_path, None);
        assert_eq!(store.profiles[0].adapter_id, None);
    }

    #[test]
    fn persists_and_clears_login_path_on_saved_profiles() {
        let temp = TempDirGuard::new("login-path-persist");

        let saved = upsert_saved_profile_in_dir(
            &temp.path,
            SavedRouterProfile {
                id: String::new(),
                name: "PLDT Fiber".into(),
                gateway_url: "https://192.168.1.1".into(),
                username: "adminpldt".into(),
                has_saved_password: true,
                last_connected_at: None,
                login_path: Some("/PLDTadminLogin/".into()),
                adapter_id: Some("zte_lua_v9".into()),
            },
        )
        .expect("saving profile with login_path should succeed");
        assert_eq!(saved.login_path.as_deref(), Some("/PLDTadminLogin"));
        assert_eq!(saved.adapter_id.as_deref(), Some("zte_lua_v9"));

        // Reload from disk to confirm persistence.
        let reloaded = load_saved_profiles_from_dir(&temp.path).expect("reload should succeed");
        assert_eq!(
            reloaded.profiles[0].login_path.as_deref(),
            Some("/PLDTadminLogin")
        );
        assert_eq!(
            reloaded.profiles[0].adapter_id.as_deref(),
            Some("zte_lua_v9")
        );

        // Clearing login_path back to root "/" persists None.
        let cleared = upsert_saved_profile_in_dir(
            &temp.path,
            SavedRouterProfile {
                id: saved.id.clone(),
                name: "PLDT Fiber".into(),
                gateway_url: "https://192.168.1.1".into(),
                username: "adminpldt".into(),
                has_saved_password: true,
                last_connected_at: None,
                login_path: Some("/".into()),
                adapter_id: Some("zte_lua_v9".into()),
            },
        )
        .expect("clearing login_path should succeed");
        assert_eq!(cleared.login_path, None);

        let reloaded_after_clear =
            load_saved_profiles_from_dir(&temp.path).expect("reload should succeed");
        assert_eq!(reloaded_after_clear.profiles[0].login_path, None);
    }
}
