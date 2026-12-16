use std::sync::Mutex;
use std::sync::atomic::{AtomicBool, Ordering};

use tauri::menu::{MenuBuilder, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Manager, Wry};

/// Stable Tauri identifier for ZedDeck's system tray icon.
pub const TRAY_ID: &str = "zeddeck-tray";

/// Default tray tooltip and menu status text shown before connecting to a router.
pub const DEFAULT_STATUS_LABEL: &str = "ZedDeck — Disconnected";

const MENU_STATUS_ID: &str = "tray_status";
const MENU_TOGGLE_ID: &str = "tray_toggle_window";
const MENU_QUIT_ID: &str = "tray_quit";
const MAX_STATUS_LABEL_CHARS: usize = 120;

/// Managed Tauri state for desktop system tray behavior and live status text.
pub struct TrayState {
    minimize_to_tray: AtomicBool,
    status_item: Mutex<Option<MenuItem<Wry>>>,
}

impl Default for TrayState {
    fn default() -> Self {
        Self::new()
    }
}

impl TrayState {
    /// Creates a new `TrayState` with `minimize_to_tray` disabled by default.
    pub fn new() -> Self {
        Self {
            minimize_to_tray: AtomicBool::new(false),
            status_item: Mutex::new(None),
        }
    }

    /// Returns whether closing the main window should hide it to the system tray.
    pub fn is_minimize_to_tray(&self) -> bool {
        self.minimize_to_tray.load(Ordering::Relaxed)
    }

    /// Updates whether closing the main window should hide it to the system tray.
    pub fn set_minimize_to_tray(&self, enabled: bool) {
        self.minimize_to_tray.store(enabled, Ordering::Relaxed);
    }

    fn set_status_item(&self, item: MenuItem<Wry>) {
        if let Ok(mut guard) = self.status_item.lock() {
            *guard = Some(item);
        }
    }

    /// Updates both the tray tooltip and the informational status menu item text.
    pub fn update_status(&self, app: &AppHandle, raw_label: &str) {
        let label = sanitize_tray_label(raw_label);

        if let Ok(guard) = self.status_item.lock()
            && let Some(item) = guard.as_ref()
        {
            let _ = item.set_text(&label);
        }

        if let Some(tray) = app.tray_by_id(TRAY_ID) {
            let _ = tray.set_tooltip(Some(label.as_str()));
        }
    }
}

/// Sanitizes tray status text by stripping control characters, trimming whitespace,
/// clamping length, and falling back to [`DEFAULT_STATUS_LABEL`] when empty.
pub fn sanitize_tray_label(raw: &str) -> String {
    let cleaned: String = raw
        .chars()
        .filter(|ch| !ch.is_control())
        .collect::<String>();
    let trimmed = cleaned.trim();
    if trimmed.is_empty() {
        return DEFAULT_STATUS_LABEL.to_string();
    }
    trimmed.chars().take(MAX_STATUS_LABEL_CHARS).collect()
}

/// Restores, unhides, and focuses the primary `"main"` application window.
pub fn show_and_focus_main_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

/// Toggles the `"main"` application window between hidden and visible/focused.
fn toggle_main_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let is_visible = window.is_visible().unwrap_or(false);
        let is_minimized = window.is_minimized().unwrap_or(false);
        if is_visible && !is_minimized {
            let _ = window.hide();
        } else {
            let _ = window.unminimize();
            let _ = window.show();
            let _ = window.set_focus();
        }
    }
}

/// Initializes the cross-platform system tray icon and context menu.
///
/// Clicking the tray icon restores and focuses the main window. Choosing
/// **Quit ZedDeck** calls `app.exit(0)` so `RunEvent::Exit` still runs
/// `best_effort_logout` before process termination.
pub fn init_tray(app: &AppHandle) -> tauri::Result<()> {
    let status_item = MenuItem::with_id(
        app,
        MENU_STATUS_ID,
        DEFAULT_STATUS_LABEL,
        false,
        None::<&str>,
    )?;
    let toggle_item = MenuItem::with_id(
        app,
        MENU_TOGGLE_ID,
        "Show / Hide ZedDeck",
        true,
        None::<&str>,
    )?;
    let quit_item = MenuItem::with_id(app, MENU_QUIT_ID, "Quit ZedDeck", true, None::<&str>)?;

    let menu = MenuBuilder::new(app)
        .item(&status_item)
        .separator()
        .item(&toggle_item)
        .separator()
        .item(&quit_item)
        .build()?;

    app.state::<TrayState>().set_status_item(status_item);

    let mut builder = TrayIconBuilder::with_id(TRAY_ID)
        .menu(&menu)
        .tooltip(DEFAULT_STATUS_LABEL)
        .show_menu_on_left_click(false)
        .on_menu_event(|app_handle, event| match event.id.as_ref() {
            MENU_TOGGLE_ID => toggle_main_window(app_handle),
            MENU_QUIT_ID => app_handle.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| match event {
            TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            }
            | TrayIconEvent::DoubleClick {
                button: MouseButton::Left,
                ..
            } => {
                show_and_focus_main_window(tray.app_handle());
            }
            _ => {}
        });

    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }

    builder.build(app)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tray_state_defaults_minimize_to_tray_false_and_toggles() {
        let state = TrayState::new();
        assert!(!state.is_minimize_to_tray());

        state.set_minimize_to_tray(true);
        assert!(state.is_minimize_to_tray());

        state.set_minimize_to_tray(false);
        assert!(!state.is_minimize_to_tray());
    }

    #[test]
    fn sanitize_tray_label_handles_empty_control_chars_and_length() {
        assert_eq!(sanitize_tray_label(""), DEFAULT_STATUS_LABEL);
        assert_eq!(sanitize_tray_label("   \n\t  "), DEFAULT_STATUS_LABEL);
        assert_eq!(
            sanitize_tray_label("  ZedDeck — 4 devices online\r\n "),
            "ZedDeck — 4 devices online"
        );

        let long = "a".repeat(200);
        assert_eq!(
            sanitize_tray_label(&long).chars().count(),
            MAX_STATUS_LABEL_CHARS
        );
    }
}
