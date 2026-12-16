use std::net::Ipv4Addr;
use std::time::Duration;

use reqwest::redirect;
use url::{Host, Url};

use crate::error::RouterError;
use crate::models::WifiUpdatePayload;

/// OS credential service identifier for Windows Credential Manager (`keyring`).
pub const KEYRING_SERVICE: &str = "com.zeddeck.app";

const HTTP_CONNECT_TIMEOUT: Duration = Duration::from_secs(5);
const HTTP_REQUEST_TIMEOUT: Duration = Duration::from_secs(15);

/// Returns `true` only if `ip` is an RFC1918 private LAN IPv4 address
/// (`192.168.0.0/16`, `10.0.0.0/8`, `172.16.0.0/12`) or `127.0.0.1` (local mock).
pub const fn is_allowed_lan_ipv4(ip: Ipv4Addr) -> bool {
    let [a, b, c, d] = ip.octets();
    (a == 192 && b == 168)
        || a == 10
        || (a == 172 && b >= 16 && b <= 31)
        || (a == 127 && b == 0 && c == 0 && d == 1)
}

/// Validates that a user-supplied gateway URL is strictly an HTTP(S) URL
/// targeting an allowed RFC1918 LAN IPv4 address (or `127.0.0.1`), with no
/// embedded credentials, non-root path, query string, or fragment.
///
/// The returned `Url` always has a normalized root path (`/`).
pub fn validate_gateway_url(input: &str) -> Result<Url, RouterError> {
    let trimmed = input.trim().trim_end_matches('/');
    if trimmed.is_empty() {
        return Err(RouterError::InvalidGateway(
            "Gateway URL cannot be empty.".into(),
        ));
    }

    let mut url = Url::parse(trimmed).map_err(|_| {
        RouterError::InvalidGateway(
            "Enter a valid HTTP or HTTPS LAN IP address (e.g. https://192.168.1.1).".into(),
        )
    })?;

    match url.scheme() {
        "http" | "https" => {}
        _ => {
            return Err(RouterError::InvalidGateway(
                "Only http:// and https:// gateway URLs are supported.".into(),
            ));
        }
    }

    if !url.username().is_empty() || url.password().is_some() {
        return Err(RouterError::InvalidGateway(
            "Gateway URL must not contain embedded credentials.".into(),
        ));
    }

    if url.query().is_some() || url.fragment().is_some() {
        return Err(RouterError::InvalidGateway(
            "Gateway URL must not contain query parameters or fragments.".into(),
        ));
    }

    if !matches!(url.path(), "" | "/") {
        return Err(RouterError::InvalidGateway(
            "Gateway URL must point to the router root without a path.".into(),
        ));
    }

    match url.host() {
        Some(Host::Ipv4(ip)) if is_allowed_lan_ipv4(ip) => {
            url.set_path("/");
            Ok(url)
        }
        Some(Host::Ipv4(_)) => Err(RouterError::InvalidGateway(
            "Only private RFC1918 LAN IPv4 addresses (192.168.x.x, 10.x.x.x, 172.16-31.x.x) or 127.0.0.1 are allowed.".into(),
        )),
        _ => Err(RouterError::InvalidGateway(
            "Gateway host must be a direct private IPv4 address; hostnames and IPv6 are not allowed.".into(),
        )),
    }
}

/// Formats a validated gateway `Url` without a trailing slash (e.g. `https://192.168.1.1`).
pub fn normalize_gateway_str(url: &Url) -> String {
    url.as_str().trim_end_matches('/').to_string()
}

/// Builds a LAN-scoped `reqwest::Client` for a validated private gateway URL.
///
/// Security invariants:
/// - Re-validates RFC1918 LAN IPv4 before enabling `danger_accept_invalid_certs(true)`.
/// - Disables automatic redirects (`redirect::Policy::none()`) to prevent off-LAN redirects.
/// - Enables an in-memory cookie store for router session cookies (`SID`).
pub fn build_lan_http_client(gateway_url: &Url) -> Result<reqwest::Client, RouterError> {
    // Re-validate unconditionally so callers cannot bypass RFC1918 scoping.
    let _validated = validate_gateway_url(gateway_url.as_str())?;

    reqwest::Client::builder()
        .danger_accept_invalid_certs(true)
        .redirect(redirect::Policy::none())
        .cookie_store(true)
        .connect_timeout(HTTP_CONNECT_TIMEOUT)
        .timeout(HTTP_REQUEST_TIMEOUT)
        .build()
        .map_err(|_| RouterError::HttpError("Failed to initialize local HTTP client.".into()))
}

/// Builds the canonical OS keychain account key: `<normalized_gateway>|<username>`.
pub fn keyring_account(gateway: &str, username: &str) -> Result<String, RouterError> {
    let url = validate_gateway_url(gateway)?;
    let trimmed_user = username.trim();
    if trimmed_user.is_empty() {
        return Err(RouterError::ValidationError(
            "Username cannot be empty.".into(),
        ));
    }
    Ok(format!("{}|{}", normalize_gateway_str(&url), trimmed_user))
}

fn open_keyring_entry(gateway: &str, username: &str) -> Result<keyring::Entry, RouterError> {
    let account = keyring_account(gateway, username)?;
    keyring::Entry::new(KEYRING_SERVICE, &account).map_err(|_| {
        RouterError::KeychainError("Could not access the OS credential manager.".into())
    })
}

/// Saves the router admin password in Windows Credential Manager.
/// Never logs or exposes the password in errors.
pub fn save_password(gateway: &str, username: &str, password: &str) -> Result<(), RouterError> {
    let entry = open_keyring_entry(gateway, username)?;
    entry.set_password(password).map_err(|_| {
        RouterError::KeychainError("Failed to save credentials to the OS credential manager.".into())
    })
}

/// Loads the saved router admin password from Windows Credential Manager.
/// Returns `Ok(None)` when no entry exists.
pub fn load_password(gateway: &str, username: &str) -> Result<Option<String>, RouterError> {
    let entry = open_keyring_entry(gateway, username)?;
    match entry.get_password() {
        Ok(password) => Ok(Some(password)),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(_) => Err(RouterError::KeychainError(
            "Failed to read credentials from the OS credential manager.".into(),
        )),
    }
}

/// Deletes the saved router admin password from Windows Credential Manager.
/// Succeeds cleanly if no entry is currently stored.
pub fn delete_password(gateway: &str, username: &str) -> Result<(), RouterError> {
    let entry = open_keyring_entry(gateway, username)?;
    match entry.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(_) => Err(RouterError::KeychainError(
            "Failed to remove credentials from the OS credential manager.".into(),
        )),
    }
}

/// Validates a Wi-Fi SSID (1..=32 UTF-8 bytes after trimming, no control characters).
pub fn validate_ssid(ssid: &str) -> Result<String, RouterError> {
    let trimmed = ssid.trim();
    if trimmed.is_empty() {
        return Err(RouterError::ValidationError(
            "Wi-Fi network name (SSID) cannot be empty.".into(),
        ));
    }
    if trimmed.len() > 32 {
        return Err(RouterError::ValidationError(
            "Wi-Fi network name (SSID) must be 32 bytes or fewer.".into(),
        ));
    }
    if trimmed.chars().any(char::is_control) {
        return Err(RouterError::ValidationError(
            "Wi-Fi network name (SSID) cannot contain control characters.".into(),
        ));
    }
    Ok(trimmed.to_string())
}

/// Validates a WPA2/WPA3 passphrase (8..=63 printable ASCII characters, `0x20..=0x7E`).
pub fn validate_wpa_passphrase(passphrase: &str) -> Result<(), RouterError> {
    let bytes = passphrase.as_bytes();
    if !(8..=63).contains(&bytes.len()) {
        return Err(RouterError::ValidationError(
            "Wi-Fi password must be between 8 and 63 characters.".into(),
        ));
    }
    if !bytes.iter().all(|&b| (0x20..=0x7E).contains(&b)) {
        return Err(RouterError::ValidationError(
            "Wi-Fi password must use printable ASCII characters only.".into(),
        ));
    }
    Ok(())
}

/// Validates and normalizes a `WifiUpdatePayload` before sending to the router.
pub fn validate_wifi_update(
    payload: &WifiUpdatePayload,
) -> Result<WifiUpdatePayload, RouterError> {
    if payload.id.trim().is_empty() {
        return Err(RouterError::ValidationError(
            "Wi-Fi network identifier cannot be empty.".into(),
        ));
    }
    let ssid = validate_ssid(&payload.ssid)?;
    validate_wpa_passphrase(&payload.password)?;
    Ok(WifiUpdatePayload {
        id: payload.id.trim().to_string(),
        ssid,
        password: payload.password.clone(),
        enabled: payload.enabled,
        hidden: payload.hidden,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn accepts_valid_rfc1918_and_loopback_gateways() {
        let cases = [
            ("https://192.168.1.1", "https://192.168.1.1"),
            ("https://192.168.1.1/", "https://192.168.1.1"),
            ("  http://192.168.0.1///  ", "http://192.168.0.1"),
            ("http://10.0.0.1", "http://10.0.0.1"),
            ("https://10.255.255.254:8443", "https://10.255.255.254:8443"),
            ("https://172.16.0.1", "https://172.16.0.1"),
            ("https://172.31.255.254", "https://172.31.255.254"),
            ("http://127.0.0.1:8080/", "http://127.0.0.1:8080"),
        ];

        for (input, expected) in cases {
            let url = validate_gateway_url(input)
                .unwrap_or_else(|e| panic!("expected {input} to be valid, got {e}"));
            assert_eq!(normalize_gateway_str(&url), expected);
            assert_eq!(url.path(), "/");
        }
    }

    #[test]
    fn rejects_public_ips_domains_and_invalid_schemes() {
        let invalid_cases = [
            "",
            "   ",
            "192.168.1.1",
            "https://8.8.8.8",
            "https://1.1.1.1",
            "https://172.15.255.255",
            "https://172.32.0.1",
            "https://192.169.1.1",
            "http://127.0.0.2",
            "https://localhost",
            "https://router.local",
            "https://example.com",
            "https://[::1]",
            "ftp://192.168.1.1",
            "file:///etc/passwd",
            "javascript:alert(1)",
            "https://admin:pass@192.168.1.1",
            "https://192.168.1.1/login",
            "https://192.168.1.1/?foo=bar",
            "https://192.168.1.1/#hash",
        ];

        for input in invalid_cases {
            let res = validate_gateway_url(input);
            assert!(
                matches!(res, Err(RouterError::InvalidGateway(_))),
                "expected InvalidGateway for {input:?}, got {res:?}"
            );
        }
    }

    #[test]
    fn build_lan_http_client_enforces_lan_validation() {
        let public = Url::parse("https://8.8.8.8").unwrap();
        assert!(matches!(
            build_lan_http_client(&public),
            Err(RouterError::InvalidGateway(_))
        ));

        let lan = validate_gateway_url("https://192.168.1.1").unwrap();
        assert!(build_lan_http_client(&lan).is_ok());
    }

    #[test]
    fn keyring_account_normalizes_gateway_and_username() {
        let acct = keyring_account("https://192.168.1.1/", " admin ").unwrap();
        assert_eq!(acct, "https://192.168.1.1|admin");

        assert!(matches!(
            keyring_account("https://192.168.1.1", "   "),
            Err(RouterError::ValidationError(_))
        ));
    }

    #[test]
    fn validates_ssid_boundaries() {
        assert_eq!(validate_ssid("  HomeWiFi_5G  ").unwrap(), "HomeWiFi_5G");
        assert_eq!(validate_ssid("A").unwrap(), "A");
        assert_eq!(validate_ssid(&"x".repeat(32)).unwrap().len(), 32);

        // Multi-byte UTF-8: 8 x 4-byte emoji = 32 bytes (valid), 9 x 4 = 36 bytes (invalid)
        let utf8_32 = "🔥".repeat(8);
        assert_eq!(utf8_32.len(), 32);
        assert!(validate_ssid(&utf8_32).is_ok());

        let utf8_36 = "🔥".repeat(9);
        assert!(matches!(
            validate_ssid(&utf8_36),
            Err(RouterError::ValidationError(_))
        ));

        assert!(matches!(
            validate_ssid(""),
            Err(RouterError::ValidationError(_))
        ));
        assert!(matches!(
            validate_ssid("   "),
            Err(RouterError::ValidationError(_))
        ));
        assert!(matches!(
            validate_ssid(&"x".repeat(33)),
            Err(RouterError::ValidationError(_))
        ));
        assert!(matches!(
            validate_ssid("Bad\nSSID"),
            Err(RouterError::ValidationError(_))
        ));
    }

    #[test]
    fn validates_wpa_passphrase_boundaries() {
        assert!(validate_wpa_passphrase("12345678").is_ok());
        assert!(validate_wpa_passphrase(&"a".repeat(63)).is_ok());
        assert!(validate_wpa_passphrase("Pass with spaces! ~").is_ok());

        assert!(matches!(
            validate_wpa_passphrase("1234567"),
            Err(RouterError::ValidationError(_))
        ));
        assert!(matches!(
            validate_wpa_passphrase(&"a".repeat(64)),
            Err(RouterError::ValidationError(_))
        ));
        assert!(matches!(
            validate_wpa_passphrase("invalid\npass"),
            Err(RouterError::ValidationError(_))
        ));
        assert!(matches!(
            validate_wpa_passphrase("pässwörd123"),
            Err(RouterError::ValidationError(_))
        ));
        assert!(matches!(
            validate_wpa_passphrase("bad\x7fchar12"),
            Err(RouterError::ValidationError(_))
        ));
    }

    #[test]
    fn validates_wifi_update_payload() {
        let payload = WifiUpdatePayload {
            id: " DEV.WIFI.AP5 ".into(),
            ssid: " HomeWiFi_5G ".into(),
            password: "ValidPassword123".into(),
            enabled: true,
            hidden: false,
        };
        let validated = validate_wifi_update(&payload).unwrap();
        assert_eq!(validated.id, "DEV.WIFI.AP5");
        assert_eq!(validated.ssid, "HomeWiFi_5G");
    }
}
