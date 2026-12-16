pub mod adapters;
pub mod commands;
pub mod error;
pub mod models;
pub mod security;
pub mod state;
pub mod tray;

use std::time::Duration;

use tauri::{Manager, RunEvent, WindowEvent};

use crate::state::AppState;
use crate::tray::TrayState;

const EXIT_LOGOUT_TIMEOUT: Duration = Duration::from_secs(2);

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .manage(AppState::new())
        .manage(TrayState::new())
        .setup(|app| {
            tray::init_tray(app.handle())?;
            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                let tray_state = window.app_handle().state::<TrayState>();
                if tray_state.is_minimize_to_tray() {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::connect_router,
            commands::connect_saved_router,
            commands::disconnect_router,
            commands::get_saved_profile,
            commands::clear_saved_profile,
            commands::fetch_dashboard_state,
            commands::get_parental_controls,
            commands::save_parental_control,
            commands::delete_parental_control,
            commands::get_wlan_mac_filter_state,
            commands::set_wlan_mac_filter_policy,
            commands::save_wlan_mac_filter_rule,
            commands::delete_wlan_mac_filter_rule,
            commands::update_wifi_network,
            commands::get_wifi_advanced_settings,
            commands::set_wifi_radio_enabled,
            commands::set_band_steering_enabled,
            commands::set_isolate_all_ssid,
            commands::set_wps_enabled,
            commands::trigger_channel_refresh,
            commands::scan_surrounding_wifi,
            commands::get_network_telemetry,
            commands::change_admin_password,
            commands::set_minimize_to_tray,
            commands::update_tray_status,
            commands::open_project_link,
            commands::reboot_router,
        ])
        .build(tauri::generate_context!())
        .expect("error while building tauri application");

    app.run(|app_handle, event| {
        if matches!(event, RunEvent::Exit) {
            let state = app_handle.state::<AppState>();
            tauri::async_runtime::block_on(state.best_effort_logout(EXIT_LOGOUT_TIMEOUT));
        }
    });
}
