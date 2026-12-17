mod adapters;
mod commands;
mod diagnostics;
mod error;
mod models;
mod notifications;
mod security;
mod state;
mod tray;
mod updater;
mod wol;

use std::time::Duration;

use tauri::{Manager, RunEvent, WindowEvent};
use tauri_plugin_autostart::MacosLauncher;

use crate::notifications::NotificationState;
use crate::state::AppState;
use crate::tray::TrayState;

const EXIT_LOGOUT_TIMEOUT: Duration = Duration::from_secs(2);
const MINIMIZED_ARG: &str = "--minimized";

fn should_start_minimized<I, S>(args: I) -> bool
where
    I: IntoIterator<Item = S>,
    S: AsRef<str>,
{
    args.into_iter().any(|arg| arg.as_ref() == MINIMIZED_ARG)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let start_minimized = should_start_minimized(std::env::args().skip(1));

    let app = tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_autostart::init(
            MacosLauncher::LaunchAgent,
            Some(vec![MINIMIZED_ARG]),
        ))
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(AppState::new())
        .manage(TrayState::new())
        .manage(NotificationState::new())
        .setup(move |app| {
            tray::init_tray(app.handle())?;
            if let Some(window) = start_minimized
                .then(|| app.get_webview_window("main"))
                .flatten()
            {
                let _ = window.hide();
            }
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
            commands::connect_saved_profile,
            commands::disconnect_router,
            commands::get_saved_profile,
            commands::get_saved_profiles,
            commands::save_router_profile,
            commands::delete_router_profile,
            commands::clear_saved_profile,
            commands::fetch_dashboard_state,
            commands::get_parental_controls,
            commands::save_parental_control,
            commands::delete_parental_control,
            commands::get_wlan_mac_filter_state,
            commands::set_wlan_mac_filter_policy,
            commands::save_wlan_mac_filter_rule,
            commands::delete_wlan_mac_filter_rule,
            commands::get_port_forwarding_rules,
            commands::save_port_forwarding_rule,
            commands::delete_port_forwarding_rule,
            commands::get_dhcp_state,
            commands::save_dhcp_static_lease,
            commands::delete_dhcp_static_lease,
            commands::get_wifi_rf_configs,
            commands::update_wifi_rf_config,
            commands::get_router_security_state,
            commands::update_dmz_config,
            commands::update_firewall_config,
            commands::update_upnp_config,
            commands::get_url_filter_state,
            commands::set_url_filter_policy,
            commands::save_url_filter_rule,
            commands::delete_url_filter_rule,
            commands::run_router_diagnostic,
            commands::get_router_logs,
            commands::get_ddns_config,
            commands::update_ddns_config,
            commands::update_wifi_network,
            commands::get_wifi_advanced_settings,
            commands::set_wifi_radio_enabled,
            commands::set_wifi_radio_schedule,
            commands::set_band_steering_enabled,
            commands::update_band_steering_config,
            commands::set_isolate_all_ssid,
            commands::set_wps_enabled,
            commands::trigger_channel_refresh,
            commands::scan_surrounding_wifi,
            commands::get_network_telemetry,
            commands::get_pon_optical_info,
            commands::change_admin_password,
            commands::set_minimize_to_tray,
            commands::update_tray_status,
            commands::get_native_notification_status,
            commands::send_native_notification,
            commands::get_autostart_enabled,
            commands::set_autostart_enabled,
            commands::check_for_app_update,
            commands::install_app_update,
            commands::send_wake_on_lan,
            commands::run_local_diagnostic,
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn detects_minimized_startup_flag() {
        assert!(!should_start_minimized(Vec::<&str>::new()));
        assert!(!should_start_minimized(["--other", "minimized"]));
        assert!(should_start_minimized(["--minimized"]));
        assert!(should_start_minimized(["--foo", "--minimized", "--bar"]));
    }
}
