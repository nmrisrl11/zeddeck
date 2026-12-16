use std::net::Ipv4Addr;
use std::time::Duration;

use reqwest::redirect;
use url::{Host, Url};

use crate::error::RouterError;
use crate::models::{
    AdminPasswordPayload, ParentalControlPayload, WifiUpdatePayload, WlanMacFilterRulePayload,
};

/// OS credential service identifier for the native OS keychain (`keyring`).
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
/// - Disables system/environment HTTP proxies (`no_proxy()`) so local router credentials
///   and session tokens can never be routed off-LAN through `HTTP_PROXY`/`HTTPS_PROXY`.
/// - Disables automatic redirects (`redirect::Policy::none()`) to prevent off-LAN redirects.
/// - Enables an in-memory cookie store for router session cookies (`SID`).
pub fn build_lan_http_client(gateway_url: &Url) -> Result<reqwest::Client, RouterError> {
    // Re-validate unconditionally so callers cannot bypass RFC1918 scoping.
    let _validated = validate_gateway_url(gateway_url.as_str())?;

    reqwest::Client::builder()
        .no_proxy()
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

/// Saves the router admin password in the OS credential manager.
/// Never logs or exposes the password in errors.
pub fn save_password(gateway: &str, username: &str, password: &str) -> Result<(), RouterError> {
    let entry = open_keyring_entry(gateway, username)?;
    entry.set_password(password).map_err(|_| {
        RouterError::KeychainError(
            "Failed to save credentials to the OS credential manager.".into(),
        )
    })
}

/// Loads the saved router admin password from the OS credential manager.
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

/// Deletes the saved router admin password from the OS credential manager.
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

/// Returns `true` if any `(gateway, username)` pair in `remaining_pairs` maps to
/// the same canonical OS keychain account as `(gateway, username)`.
pub fn is_keyring_account_shared<'a>(
    gateway: &str,
    username: &str,
    remaining_pairs: impl IntoIterator<Item = (&'a str, &'a str)>,
) -> Result<bool, RouterError> {
    let target = keyring_account(gateway, username)?;
    for (other_gateway, other_username) in remaining_pairs {
        if let Ok(other_account) = keyring_account(other_gateway, other_username)
            && other_account == target
        {
            return Ok(true);
        }
    }
    Ok(false)
}

/// Removes the saved OS keychain password for `(gateway, username)` unless another
/// retained profile still references the same normalized gateway and username pair.
///
/// Returns `Ok(true)` if credential deletion was attempted, or `Ok(false)` if the
/// credential is still shared by another profile and was preserved.
pub fn delete_profile_credentials_if_unused<'a>(
    gateway: &str,
    username: &str,
    remaining_pairs: impl IntoIterator<Item = (&'a str, &'a str)>,
) -> Result<bool, RouterError> {
    if is_keyring_account_shared(gateway, username, remaining_pairs)? {
        return Ok(false);
    }
    delete_password(gateway, username)?;
    Ok(true)
}

/// Validates a saved router profile name (1..=40 Unicode scalar chars after trimming,
/// with no control characters).
pub fn validate_profile_name(name: &str) -> Result<String, RouterError> {
    if name.chars().any(char::is_control) {
        return Err(RouterError::ValidationError(
            "Profile name cannot contain control characters.".into(),
        ));
    }
    let trimmed = name.trim();
    if trimmed.is_empty() {
        return Err(RouterError::ValidationError(
            "Profile name cannot be empty.".into(),
        ));
    }
    if trimmed.chars().count() > 40 {
        return Err(RouterError::ValidationError(
            "Profile name must be 40 characters or fewer.".into(),
        ));
    }
    Ok(trimmed.to_string())
}

/// Validates a 24-hour `HH:MM` clock time string and returns its canonical zero-padded
/// `HH:MM` representation (e.g. `"00:00"` through `"23:59"`).
pub fn validate_time_hhmm(value: &str) -> Result<String, RouterError> {
    let trimmed = value.trim();
    let Some((_, min_str)) = trimmed.split_once(':') else {
        return Err(RouterError::ValidationError(
            "Time must use 24-hour HH:MM format (e.g. 00:00).".into(),
        ));
    };
    if min_str.len() != 2 {
        return Err(RouterError::ValidationError(
            "Time must use 24-hour HH:MM format with two-digit minutes (e.g. 08:05).".into(),
        ));
    }
    let (_, _, normalized) = parse_clock_time(trimmed)?;
    Ok(normalized)
}

/// Validates the per-SSID maximum connected Wi-Fi clients limit (`1..=64`).
pub fn validate_max_clients(max_clients: u16) -> Result<u16, RouterError> {
    if !(1..=64).contains(&max_clients) {
        return Err(RouterError::ValidationError(
            "Maximum Wi-Fi clients must be between 1 and 64.".into(),
        ));
    }
    Ok(max_clients)
}

/// Validates a Band Steering RSSI threshold in dBm (`-95..=-30`).
pub fn validate_rssi_limit(rssi_dbm: i32) -> Result<i32, RouterError> {
    if !(-95..=-30).contains(&rssi_dbm) {
        return Err(RouterError::ValidationError(
            "RSSI threshold must be between -95 dBm and -30 dBm.".into(),
        ));
    }
    Ok(rssi_dbm)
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
pub fn validate_wifi_update(payload: &WifiUpdatePayload) -> Result<WifiUpdatePayload, RouterError> {
    if payload.id.trim().is_empty() {
        return Err(RouterError::ValidationError(
            "Wi-Fi network identifier cannot be empty.".into(),
        ));
    }
    let ssid = validate_ssid(&payload.ssid)?;
    validate_wpa_passphrase(&payload.password)?;
    let max_clients = match payload.max_clients {
        Some(limit) => Some(validate_max_clients(limit)?),
        None => None,
    };
    Ok(WifiUpdatePayload {
        id: payload.id.trim().to_string(),
        ssid,
        password: payload.password.clone(),
        enabled: payload.enabled,
        hidden: payload.hidden,
        vap_isolation_enabled: payload.vap_isolation_enabled,
        max_clients,
    })
}

/// Validates and normalizes an Ethernet/Wi-Fi MAC address to uppercase colon-separated form
/// (`AA:BB:CC:DD:EE:FF`). Accepts `:` or `-` separators and rejects zero/broadcast addresses.
pub fn validate_mac_address(mac: &str) -> Result<String, RouterError> {
    let trimmed = mac.trim();
    if trimmed.is_empty() {
        return Err(RouterError::ValidationError(
            "MAC address cannot be empty.".into(),
        ));
    }

    let separator = if trimmed.contains(':') && !trimmed.contains('-') {
        ':'
    } else if trimmed.contains('-') && !trimmed.contains(':') {
        '-'
    } else {
        return Err(RouterError::ValidationError(
            "Enter a valid MAC address (e.g. AA:BB:CC:DD:EE:FF).".into(),
        ));
    };

    let parts: Vec<&str> = trimmed.split(separator).collect();
    if parts.len() != 6
        || !parts
            .iter()
            .all(|part| part.len() == 2 && part.bytes().all(|b| b.is_ascii_hexdigit()))
    {
        return Err(RouterError::ValidationError(
            "Enter a valid MAC address (e.g. AA:BB:CC:DD:EE:FF).".into(),
        ));
    }

    let normalized = parts
        .iter()
        .map(|part| part.to_ascii_uppercase())
        .collect::<Vec<_>>()
        .join(":");

    if normalized == "00:00:00:00:00:00" || normalized == "FF:FF:FF:FF:FF:FF" {
        return Err(RouterError::ValidationError(
            "All-zero and broadcast MAC addresses cannot be used in access control rules.".into(),
        ));
    }

    Ok(normalized)
}

/// Parses a 24-hour `HH:MM` clock string into `(hour, minute)` and returns its canonical `HH:MM` form.
pub fn parse_clock_time(value: &str) -> Result<(u8, u8, String), RouterError> {
    let trimmed = value.trim();
    let Some((hour_str, min_str)) = trimmed.split_once(':') else {
        return Err(RouterError::ValidationError(
            "Time must use 24-hour HH:MM format (e.g. 00:00).".into(),
        ));
    };

    if !(1..=2).contains(&hour_str.len())
        || !(1..=2).contains(&min_str.len())
        || !hour_str.bytes().all(|b| b.is_ascii_digit())
        || !min_str.bytes().all(|b| b.is_ascii_digit())
    {
        return Err(RouterError::ValidationError(
            "Time must use 24-hour HH:MM format (e.g. 00:00).".into(),
        ));
    }

    let hour: u8 = hour_str
        .parse()
        .map_err(|_| RouterError::ValidationError("Hour must be between 00 and 23.".into()))?;
    let minute: u8 = min_str
        .parse()
        .map_err(|_| RouterError::ValidationError("Minute must be between 00 and 59.".into()))?;

    if hour > 23 || minute > 59 {
        return Err(RouterError::ValidationError(
            "Time must be between 00:00 and 23:59.".into(),
        ));
    }

    Ok((hour, minute, format!("{hour:02}:{minute:02}")))
}

/// Validates and normalizes a [`ParentalControlPayload`] before sending it to the router.
pub fn validate_parental_control_payload(
    payload: &ParentalControlPayload,
) -> Result<ParentalControlPayload, RouterError> {
    let id = match payload.id.as_deref() {
        Some(raw) => {
            let trimmed = raw.trim();
            if trimmed.is_empty() {
                return Err(RouterError::ValidationError(
                    "Rule identifier cannot be empty when updating an existing rule.".into(),
                ));
            }
            Some(trimmed.to_string())
        }
        None => None,
    };

    let name = payload.name.trim();
    if name.is_empty() {
        return Err(RouterError::ValidationError(
            "Rule name cannot be empty.".into(),
        ));
    }
    if name.len() > 32 {
        return Err(RouterError::ValidationError(
            "Rule name must be 32 bytes or fewer.".into(),
        ));
    }
    if name.chars().any(char::is_control) {
        return Err(RouterError::ValidationError(
            "Rule name cannot contain control characters.".into(),
        ));
    }

    let mac_address = validate_mac_address(&payload.mac_address)?;

    if payload.days_mask == 0 || payload.days_mask > 0b0111_1111 {
        return Err(RouterError::ValidationError(
            "Select at least one day of the week for the rule schedule.".into(),
        ));
    }

    let (start_h, start_m, start_time) = parse_clock_time(&payload.start_time)?;
    let (end_h, end_m, end_time) = parse_clock_time(&payload.end_time)?;
    if (start_h, start_m) >= (end_h, end_m) {
        return Err(RouterError::ValidationError(
            "End time must be later than start time.".into(),
        ));
    }

    Ok(ParentalControlPayload {
        id,
        name: name.to_string(),
        mac_address,
        enabled: payload.enabled,
        days_mask: payload.days_mask,
        start_time,
        end_time,
    })
}

/// Validates and normalizes a [`WlanMacFilterRulePayload`] before sending it to the router.
pub fn validate_wlan_mac_filter_rule(
    payload: &WlanMacFilterRulePayload,
) -> Result<WlanMacFilterRulePayload, RouterError> {
    let id = match payload.id.as_deref() {
        Some(raw) => {
            let trimmed = raw.trim();
            if trimmed.is_empty() || trimmed == "-1" {
                return Err(RouterError::ValidationError(
                    "MAC filter rule identifier cannot be empty when updating an existing rule."
                        .into(),
                ));
            }
            Some(trimmed.to_string())
        }
        None => None,
    };

    let name = payload.name.trim();
    if name.is_empty() {
        return Err(RouterError::ValidationError(
            "Rule name cannot be empty.".into(),
        ));
    }
    if name.len() > 32 {
        return Err(RouterError::ValidationError(
            "Rule name must be 32 bytes or fewer.".into(),
        ));
    }
    if name.chars().any(char::is_control) {
        return Err(RouterError::ValidationError(
            "Rule name cannot contain control characters.".into(),
        ));
    }

    let ssid_id = payload.ssid_id.trim();
    if ssid_id.is_empty() || ssid_id.chars().any(char::is_control) {
        return Err(RouterError::ValidationError(
            "Select a valid Wi-Fi SSID for the MAC filter rule.".into(),
        ));
    }

    let mac_address = validate_mac_address(&payload.mac_address)?;

    Ok(WlanMacFilterRulePayload {
        id,
        name: name.to_string(),
        ssid_id: ssid_id.to_string(),
        mac_address,
    })
}

/// Validates a router admin password change payload against ZTE F670L firmware rules
/// (`devauth_accountmgr_lua.lua` `ChkPass`: printable ASCII `8..=63` chars; either >= 15 chars
/// or at least 3 of 4 categories: digit, lowercase, uppercase, ASCII special symbol).
///
/// Security invariant: Never echoes `current_password` or `new_password` in error messages.
pub fn validate_admin_password_change(payload: &AdminPasswordPayload) -> Result<(), RouterError> {
    if payload.current_password.is_empty() {
        return Err(RouterError::ValidationError(
            "Current password cannot be empty.".into(),
        ));
    }

    let new_bytes = payload.new_password.as_bytes();
    if !(8..=63).contains(&new_bytes.len()) {
        return Err(RouterError::ValidationError(
            "New password must be between 8 and 63 characters.".into(),
        ));
    }
    if !new_bytes.iter().all(|&b| (0x20..=0x7E).contains(&b)) {
        return Err(RouterError::ValidationError(
            "New password must use printable ASCII characters only.".into(),
        ));
    }

    if payload.new_password == payload.current_password {
        return Err(RouterError::ValidationError(
            "New password must be different from the current password.".into(),
        ));
    }

    if new_bytes.len() < 15 {
        let mut categories = 0u8;
        if new_bytes.iter().any(u8::is_ascii_digit) {
            categories += 1;
        }
        if new_bytes.iter().any(u8::is_ascii_lowercase) {
            categories += 1;
        }
        if new_bytes.iter().any(u8::is_ascii_uppercase) {
            categories += 1;
        }
        if new_bytes.iter().any(u8::is_ascii_punctuation) {
            categories += 1;
        }
        if categories < 3 {
            return Err(RouterError::ValidationError(
                "New password must be at least 15 characters or include 3 of: uppercase, lowercase, digits, and special symbols."
                    .into(),
            ));
        }
    }

    Ok(())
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
            vap_isolation_enabled: Some(true),
            max_clients: Some(16),
        };
        let validated = validate_wifi_update(&payload).unwrap();
        assert_eq!(validated.id, "DEV.WIFI.AP5");
        assert_eq!(validated.ssid, "HomeWiFi_5G");
        assert_eq!(validated.vap_isolation_enabled, Some(true));
        assert_eq!(validated.max_clients, Some(16));

        let mut bad_max_clients = payload;
        bad_max_clients.max_clients = Some(65);
        assert!(matches!(
            validate_wifi_update(&bad_max_clients),
            Err(RouterError::ValidationError(_))
        ));
    }

    #[test]
    fn validates_and_normalizes_mac_addresses() {
        assert_eq!(
            validate_mac_address(" aa:bb:cc:dd:ee:01 ").unwrap(),
            "AA:BB:CC:DD:EE:01"
        );
        assert_eq!(
            validate_mac_address("02-1a-2b-3c-4d-5e").unwrap(),
            "02:1A:2B:3C:4D:5E"
        );

        let invalid_macs = [
            "",
            "   ",
            "AA:BB:CC:DD:EE",
            "AA:BB:CC:DD:EE:FF:00",
            "AA:BB-CC:DD:EE:01",
            "GG:BB:CC:DD:EE:01",
            "A:BB:CC:DD:EE:01",
            "00:00:00:00:00:00",
            "ff:ff:ff:ff:ff:ff",
            "AABBCCDDEEFF",
        ];
        for bad in invalid_macs {
            assert!(
                matches!(
                    validate_mac_address(bad),
                    Err(RouterError::ValidationError(_))
                ),
                "expected ValidationError for MAC {bad:?}"
            );
        }
    }

    #[test]
    fn validates_parental_control_payload_rules() {
        let payload = ParentalControlPayload {
            id: Some(" IGD.PCTRL1 ".into()),
            name: "  Kids Tablet  ".into(),
            mac_address: "02-00-00-00-03-01".into(),
            enabled: true,
            days_mask: 127,
            start_time: "0:00".into(),
            end_time: "23:59".into(),
        };
        let validated = validate_parental_control_payload(&payload).unwrap();
        assert_eq!(validated.id.as_deref(), Some("IGD.PCTRL1"));
        assert_eq!(validated.name, "Kids Tablet");
        assert_eq!(validated.mac_address, "02:00:00:00:03:01");
        assert_eq!(validated.start_time, "00:00");
        assert_eq!(validated.end_time, "23:59");

        // Reject invalid name, days_mask, and time ordering
        let mut bad_days = validated.clone();
        bad_days.days_mask = 0;
        assert!(matches!(
            validate_parental_control_payload(&bad_days),
            Err(RouterError::ValidationError(_))
        ));

        let mut bad_days_high = validated.clone();
        bad_days_high.days_mask = 128;
        assert!(matches!(
            validate_parental_control_payload(&bad_days_high),
            Err(RouterError::ValidationError(_))
        ));

        let mut bad_time_order = validated.clone();
        bad_time_order.start_time = "22:00".into();
        bad_time_order.end_time = "08:00".into();
        assert!(matches!(
            validate_parental_control_payload(&bad_time_order),
            Err(RouterError::ValidationError(_))
        ));

        let mut bad_name = validated.clone();
        bad_name.name = "x".repeat(33);
        assert!(matches!(
            validate_parental_control_payload(&bad_name),
            Err(RouterError::ValidationError(_))
        ));

        let mut empty_id = validated;
        empty_id.id = Some("   ".into());
        assert!(matches!(
            validate_parental_control_payload(&empty_id),
            Err(RouterError::ValidationError(_))
        ));
    }

    #[test]
    fn validates_wlan_mac_filter_rule_payload() {
        let payload = WlanMacFilterRulePayload {
            id: Some(" DEV.ACL3 ".into()),
            name: "  Guest Phone  ".into(),
            ssid_id: " DEV.WIFI.AP1 ".into(),
            mac_address: "02-aa-bb-cc-dd-01".into(),
        };
        let validated = validate_wlan_mac_filter_rule(&payload).unwrap();
        assert_eq!(validated.id.as_deref(), Some("DEV.ACL3"));
        assert_eq!(validated.name, "Guest Phone");
        assert_eq!(validated.ssid_id, "DEV.WIFI.AP1");
        assert_eq!(validated.mac_address, "02:AA:BB:CC:DD:01");

        let mut bad_name = validated.clone();
        bad_name.name = "x".repeat(33);
        assert!(matches!(
            validate_wlan_mac_filter_rule(&bad_name),
            Err(RouterError::ValidationError(_))
        ));

        let mut empty_ssid = validated.clone();
        empty_ssid.ssid_id = "   ".into();
        assert!(matches!(
            validate_wlan_mac_filter_rule(&empty_ssid),
            Err(RouterError::ValidationError(_))
        ));

        let mut bad_mac = validated.clone();
        bad_mac.mac_address = "00:00:00:00:00:00".into();
        assert!(matches!(
            validate_wlan_mac_filter_rule(&bad_mac),
            Err(RouterError::ValidationError(_))
        ));

        let mut dash_id = validated;
        dash_id.id = Some("-1".into());
        assert!(matches!(
            validate_wlan_mac_filter_rule(&dash_id),
            Err(RouterError::ValidationError(_))
        ));
    }

    #[test]
    fn validates_admin_password_change_without_echoing_secrets() {
        // Valid 8-char with 3/4 categories (upper, lower, digit)
        let ok_short = AdminPasswordPayload {
            current_password: "OldPassword1!".into(),
            new_password: "NewPass12".into(),
        };
        assert!(validate_admin_password_change(&ok_short).is_ok());

        // Valid 15-char passphrase (length >= 15 bypasses 3-of-4 category check)
        let ok_long = AdminPasswordPayload {
            current_password: "OldPassword1!".into(),
            new_password: "alllowercasepass".into(),
        };
        assert!(validate_admin_password_change(&ok_long).is_ok());

        // Rejects empty current password
        let empty_cur = AdminPasswordPayload {
            current_password: "".into(),
            new_password: "StrongPass1!".into(),
        };
        assert!(matches!(
            validate_admin_password_change(&empty_cur),
            Err(RouterError::ValidationError(_))
        ));

        // Rejects too short
        let too_short = AdminPasswordPayload {
            current_password: "OldPassword1!".into(),
            new_password: "Ab1!xyz".into(),
        };
        let err = validate_admin_password_change(&too_short).unwrap_err();
        assert!(!err.to_string().contains("Ab1!xyz"));
        assert!(!err.to_string().contains("OldPassword1!"));

        // Rejects weak (<15 chars and <3 categories)
        let weak = AdminPasswordPayload {
            current_password: "OldPassword1!".into(),
            new_password: "weakpass12".into(),
        };
        let weak_err = validate_admin_password_change(&weak).unwrap_err();
        assert!(matches!(weak_err, RouterError::ValidationError(_)));
        assert!(!weak_err.to_string().contains("weakpass12"));

        // Rejects identical current & new password
        let same = AdminPasswordPayload {
            current_password: "SameStrong1!".into(),
            new_password: "SameStrong1!".into(),
        };
        let same_err = validate_admin_password_change(&same).unwrap_err();
        assert!(matches!(same_err, RouterError::ValidationError(_)));
        assert!(!same_err.to_string().contains("SameStrong1!"));

        // Rejects non-ASCII
        let non_ascii = AdminPasswordPayload {
            current_password: "OldPassword1!".into(),
            new_password: "Pässwörd123!".into(),
        };
        assert!(matches!(
            validate_admin_password_change(&non_ascii),
            Err(RouterError::ValidationError(_))
        ));
    }

    #[test]
    fn validates_profile_name_boundaries() {
        assert_eq!(
            validate_profile_name("  Home Fiber Router  ").unwrap(),
            "Home Fiber Router"
        );
        assert_eq!(validate_profile_name("A").unwrap(), "A");
        assert_eq!(
            validate_profile_name(&"x".repeat(40))
                .unwrap()
                .chars()
                .count(),
            40
        );

        assert!(matches!(
            validate_profile_name(""),
            Err(RouterError::ValidationError(_))
        ));
        assert!(matches!(
            validate_profile_name("    "),
            Err(RouterError::ValidationError(_))
        ));
        assert!(matches!(
            validate_profile_name(&"x".repeat(41)),
            Err(RouterError::ValidationError(_))
        ));
        assert!(matches!(
            validate_profile_name("Home\nRouter"),
            Err(RouterError::ValidationError(_))
        ));
        assert!(matches!(
            validate_profile_name("Home\tRouter"),
            Err(RouterError::ValidationError(_))
        ));
    }

    #[test]
    fn validates_time_hhmm_boundaries() {
        assert_eq!(validate_time_hhmm("00:00").unwrap(), "00:00");
        assert_eq!(validate_time_hhmm(" 08:30 ").unwrap(), "08:30");
        assert_eq!(validate_time_hhmm("9:05").unwrap(), "09:05");
        assert_eq!(validate_time_hhmm("23:59").unwrap(), "23:59");

        let invalid = [
            "", "24:00", "23:60", "8:5", "-1:00", "12:34:56", "ab:cd", "1200",
        ];
        for bad in invalid {
            assert!(
                matches!(
                    validate_time_hhmm(bad),
                    Err(RouterError::ValidationError(_))
                ),
                "expected ValidationError for time {bad:?}"
            );
        }
    }

    #[test]
    fn validates_max_clients_and_rssi_limit_bounds() {
        assert_eq!(validate_max_clients(1).unwrap(), 1);
        assert_eq!(validate_max_clients(32).unwrap(), 32);
        assert_eq!(validate_max_clients(64).unwrap(), 64);
        assert!(matches!(
            validate_max_clients(0),
            Err(RouterError::ValidationError(_))
        ));
        assert!(matches!(
            validate_max_clients(65),
            Err(RouterError::ValidationError(_))
        ));

        assert_eq!(validate_rssi_limit(-95).unwrap(), -95);
        assert_eq!(validate_rssi_limit(-70).unwrap(), -70);
        assert_eq!(validate_rssi_limit(-30).unwrap(), -30);
        assert!(matches!(
            validate_rssi_limit(-96),
            Err(RouterError::ValidationError(_))
        ));
        assert!(matches!(
            validate_rssi_limit(-29),
            Err(RouterError::ValidationError(_))
        ));
        assert!(matches!(
            validate_rssi_limit(0),
            Err(RouterError::ValidationError(_))
        ));
    }

    #[test]
    fn detects_shared_keyring_accounts_across_normalized_urls() {
        let remaining = [
            ("https://192.168.1.1/", " admin "),
            ("https://192.168.100.1", "adminpldt"),
        ];
        assert!(is_keyring_account_shared("https://192.168.1.1", "admin", remaining).unwrap());
        assert!(!is_keyring_account_shared("https://192.168.1.1", "adminpldt", remaining).unwrap());
        assert!(!is_keyring_account_shared("https://10.0.0.1", "admin", remaining).unwrap());
    }
}
