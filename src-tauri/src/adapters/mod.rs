use std::future::Future;
use std::pin::Pin;

use crate::error::RouterError;
use crate::models::{
    ConnectedDevice, RouterInfo, RouterStatus, WifiNetwork, WifiUpdatePayload,
};

pub mod zte_f670l;

/// Heap-allocated, `Send` future alias so [`RouterAdapter`] remains object-safe
/// (`Arc<dyn RouterAdapter>`) for Tauri managed state without requiring a
/// proc-macro dependency.
pub type BoxFuture<'a, T> = Pin<Box<dyn Future<Output = T> + Send + 'a>>;

/// Model-agnostic contract for local router adapters.
///
/// All model-specific HTTP endpoints, authentication challenges, CSRF/session
/// token rotation, and XML/JSON response parsing must remain isolated inside
/// adapter implementations (such as [`zte_f670l`]).
pub trait RouterAdapter: Send + Sync {
    fn login<'a>(
        &'a self,
        gateway: &'a str,
        username: &'a str,
        password: &'a str,
    ) -> BoxFuture<'a, Result<RouterInfo, RouterError>>;

    fn logout(&self) -> BoxFuture<'_, Result<(), RouterError>>;

    fn get_status(&self) -> BoxFuture<'_, Result<RouterStatus, RouterError>>;

    fn get_connected_devices(&self) -> BoxFuture<'_, Result<Vec<ConnectedDevice>, RouterError>>;

    fn get_wifi_networks(&self) -> BoxFuture<'_, Result<Vec<WifiNetwork>, RouterError>>;

    fn update_wifi_network<'a>(
        &'a self,
        payload: WifiUpdatePayload,
    ) -> BoxFuture<'a, Result<(), RouterError>>;

    fn reboot(&self) -> BoxFuture<'_, Result<(), RouterError>>;
}
