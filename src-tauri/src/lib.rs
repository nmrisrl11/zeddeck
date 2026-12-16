pub mod adapters;
pub mod commands;
pub mod error;
pub mod models;
pub mod security;
pub mod state;

use std::time::Duration;

use tauri::{Manager, RunEvent};

use crate::state::AppState;

const EXIT_LOGOUT_TIMEOUT: Duration = Duration::from_secs(2);

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .manage(AppState::new())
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
            commands::update_wifi_network,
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
