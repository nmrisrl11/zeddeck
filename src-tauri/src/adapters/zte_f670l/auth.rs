use std::fmt;
use std::time::{SystemTime, UNIX_EPOCH};

use reqwest::header::REFERER;
use serde::Deserialize;
use serde::de::{self, Deserializer};
use sha2::{Digest, Sha256};
use url::Url;

use crate::error::RouterError;

use super::xml;

const PLDT_SUPERADMIN_USERNAME: &str = "adminpldt";
const PLDT_SUPERADMIN_PATH: &str = "/PLDTadminLogin";

/// Deserializes a JSON boolean that ZTE firmware may encode as `bool`, `0`/`1`, or `"true"`/`"false"`.
fn deserialize_flexible_bool<'de, D>(deserializer: D) -> Result<Option<bool>, D::Error>
where
    D: Deserializer<'de>,
{
    let opt = Option::<serde_json::Value>::deserialize(deserializer)?;
    match opt {
        None | Some(serde_json::Value::Null) => Ok(None),
        Some(serde_json::Value::Bool(b)) => Ok(Some(b)),
        Some(serde_json::Value::Number(n)) => Ok(Some(n.as_u64().unwrap_or(0) != 0)),
        Some(serde_json::Value::String(s)) => match s.trim().to_ascii_lowercase().as_str() {
            "" => Ok(None),
            "true" | "1" => Ok(Some(true)),
            "false" | "0" => Ok(Some(false)),
            _ => Err(de::Error::custom("invalid boolean value in login response")),
        },
        _ => Err(de::Error::custom("unexpected type for boolean field")),
    }
}

/// Deserializes a JSON unsigned integer that ZTE firmware may encode as a number or numeric string.
fn deserialize_flexible_u64<'de, D>(deserializer: D) -> Result<Option<u64>, D::Error>
where
    D: Deserializer<'de>,
{
    let opt = Option::<serde_json::Value>::deserialize(deserializer)?;
    match opt {
        None | Some(serde_json::Value::Null) => Ok(None),
        Some(serde_json::Value::Number(n)) => Ok(n.as_u64()),
        Some(serde_json::Value::String(s)) => {
            let trimmed = s.trim();
            if trimmed.is_empty() {
                Ok(None)
            } else {
                trimmed
                    .parse::<u64>()
                    .map(Some)
                    .map_err(|_| de::Error::custom("invalid integer value in login response"))
            }
        }
        _ => Err(de::Error::custom("unexpected type for integer field")),
    }
}

/// JSON response payload returned by `GET/POST /?_type=loginData&_tag=login_entry`.
///
/// Security invariant: Custom `Debug` implementation redacts `sess_token`.
#[derive(Clone, Default, PartialEq, Eq, Deserialize)]
pub(super) struct LoginEntryResponse {
    #[serde(default)]
    pub sess_token: Option<String>,
    #[serde(default, deserialize_with = "deserialize_flexible_bool")]
    pub login_need_refresh: Option<bool>,
    #[serde(default, rename = "loginErrMsg")]
    pub login_err_msg: Option<String>,
    #[serde(
        default,
        rename = "lockingTime",
        deserialize_with = "deserialize_flexible_u64"
    )]
    pub locking_time: Option<u64>,
    #[serde(default, rename = "promptMsg")]
    pub prompt_msg: Option<String>,
}

impl fmt::Debug for LoginEntryResponse {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("LoginEntryResponse")
            .field(
                "sess_token",
                &self.sess_token.as_ref().map(|_| "[REDACTED]"),
            )
            .field("login_need_refresh", &self.login_need_refresh)
            .field("login_err_msg", &self.login_err_msg)
            .field("locking_time", &self.locking_time)
            .field("prompt_msg", &self.prompt_msg)
            .finish()
    }
}

/// Returns the current Unix timestamp in milliseconds for ZTE cache-busting (`_=<ts>`).
pub(super) fn unix_timestamp_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

/// Builds a gateway URL with the given query parameters on top of a validated base URL.
pub(super) fn build_query_url(base_url: &Url, params: &[(&str, &str)]) -> Result<Url, RouterError> {
    let mut url = base_url.clone();
    url.set_path("/");
    url.query_pairs_mut().clear().extend_pairs(params);
    Ok(url)
}

/// Returns `true` when `username` targets the PLDT ZTE F670L superadmin portal (`/PLDTadminLogin`).
fn is_superadmin_username(username: &str) -> bool {
    username
        .trim()
        .eq_ignore_ascii_case(PLDT_SUPERADMIN_USERNAME)
}

/// Returns the router portal shell URL for `username`:
/// `<gateway>/PLDTadminLogin` for `adminpldt` (case-insensitive), or `<gateway>/` for standard `admin`.
pub(super) fn portal_shell_url(base_url: &Url, username: &str) -> Url {
    let mut url = base_url.clone();
    url.set_query(None);
    url.set_fragment(None);
    if is_superadmin_username(username) {
        url.set_path(PLDT_SUPERADMIN_PATH);
    } else {
        url.set_path("/");
    }
    url
}

/// Returns the `Referer` header value to attach to login/portal requests for `username`:
/// `Some("<gateway>/PLDTadminLogin")` for `adminpldt`, or `None` for standard `admin`.
pub(super) fn login_referer_url(base_url: &Url, username: &str) -> Option<String> {
    if is_superadmin_username(username) {
        Some(portal_shell_url(base_url, username).to_string())
    } else {
        None
    }
}

fn apply_optional_referer(
    req: reqwest::RequestBuilder,
    referer: Option<&str>,
) -> reqwest::RequestBuilder {
    match referer {
        Some(value) if !value.trim().is_empty() => req.header(REFERER, value),
        _ => req,
    }
}

/// Step 0 (superadmin only): primes `GET <gateway>/PLDTadminLogin` so ZTE firmware initializes
/// the superadmin login portal context before `login_entry`. No-op for standard `admin`.
pub(super) async fn prime_login_portal(
    client: &reqwest::Client,
    base_url: &Url,
    username: &str,
) -> Result<(), RouterError> {
    if !is_superadmin_username(username) {
        return Ok(());
    }

    let url = portal_shell_url(base_url, username);
    let resp = client.get(url).send().await?;
    let status = resp.status();

    if status.is_success() || status.is_redirection() {
        return Ok(());
    }
    if status.as_u16() == 404 {
        return Err(RouterError::UnsupportedPrivilege(
            "Router does not expose the /PLDTadminLogin superadmin login portal.".into(),
        ));
    }

    Err(RouterError::HttpError(format!(
        "Router rejected superadmin login portal with HTTP status {}.",
        status.as_u16()
    )))
}

/// Computes the ZTE F670L login password hash: lowercase 64-char hex SHA-256 of `password + login_token`.
fn compute_password_hash(password: &str, login_token: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(password.as_bytes());
    hasher.update(login_token.as_bytes());
    hex::encode(hasher.finalize())
}

/// Unescapes JavaScript `\xHH` hex escape sequences found in ZTE `menuView` token assignments
/// (for example `_sessionTmpToken = "\x73\x74\x39...";`).
fn unescape_js_hex_escapes(raw: &str) -> String {
    let bytes = raw.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;

    while i < bytes.len() {
        let hex_byte = if bytes[i] == b'\\'
            && i + 3 < bytes.len()
            && (bytes[i + 1] == b'x' || bytes[i + 1] == b'X')
        {
            std::str::from_utf8(&bytes[i + 2..i + 4])
                .ok()
                .and_then(|hex_str| u8::from_str_radix(hex_str, 16).ok())
        } else {
            None
        };
        if let Some(decoded) = hex_byte {
            out.push(decoded);
            i += 4;
            continue;
        }
        out.push(bytes[i]);
        i += 1;
    }

    String::from_utf8_lossy(&out).into_owned()
}

/// Extracts a quoted JS string literal immediately following `=` after `marker`.
fn extract_js_assigned_token(input: &str, marker: &str) -> Option<String> {
    let mut search_from = 0;
    while let Some(rel_idx) = input[search_from..].find(marker) {
        let start = search_from + rel_idx + marker.len();
        let rest = &input[start..];

        // Ensure the marker isn't a prefix of a longer identifier.
        if rest
            .chars()
            .next()
            .is_some_and(|c| c.is_ascii_alphanumeric() || c == '_')
        {
            search_from = start;
            continue;
        }

        let trimmed = rest.trim_start();
        let Some(after_eq) = trimmed.strip_prefix('=') else {
            search_from = start;
            continue;
        };
        let after_eq = after_eq.trim_start();
        let quote = after_eq.chars().next()?;
        if quote != '"' && quote != '\'' {
            search_from = start;
            continue;
        }

        let value_start = &after_eq[1..];
        let mut escaped = false;
        let mut end_idx = None;
        for (idx, ch) in value_start.char_indices() {
            if escaped {
                escaped = false;
                continue;
            }
            if ch == '\\' {
                escaped = true;
                continue;
            }
            if ch == quote {
                end_idx = Some(idx);
                break;
            }
        }

        if let Some(end) = end_idx {
            let unescaped = unescape_js_hex_escapes(&value_start[..end]);
            let token = unescaped.trim().to_string();
            if !token.is_empty() {
                return Some(token);
            }
        }

        search_from = start;
    }

    None
}

/// Extracts a token enclosed in `<tag>value</tag>`.
fn extract_xml_tag_value(input: &str, tag: &str) -> Option<String> {
    let open = format!("<{tag}>");
    let close = format!("</{tag}>");
    let start = input.find(&open)? + open.len();
    let end = input[start..].find(&close)?;
    let token = unescape_js_hex_escapes(&input[start..start + end])
        .trim()
        .to_string();
    if token.is_empty() { None } else { Some(token) }
}

/// Extracts a token from ZTE's `<ParaName>_sessionTOKEN</ParaName><ParaValue>...</ParaValue>` pattern.
fn extract_para_pair_token(input: &str, name: &str) -> Option<String> {
    let needle = format!("<ParaName>{name}</ParaName>");
    let pos = input.find(&needle)? + needle.len();
    extract_xml_tag_value(&input[pos..], "ParaValue")
}

/// Extracts a token from an HTML input tag containing `name="_sessionTOKEN"` (or `id="_sessionTOKEN"`).
fn extract_html_input_token(input: &str, name: &str) -> Option<String> {
    let patterns = [
        format!("name=\"{name}\""),
        format!("name='{name}'"),
        format!("id=\"{name}\""),
        format!("id='{name}'"),
    ];

    for pattern in &patterns {
        if let Some(pos) = input.find(pattern) {
            let tag_start = input[..pos].rfind('<').unwrap_or(pos);
            let tag_end = input[pos..]
                .find('>')
                .map(|e| pos + e)
                .unwrap_or(input.len());
            let tag_slice = &input[tag_start..tag_end];
            if let Some(val) = extract_js_assigned_token(tag_slice, "value") {
                return Some(val);
            }
        }
    }

    None
}

/// Extracts `_sessionTOKEN` or `_sessionTmpToken` from ZTE `menuView` HTML/JS or XML responses.
///
/// Automatically decodes JavaScript `\xHH` hex escape sequences used by ZTE firmware.
pub(super) fn extract_session_token(html_or_xml: &str) -> Option<String> {
    extract_js_assigned_token(html_or_xml, "_sessionTmpToken")
        .or_else(|| extract_js_assigned_token(html_or_xml, "_sessionTOKEN"))
        .or_else(|| extract_xml_tag_value(html_or_xml, "_sessionTOKEN"))
        .or_else(|| extract_xml_tag_value(html_or_xml, "_sessionTmpToken"))
        .or_else(|| extract_para_pair_token(html_or_xml, "_sessionTOKEN"))
        .or_else(|| extract_html_input_token(html_or_xml, "_sessionTOKEN"))
}

fn is_session_locked_message(msg: &str) -> bool {
    let lower = msg.to_ascii_lowercase();
    lower.contains("lock")
        || lower.contains("already")
        || lower.contains("another user")
        || lower.contains("other user")
        || lower.contains("max user")
        || lower.contains("too many")
        || lower.contains("concurrent")
        || lower.contains("in use")
        || lower.contains("logged in")
        || lower.contains("wait")
        || lower.contains("busy")
}

/// Classifies a `login_entry` JSON response into `Ok(())`, `InvalidCredentials`, or `SessionLocked`.
///
/// Security invariant: Never echoes tokens, passwords, or raw router payloads in error messages.
pub(super) fn classify_login_response(resp: &LoginEntryResponse) -> Result<(), RouterError> {
    if let Some(secs) = resp.locking_time.filter(|&secs| secs > 0) {
        return Err(RouterError::SessionLocked(format!(
            "Too many failed login attempts or active session lock. Try again in {secs} seconds."
        )));
    }

    if let Some(err_msg) = resp
        .login_err_msg
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        if is_session_locked_message(err_msg) {
            return Err(RouterError::SessionLocked(
                "Another admin session may already be active on the router. Close any open router browser tabs and try again.".into(),
            ));
        }
        return Err(RouterError::InvalidCredentials);
    }

    let prompt_locked = resp.login_need_refresh != Some(true)
        && resp
            .prompt_msg
            .as_deref()
            .map(str::trim)
            .is_some_and(|prompt| !prompt.is_empty() && is_session_locked_message(prompt));
    if prompt_locked {
        return Err(RouterError::SessionLocked(
            "Another admin session may already be active on the router. Close any open router browser tabs and try again.".into(),
        ));
    }

    Ok(())
}

/// Step 1 of ZTE F670L login: `GET /?_type=loginData&_tag=login_entry`.
///
/// Initializes the router session cookie and returns the bootstrap `sess_token`.
pub(super) async fn bootstrap_login_entry(
    client: &reqwest::Client,
    base_url: &Url,
    referer: Option<&str>,
) -> Result<LoginEntryResponse, RouterError> {
    let url = build_query_url(base_url, &[("_type", "loginData"), ("_tag", "login_entry")])?;
    let resp = apply_optional_referer(client.get(url), referer)
        .send()
        .await?;

    if !resp.status().is_success() {
        return Err(RouterError::HttpError(format!(
            "Router rejected login bootstrap with HTTP status {}.",
            resp.status().as_u16()
        )));
    }

    resp.json::<LoginEntryResponse>().await.map_err(|_| {
        RouterError::ParseError("Invalid JSON in login_entry bootstrap response.".into())
    })
}

/// Step 2 of ZTE F670L login: `GET /?_type=loginData&_tag=login_token&_=<ts>`.
///
/// Retrieves the one-time numeric challenge token used to hash the admin password.
pub(super) async fn fetch_login_token(
    client: &reqwest::Client,
    base_url: &Url,
    referer: Option<&str>,
) -> Result<String, RouterError> {
    let ts = unix_timestamp_ms().to_string();
    let url = build_query_url(
        base_url,
        &[("_type", "loginData"), ("_tag", "login_token"), ("_", &ts)],
    )?;
    let resp = apply_optional_referer(client.get(url), referer)
        .send()
        .await?;

    if !resp.status().is_success() {
        return Err(RouterError::HttpError(format!(
            "Router rejected login_token request with HTTP status {}.",
            resp.status().as_u16()
        )));
    }

    let body = resp.text().await?;
    xml::parse_login_token(&body)
}

/// Step 3 of ZTE F670L login: `POST /?_type=loginData&_tag=login_entry`.
///
/// Hashes `password + login_token` with SHA-256 and submits the login form.
pub(super) async fn submit_login(
    client: &reqwest::Client,
    base_url: &Url,
    username: &str,
    password: &str,
    login_token: &str,
    session_token: &str,
    referer: Option<&str>,
) -> Result<LoginEntryResponse, RouterError> {
    let url = build_query_url(base_url, &[("_type", "loginData"), ("_tag", "login_entry")])?;
    let password_hash = compute_password_hash(password, login_token);

    let form = [
        ("action", "login"),
        ("Username", username),
        ("Password", password_hash.as_str()),
        ("_sessionTOKEN", session_token),
    ];

    let resp = apply_optional_referer(client.post(url).form(&form), referer)
        .send()
        .await?;

    if !resp.status().is_success() {
        return Err(RouterError::HttpError(format!(
            "Router rejected login submission with HTTP status {}.",
            resp.status().as_u16()
        )));
    }

    let parsed = resp.json::<LoginEntryResponse>().await.map_err(|_| {
        RouterError::ParseError("Invalid JSON in login_entry submit response.".into())
    })?;

    classify_login_response(&parsed)?;
    Ok(parsed)
}

/// Step 4 of ZTE F670L session lifecycle: `POST /?_type=loginData&_tag=logout_entry`.
///
/// Sends `IF_LogOff=1` and `_sessionTOKEN` so the single admin session slot is released cleanly.
pub(super) async fn submit_logout(
    client: &reqwest::Client,
    base_url: &Url,
    session_token: &str,
    referer: Option<&str>,
) -> Result<(), RouterError> {
    let url = build_query_url(
        base_url,
        &[("_type", "loginData"), ("_tag", "logout_entry")],
    )?;
    let form = [("IF_LogOff", "1"), ("_sessionTOKEN", session_token)];

    let resp = apply_optional_referer(client.post(url).form(&form), referer)
        .send()
        .await?;
    let status = resp.status();

    // ZTE may respond with 200 OK JSON or a 302 redirect to the login page (redirects are disabled).
    if status.is_success() || status.is_redirection() {
        Ok(())
    } else {
        Err(RouterError::HttpError(format!(
            "Router rejected logout request with HTTP status {}.",
            status.as_u16()
        )))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn compute_password_hash_matches_sha256_vector() {
        // Standard FIPS 180-4 SHA-256("abc") via password "ab" + login_token "c"
        let fips = compute_password_hash("ab", "c");
        assert_eq!(fips.len(), 64);
        assert!(
            fips.chars()
                .all(|c| c.is_ascii_hexdigit() && !c.is_ascii_uppercase())
        );
        assert_eq!(
            fips,
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
        );

        // SHA-256("admin" + "12345678")
        let hash = compute_password_hash("admin", "12345678");
        assert_eq!(
            hash,
            "3c8872c094682f4c3fcdffdab80a8d351dbeee9b31a29e6ea092b51cf473e732"
        );

        // Verify order sensitivity (password + token != token + password)
        let reversed = compute_password_hash("12345678", "admin");
        assert_ne!(hash, reversed);
    }

    #[test]
    fn extract_session_token_handles_js_hex_escapes() {
        // \x73\x74\x39\x38\x37 == "st987"
        let html = r#"
            <script>
                var _sessionTmpToken = "\x73\x74\x39\x38\x37";
            </script>
        "#;
        assert_eq!(extract_session_token(html), Some("st987".to_string()));
    }

    #[test]
    fn extract_session_token_handles_plain_js_xml_and_html_input() {
        let js_single = "window._sessionTOKEN = 'tok_plain_123';";
        assert_eq!(
            extract_session_token(js_single),
            Some("tok_plain_123".to_string())
        );

        let xml_direct = "<ajax_response_xml_root><_sessionTOKEN>xml_tok_456</_sessionTOKEN></ajax_response_xml_root>";
        assert_eq!(
            extract_session_token(xml_direct),
            Some("xml_tok_456".to_string())
        );

        let xml_para = "<Instance><ParaName>_sessionTOKEN</ParaName><ParaValue>para_tok_789</ParaValue></Instance>";
        assert_eq!(
            extract_session_token(xml_para),
            Some("para_tok_789".to_string())
        );

        let html_input = r#"<input type="hidden" name="_sessionTOKEN" value="input_tok_000" />"#;
        assert_eq!(
            extract_session_token(html_input),
            Some("input_tok_000".to_string())
        );

        assert_eq!(
            extract_session_token("<html><body>No token here</body></html>"),
            None
        );
        assert_eq!(extract_session_token(r#"var _sessionTmpToken = "";"#), None);
    }

    #[test]
    fn classify_login_response_distinguishes_success_invalid_and_locked() {
        let ok_resp: LoginEntryResponse = serde_json::from_str(
            r#"{"sess_token":"tok123","login_need_refresh":true,"loginErrMsg":"","lockingTime":0,"promptMsg":""}"#,
        )
        .unwrap();
        assert!(classify_login_response(&ok_resp).is_ok());

        let invalid_resp: LoginEntryResponse = serde_json::from_str(
            r#"{"sess_token":"tok123","login_need_refresh":false,"loginErrMsg":"Username or password is incorrect.","lockingTime":0}"#,
        )
        .unwrap();
        assert_eq!(
            classify_login_response(&invalid_resp),
            Err(RouterError::InvalidCredentials)
        );

        let locked_timer: LoginEntryResponse = serde_json::from_str(
            r#"{"sess_token":"tok123","login_need_refresh":0,"loginErrMsg":"","lockingTime":"45"}"#,
        )
        .unwrap();
        assert!(matches!(
            classify_login_response(&locked_timer),
            Err(RouterError::SessionLocked(msg)) if msg.contains("45 seconds")
        ));

        let already_logged_in: LoginEntryResponse = serde_json::from_str(
            r#"{"sess_token":"tok123","login_need_refresh":false,"loginErrMsg":"Another user is already logged in."}"#,
        )
        .unwrap();
        assert!(matches!(
            classify_login_response(&already_logged_in),
            Err(RouterError::SessionLocked(_))
        ));

        let prompt_locked: LoginEntryResponse = serde_json::from_str(
            r#"{"sess_token":"tok123","login_need_refresh":false,"promptMsg":"Account locked due to too many attempts."}"#,
        )
        .unwrap();
        assert!(matches!(
            classify_login_response(&prompt_locked),
            Err(RouterError::SessionLocked(_))
        ));
    }

    #[test]
    fn login_entry_response_debug_redacts_session_token() {
        let resp = LoginEntryResponse {
            sess_token: Some("super_secret_session_token".into()),
            login_need_refresh: Some(true),
            login_err_msg: None,
            locking_time: Some(0),
            prompt_msg: None,
        };
        let debug_str = format!("{resp:?}");
        assert!(!debug_str.contains("super_secret_session_token"));
        assert!(debug_str.contains("[REDACTED]"));
    }

    #[test]
    fn superadmin_login_helpers_select_pldt_portal_and_referer_case_insensitively() {
        let base = Url::parse("https://192.168.1.1/").unwrap();
        let alt_port = Url::parse("https://10.0.0.1:8443/").unwrap();

        for superadmin in ["adminpldt", "ADMINPLDT", "AdminPldt", "  adminpldt  "] {
            assert!(is_superadmin_username(superadmin));
            assert_eq!(
                portal_shell_url(&base, superadmin).as_str(),
                "https://192.168.1.1/PLDTadminLogin"
            );
            assert_eq!(
                login_referer_url(&base, superadmin).as_deref(),
                Some("https://192.168.1.1/PLDTadminLogin")
            );
            assert_eq!(
                login_referer_url(&alt_port, superadmin).as_deref(),
                Some("https://10.0.0.1:8443/PLDTadminLogin")
            );
        }

        for standard in ["admin", "ADMIN", "user", "adminpldt2", ""] {
            assert!(!is_superadmin_username(standard));
            assert_eq!(
                portal_shell_url(&base, standard).as_str(),
                "https://192.168.1.1/"
            );
            assert_eq!(login_referer_url(&base, standard), None);
        }
    }
}
