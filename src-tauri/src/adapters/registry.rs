use std::sync::Arc;

use url::Url;

use crate::adapters::RouterAdapter;
use crate::adapters::zte_f670l::ZteF670lAdapter;
use crate::error::RouterError;
use crate::security;

/// Canonical adapter identifier for the ZTE Lua/XML (`V9+`) router family.
pub(crate) const ZTE_LUA_V9_ADAPTER_ID: &str = "zte_lua_v9";

/// Human-readable label for the ZTE Lua/XML (`V9+`) router family.
pub(crate) const ZTE_LUA_V9_ADAPTER_LABEL: &str = "ZTE Lua/XML (V9+)";

/// Static metadata describing a supported router adapter family.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) struct AdapterDescriptor {
    pub id: &'static str,
    pub label: &'static str,
    pub vendor: &'static str,
    pub supported_models: &'static [&'static str],
}

const REGISTERED_ADAPTERS: &[AdapterDescriptor] = &[AdapterDescriptor {
    id: ZTE_LUA_V9_ADAPTER_ID,
    label: ZTE_LUA_V9_ADAPTER_LABEL,
    vendor: "ZTE",
    supported_models: &["F670L", "F670", "F680", "F6600P", "F6605P"],
}];

/// Returns the static list of all router adapter families registered in this build.
pub(crate) fn registered_adapters() -> &'static [AdapterDescriptor] {
    REGISTERED_ADAPTERS
}

/// Formats a concise human-readable summary of all registered adapter families for error copy.
fn supported_families_summary() -> String {
    registered_adapters()
        .iter()
        .map(|desc| {
            format!(
                "{} [{}] ({}: {})",
                desc.label,
                desc.id,
                desc.vendor,
                desc.supported_models.join(", ")
            )
        })
        .collect::<Vec<_>>()
        .join("; ")
}

/// Returns `true` if a `GET /?_type=loginData&_tag=login_entry` response matches
/// the ZTE Lua/XML (`V9+`) JSON login bootstrap schema.
pub(crate) fn is_zte_lua_login_entry_response(status_code: u16, body: &str) -> bool {
    if !(200..=299).contains(&status_code) {
        return false;
    }

    let trimmed = body.trim();
    if !trimmed.starts_with('{') {
        return false;
    }

    let Ok(serde_json::Value::Object(map)) = serde_json::from_str::<serde_json::Value>(trimmed)
    else {
        return false;
    };

    const ZTE_LOGIN_ENTRY_KEYS: &[&str] = &[
        "sess_token",
        "login_need_refresh",
        "loginErrMsg",
        "lockingTime",
        "promptMsg",
    ];
    ZTE_LOGIN_ENTRY_KEYS
        .iter()
        .any(|key| map.contains_key(*key))
}

/// Returns `true` if a gateway HTML shell response contains ZTE Lua/XML (`V9+`)
/// web panel markers (distinct from Huawei, FiberHome, or generic HTTP servers).
pub(crate) fn is_zte_lua_shell_html(status_code: u16, body: &str) -> bool {
    if !(200..=299).contains(&status_code) {
        return false;
    }

    let has_direct_marker = body.contains("_type=loginData")
        || body.contains("_tag=login_entry")
        || body.contains("_tag=login_token")
        || body.contains("_sessionTmpToken")
        || body.contains("_sessionTOKEN")
        || body.contains("commConf = JSON.parse")
        || body.contains("commConf=JSON.parse");

    if has_direct_marker {
        return true;
    }

    body.contains("login_entry")
        && (body.contains("asyEncode") || body.contains("setEncode") || body.contains("getEncode"))
}

fn build_probe_login_entry_url(base_url: &Url, ts_ms: u64) -> Url {
    let mut url = base_url.clone();
    url.set_path("/");
    url.set_fragment(None);
    let ts_str = ts_ms.to_string();
    url.query_pairs_mut().clear().extend_pairs(&[
        ("_type", "loginData"),
        ("_tag", "login_entry"),
        ("_", ts_str.as_str()),
    ]);
    url
}

fn build_probe_shell_url(base_url: &Url, path: &str) -> Url {
    let mut url = base_url.clone();
    url.set_query(None);
    url.set_fragment(None);
    url.set_path(path);
    url
}

/// Non-destructively probes a validated RFC1918 local gateway without sending credentials
/// and returns the matching registered adapter ID (or `RouterError::UnsupportedRouter`
/// when the gateway is reachable but not a supported router family).
///
/// Security invariant: Strictly uses `security::validate_gateway_url` and
/// `security::build_lan_http_client` (RFC1918 + `.no_proxy()` + `redirect::Policy::none()`).
pub(crate) async fn probe_gateway(
    gateway: &str,
    login_path: Option<&str>,
) -> Result<&'static str, RouterError> {
    let base_url = security::validate_gateway_url(gateway)?;
    let validated_login_path = security::validate_login_path(login_path)?;
    let client = security::build_lan_http_client(&base_url)?;

    let ts_ms = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0);

    // Probe 1: Read-only ZTE Lua/XML login_entry bootstrap endpoint (zero credentials).
    let entry_url = build_probe_login_entry_url(&base_url, ts_ms);
    let entry_resp = client.get(entry_url).send().await?;
    let entry_status = entry_resp.status().as_u16();
    let entry_body = entry_resp.text().await.unwrap_or_default();
    if is_zte_lua_login_entry_response(entry_status, &entry_body) {
        return Ok(ZTE_LUA_V9_ADAPTER_ID);
    }

    // Probe 2: Optional custom login portal shell HTML (if provided) and root `/` shell HTML.
    let mut shell_paths: Vec<&str> = Vec::with_capacity(2);
    if let Some(custom_path) = validated_login_path.as_deref() {
        shell_paths.push(custom_path);
    }
    shell_paths.push("/");

    for path in shell_paths {
        let shell_url = build_probe_shell_url(&base_url, path);
        let shell_resp = client.get(shell_url).send().await?;
        let shell_status = shell_resp.status().as_u16();
        let shell_body = shell_resp.text().await.unwrap_or_default();
        if is_zte_lua_shell_html(shell_status, &shell_body) {
            return Ok(ZTE_LUA_V9_ADAPTER_ID);
        }
    }

    Err(RouterError::UnsupportedRouter(format!(
        "This gateway does not match a supported router family ({}). To request support for another ISP GPON ONT, share an anonymized capture following CONTRIBUTING.md.",
        supported_families_summary()
    )))
}

/// Instantiates a registered [`RouterAdapter`] by its canonical `adapter_id` for `gateway`.
pub(crate) fn create_adapter(
    adapter_id: &str,
    gateway: &str,
) -> Result<Arc<dyn RouterAdapter>, RouterError> {
    match adapter_id.trim() {
        ZTE_LUA_V9_ADAPTER_ID => Ok(Arc::new(ZteF670lAdapter::new(gateway)?)),
        other => Err(RouterError::UnsupportedRouter(format!(
            "Router adapter '{other}' is not supported in this build. Supported families: {}.",
            supported_families_summary()
        ))),
    }
}

#[cfg(test)]
mod tests {
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpListener;

    use super::*;

    async fn spawn_mock_http_server(
        routes: Vec<(&'static str, u16, &'static str, &'static str)>,
        max_requests: usize,
    ) -> (String, tokio::task::JoinHandle<()>) {
        let listener = TcpListener::bind("127.0.0.1:0")
            .await
            .expect("loopback listener should bind");
        let addr = listener.local_addr().expect("local addr should exist");
        let base_url = format!("http://{addr}");

        let handle = tokio::spawn(async move {
            for _ in 0..max_requests {
                let Ok((mut stream, _)) = listener.accept().await else {
                    break;
                };
                let mut buf = [0u8; 4096];
                let n = stream.read(&mut buf).await.unwrap_or(0);
                let req_str = String::from_utf8_lossy(&buf[..n]);
                let req_target = req_str
                    .lines()
                    .next()
                    .and_then(|line| line.split_whitespace().nth(1))
                    .unwrap_or("/");

                let (status, content_type, body) = routes
                    .iter()
                    .find(|(prefix, _, _, _)| req_target.starts_with(*prefix))
                    .map(|(_, s, ct, b)| (*s, *ct, *b))
                    .unwrap_or((404, "text/plain", "Not Found"));

                let reason = match status {
                    200 => "OK",
                    302 => "Found",
                    404 => "Not Found",
                    _ => "Error",
                };
                let response = format!(
                    "HTTP/1.1 {status} {reason}\r\nContent-Type: {content_type}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
                    body.len()
                );
                let _ = stream.write_all(response.as_bytes()).await;
                let _ = stream.shutdown().await;
            }
        });

        (base_url, handle)
    }

    #[test]
    fn registered_adapters_exposes_zte_lua_v9_descriptor() {
        let adapters = registered_adapters();
        assert_eq!(adapters.len(), 1);
        assert_eq!(adapters[0].id, ZTE_LUA_V9_ADAPTER_ID);
        assert_eq!(adapters[0].label, ZTE_LUA_V9_ADAPTER_LABEL);
        assert_eq!(adapters[0].vendor, "ZTE");
        assert!(adapters[0].supported_models.contains(&"F670L"));
        assert!(adapters[0].supported_models.contains(&"F680"));
        assert!(adapters[0].supported_models.contains(&"F6600P"));
    }

    #[test]
    fn detects_zte_lua_login_entry_and_shell_html_without_false_positives() {
        assert!(is_zte_lua_login_entry_response(
            200,
            r#"{"sess_token":"abc123","login_need_refresh":false,"lockingTime":0}"#
        ));
        assert!(is_zte_lua_login_entry_response(
            200,
            r#"{"loginErrMsg":"","promptMsg":""}"#
        ));
        assert!(!is_zte_lua_login_entry_response(
            404,
            r#"{"sess_token":"abc123"}"#
        ));
        assert!(!is_zte_lua_login_entry_response(
            200,
            r#"{"status":"ok","vendor":"other"}"#
        ));
        assert!(!is_zte_lua_login_entry_response(200, "<html>Hello</html>"));

        assert!(is_zte_lua_shell_html(
            200,
            r#"<html><script>commConf = JSON.parse('{"setEncode":true}');</script></html>"#
        ));
        assert!(is_zte_lua_shell_html(
            200,
            r#"<html><script>var _sessionTmpToken = "st123";</script></html>"#
        ));
        assert!(is_zte_lua_shell_html(
            200,
            r#"<html><script>fetch("/?_type=loginData&_tag=login_entry")</script></html>"#
        ));
        // Must not falsely match Huawei, FiberHome, or generic pages.
        assert!(!is_zte_lua_shell_html(
            200,
            r#"<html><title>HG8145V5</title><script src="/html/bbsp/common.js"></script></html>"#
        ));
        assert!(!is_zte_lua_shell_html(
            200,
            r#"<html><title>FiberHome HG6245D</title><form action="/cgi-bin/ajax"></form></html>"#
        ));
        assert!(!is_zte_lua_shell_html(
            200,
            r#"<html><body><h1>Welcome to nginx!</h1></body></html>"#
        ));
        assert!(!is_zte_lua_shell_html(
            404,
            r#"<script>var _sessionTmpToken = "st123";</script>"#
        ));
    }

    #[test]
    fn create_adapter_dispatches_zte_and_rejects_unknown_ids_and_public_ips() {
        let adapter = create_adapter("zte_lua_v9", "https://192.168.1.1")
            .expect("zte_lua_v9 adapter should instantiate");
        assert_eq!(adapter.adapter_id(), ZTE_LUA_V9_ADAPTER_ID);
        assert_eq!(adapter.adapter_label(), ZTE_LUA_V9_ADAPTER_LABEL);
        assert_eq!(adapter.capabilities().adapter_id, ZTE_LUA_V9_ADAPTER_ID);

        let http_adapter = create_adapter("zte_lua_v9", "http://192.168.100.1")
            .expect("http RFC1918 gateway should instantiate");
        assert_eq!(http_adapter.adapter_id(), ZTE_LUA_V9_ADAPTER_ID);

        assert!(matches!(
            create_adapter("huawei_hg8145v5", "https://192.168.1.1"),
            Err(RouterError::UnsupportedRouter(_))
        ));
        assert!(matches!(
            create_adapter("zte_lua_v9", "https://8.8.8.8"),
            Err(RouterError::InvalidGateway(_))
        ));
    }

    #[tokio::test]
    async fn probe_gateway_detects_zte_via_login_entry_and_shell_fallback() {
        // Case 1: Matches directly on GET /?_type=loginData&_tag=login_entry
        let (base_url, handle) = spawn_mock_http_server(
            vec![(
                "/?_type=loginData&_tag=login_entry",
                200,
                "application/json",
                r#"{"sess_token":"probe_tok","login_need_refresh":false}"#,
            )],
            1,
        )
        .await;
        let detected = probe_gateway(&base_url, None)
            .await
            .expect("ZTE login_entry should detect zte_lua_v9");
        assert_eq!(detected, ZTE_LUA_V9_ADAPTER_ID);
        let _ = handle.await;

        // Case 2: Falls back to custom login_path shell HTML when login_entry returns 404
        let (base_url2, handle2) = spawn_mock_http_server(
            vec![
                (
                    "/?_type=loginData&_tag=login_entry",
                    404,
                    "text/plain",
                    "Not Found",
                ),
                (
                    "/PLDTadminLogin",
                    200,
                    "text/html",
                    r#"<html><script>commConf = JSON.parse('{"setEncode":true}');</script></html>"#,
                ),
            ],
            2,
        )
        .await;
        let detected2 = probe_gateway(&base_url2, Some("/PLDTadminLogin"))
            .await
            .expect("ZTE custom portal shell should detect zte_lua_v9");
        assert_eq!(detected2, ZTE_LUA_V9_ADAPTER_ID);
        let _ = handle2.await;

        // Case 3: Reachable non-ZTE gateway returns UnsupportedRouter
        let (base_url3, handle3) = spawn_mock_http_server(
            vec![
                (
                    "/?_type=loginData&_tag=login_entry",
                    404,
                    "text/html",
                    "<html>Not Found</html>",
                ),
                (
                    "/",
                    200,
                    "text/html",
                    "<html><title>Generic Router</title><body>Login</body></html>",
                ),
            ],
            2,
        )
        .await;
        let err = probe_gateway(&base_url3, None)
            .await
            .expect_err("non-ZTE gateway should return UnsupportedRouter");
        assert!(matches!(err, RouterError::UnsupportedRouter(_)));
        assert!(err.to_string().contains("ZTE Lua/XML (V9+)"));
        let _ = handle3.await;
    }

    #[tokio::test]
    async fn probe_gateway_rejects_public_ip_and_invalid_login_path() {
        assert!(matches!(
            probe_gateway("https://8.8.8.8", None).await,
            Err(RouterError::InvalidGateway(_))
        ));
        assert!(matches!(
            probe_gateway("http://192.168.1.1", Some("/../etc")).await,
            Err(RouterError::ValidationError(_))
        ));
    }

    #[tokio::test]
    async fn probe_gateway_returns_unreachable_for_closed_loopback_port() {
        let listener = TcpListener::bind("127.0.0.1:0")
            .await
            .expect("loopback listener should bind");
        let addr = listener.local_addr().unwrap();
        drop(listener);

        let closed_url = format!("http://{addr}");
        let err = probe_gateway(&closed_url, None)
            .await
            .expect_err("closed loopback port should return Unreachable");
        assert!(matches!(err, RouterError::Unreachable(_)));
    }
}
