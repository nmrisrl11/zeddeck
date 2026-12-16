use std::sync::Mutex;
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use tauri::AppHandle;
use tauri_plugin_notification::{NotificationExt, PermissionState};

use crate::error::RouterError;

/// Maximum Unicode character length allowed for a native OS notification title.
pub const MAX_NOTIFICATION_TITLE_CHARS: usize = 80;

/// Maximum Unicode character length allowed for a native OS notification body.
pub const MAX_NOTIFICATION_BODY_CHARS: usize = 240;

/// Minimum interval between consecutive native OS notifications to prevent burst spam.
pub const MIN_NOTIFICATION_INTERVAL: Duration = Duration::from_secs(2);

/// Capability and permission status for native OS desktop notifications.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NotificationStatus {
    pub supported: bool,
    pub permission: String,
}

/// Managed Tauri state that rate-limits native OS notification bursts.
pub struct NotificationState {
    last_sent_at: Mutex<Option<Instant>>,
    min_interval: Duration,
}

impl Default for NotificationState {
    fn default() -> Self {
        Self::new()
    }
}

impl NotificationState {
    /// Creates a new rate limiter with the default 2-second burst cooldown.
    pub fn new() -> Self {
        Self::with_interval(MIN_NOTIFICATION_INTERVAL)
    }

    /// Creates a rate limiter with a custom minimum interval (primarily for tests).
    pub fn with_interval(min_interval: Duration) -> Self {
        Self {
            last_sent_at: Mutex::new(None),
            min_interval,
        }
    }

    /// Attempts to claim a notification slot at `now`.
    ///
    /// Returns `true` if a toast may be shown (recording `now`), or `false` if a
    /// toast was already sent within `min_interval`.
    pub fn try_acquire_at(&self, now: Instant) -> bool {
        let mut guard = self
            .last_sent_at
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);

        if let Some(last) = *guard
            && now.saturating_duration_since(last) < self.min_interval
        {
            return false;
        }

        *guard = Some(now);
        true
    }

    /// Attempts to claim a notification slot using the current monotonic clock.
    pub fn try_acquire(&self) -> bool {
        self.try_acquire_at(Instant::now())
    }
}

/// Strips control characters (converting newlines/tabs into spaces), trims outer
/// whitespace, collapses repeated spaces, and clamps length to `max_chars`.
pub fn sanitize_notification_text(raw: &str, max_chars: usize) -> String {
    let mut cleaned = String::with_capacity(raw.len().min(max_chars));
    let mut prev_space = false;

    for ch in raw.chars() {
        let mapped = match ch {
            '\n' | '\r' | '\t' => Some(' '),
            c if c.is_control() => None,
            c => Some(c),
        };

        if let Some(c) = mapped {
            if c.is_whitespace() {
                if !prev_space && !cleaned.is_empty() {
                    cleaned.push(' ');
                    prev_space = true;
                }
            } else {
                cleaned.push(c);
                prev_space = false;
            }
        }
    }

    let trimmed = cleaned.trim();
    trimmed
        .chars()
        .take(max_chars)
        .collect::<String>()
        .trim_end()
        .to_string()
}

/// Validates and sanitizes a `(title, body)` pair prior to native OS dispatch.
pub fn validate_notification_content(
    title: &str,
    body: &str,
) -> Result<(String, String), RouterError> {
    let clean_title = sanitize_notification_text(title, MAX_NOTIFICATION_TITLE_CHARS);
    if clean_title.is_empty() {
        return Err(RouterError::ValidationError(
            "Notification title cannot be empty.".into(),
        ));
    }

    let clean_body = sanitize_notification_text(body, MAX_NOTIFICATION_BODY_CHARS);
    if clean_body.is_empty() {
        return Err(RouterError::ValidationError(
            "Notification body cannot be empty.".into(),
        ));
    }

    Ok((clean_title, clean_body))
}

fn permission_state_label(state: PermissionState) -> &'static str {
    match state {
        PermissionState::Granted => "granted",
        PermissionState::Denied => "denied",
        PermissionState::Prompt | PermissionState::PromptWithRationale => "prompt",
    }
}

/// Returns whether native desktop notifications are supported and their current OS permission state.
pub fn get_native_notification_status(app: &AppHandle) -> NotificationStatus {
    match app.notification().permission_state() {
        Ok(state) => NotificationStatus {
            supported: true,
            permission: permission_state_label(state).to_string(),
        },
        Err(_) => NotificationStatus {
            supported: false,
            permission: "denied".to_string(),
        },
    }
}

/// Sanitizes, rate-limits, and dispatches a native OS desktop toast notification.
///
/// Returns `Ok(true)` when a toast was dispatched, or `Ok(false)` when suppressed
/// by the 2-second burst rate limiter.
pub fn send_native_notification(
    app: &AppHandle,
    state: &NotificationState,
    title: &str,
    body: &str,
) -> Result<bool, RouterError> {
    let (clean_title, clean_body) = validate_notification_content(title, body)?;

    if !state.try_acquire() {
        return Ok(false);
    }

    app.notification()
        .builder()
        .title(&clean_title)
        .body(&clean_body)
        .show()
        .map_err(|_| {
            RouterError::HttpError(
                "Could not display a native OS notification on this system.".into(),
            )
        })?;

    Ok(true)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sanitize_strips_control_chars_and_clamps_length() {
        let raw = "  New\x00 Device\r\nJoined\t\x1b[31mLAN  ";
        let sanitized = sanitize_notification_text(raw, MAX_NOTIFICATION_TITLE_CHARS);
        assert_eq!(sanitized, "New Device Joined [31mLAN");

        let long_title = "x".repeat(120);
        assert_eq!(
            sanitize_notification_text(&long_title, MAX_NOTIFICATION_TITLE_CHARS)
                .chars()
                .count(),
            MAX_NOTIFICATION_TITLE_CHARS
        );

        let long_body = "y".repeat(320);
        assert_eq!(
            sanitize_notification_text(&long_body, MAX_NOTIFICATION_BODY_CHARS)
                .chars()
                .count(),
            MAX_NOTIFICATION_BODY_CHARS
        );
    }

    #[test]
    fn validate_rejects_blank_or_control_only_fields() {
        assert!(matches!(
            validate_notification_content("   \x00\x07 ", "Body"),
            Err(RouterError::ValidationError(_))
        ));
        assert!(matches!(
            validate_notification_content("Title", "\n\t\r"),
            Err(RouterError::ValidationError(_))
        ));

        let (title, body) =
            validate_notification_content("  Unknown Device  ", "MAC AA:BB:CC:DD:EE:FF joined\n5G")
                .expect("valid content should pass");
        assert_eq!(title, "Unknown Device");
        assert_eq!(body, "MAC AA:BB:CC:DD:EE:FF joined 5G");
    }

    #[test]
    fn notification_state_throttles_bursts_within_two_seconds() {
        let limiter = NotificationState::new();
        let t0 = Instant::now();

        assert!(limiter.try_acquire_at(t0));
        assert!(!limiter.try_acquire_at(t0 + Duration::from_millis(500)));
        assert!(!limiter.try_acquire_at(t0 + Duration::from_millis(1999)));
        assert!(limiter.try_acquire_at(t0 + Duration::from_secs(2)));
        assert!(!limiter.try_acquire_at(t0 + Duration::from_secs(3)));
        assert!(limiter.try_acquire_at(t0 + Duration::from_secs(4)));
    }

    #[test]
    fn notification_status_serializes_camel_case() {
        let status = NotificationStatus {
            supported: true,
            permission: "granted".into(),
        };
        let json = serde_json::to_value(&status).expect("NotificationStatus should serialize");
        assert_eq!(json["supported"], true);
        assert_eq!(json["permission"], "granted");
    }
}
