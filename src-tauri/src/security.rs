use std::net::{Ipv4Addr, Ipv6Addr};
use std::time::Duration;

use reqwest::redirect;
use url::{Host, Url};

use crate::error::RouterError;
use crate::models::{
    AdminPasswordPayload, DdnsUpdatePayload, DhcpStaticLeasePayload, DmzPayload,
    FirewallConfigPayload, ParentalControlPayload, PortForwardingPayload, RouterDiagnosticRequest,
    UpnpConfigPayload, UrlFilterRulePayload, WifiRadioRfPayload, WifiUpdatePayload,
    WlanMacFilterRulePayload,
};

/// OS credential service identifier for the native OS keychain (`keyring`).
const KEYRING_SERVICE: &str = "com.zeddeck.desktop";

const HTTP_CONNECT_TIMEOUT: Duration = Duration::from_secs(5);
const HTTP_REQUEST_TIMEOUT: Duration = Duration::from_secs(15);

/// Returns `true` only if `ip` is a strict RFC1918 private LAN IPv4 address
/// (`10.0.0.0/8`, `172.16.0.0/12`, or `192.168.0.0/16`), excluding loopback,
/// `0.0.0.0`, multicast, broadcast, link-local, CGNAT, and public addresses.
const fn is_strict_rfc1918_ipv4(ip: Ipv4Addr) -> bool {
    let [a, b, _, _] = ip.octets();
    (a == 192 && b == 168) || a == 10 || (a == 172 && b >= 16 && b <= 31)
}

/// Returns `true` only if `ip` is an RFC1918 private LAN IPv4 address
/// (`192.168.0.0/16`, `10.0.0.0/8`, `172.16.0.0/12`) or `127.0.0.1` (local mock).
pub const fn is_allowed_lan_ipv4(ip: Ipv4Addr) -> bool {
    let [a, b, c, d] = ip.octets();
    is_strict_rfc1918_ipv4(ip) || (a == 127 && b == 0 && c == 0 && d == 1)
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

/// Validates and normalizes an optional custom router login portal path
/// (e.g. `"/PLDTadminLogin"`, `"/fh"`, `"/isp/admin-1"`).
///
/// - `None`, blank whitespace, or `"/"` normalize to `Ok(None)` (gateway root).
/// - Non-empty values must start with `'/'`, contain only `[A-Za-z0-9/_-]`,
///   forbid `".."`, `"//"`, whitespace, `'?'`, `'#'`, and control characters,
///   and be at most 64 characters long.
/// - Strips a trailing `'/'` when length > 1.
pub fn validate_login_path(input: Option<&str>) -> Result<Option<String>, RouterError> {
    let Some(raw) = input else {
        return Ok(None);
    };

    if raw.chars().any(char::is_control) {
        return Err(RouterError::ValidationError(
            "Login portal path cannot contain control characters.".into(),
        ));
    }

    let trimmed = raw.trim();
    if trimmed.is_empty() || trimmed == "/" {
        return Ok(None);
    }

    if !trimmed.starts_with('/') {
        return Err(RouterError::ValidationError(
            "Login portal path must start with '/' (e.g. /PLDTadminLogin).".into(),
        ));
    }

    if trimmed.contains("//") {
        return Err(RouterError::ValidationError(
            "Login portal path cannot contain consecutive slashes ('//').".into(),
        ));
    }

    let normalized = if trimmed.len() > 1 {
        trimmed.strip_suffix('/').unwrap_or(trimmed)
    } else {
        trimmed
    };
    if normalized.is_empty() {
        return Ok(None);
    }

    if normalized.len() > 64 {
        return Err(RouterError::ValidationError(
            "Login portal path must be 64 characters or fewer.".into(),
        ));
    }

    if normalized.contains("..") {
        return Err(RouterError::ValidationError(
            "Login portal path cannot contain '..'.".into(),
        ));
    }

    if normalized.chars().any(char::is_whitespace)
        || normalized.contains('?')
        || normalized.contains('#')
    {
        return Err(RouterError::ValidationError(
            "Login portal path cannot contain whitespace, query parameters ('?'), or fragments ('#')."
                .into(),
        ));
    }

    if !normalized
        .bytes()
        .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'/' | b'_' | b'-'))
    {
        return Err(RouterError::ValidationError(
            "Login portal path may only contain letters, digits, '/', '_', and '-'.".into(),
        ));
    }

    Ok(Some(normalized.to_string()))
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
fn keyring_account(gateway: &str, username: &str) -> Result<String, RouterError> {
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
fn delete_password(gateway: &str, username: &str) -> Result<(), RouterError> {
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
fn is_keyring_account_shared<'a>(
    gateway: &str,
    username: &str,
    remaining_pairs: impl IntoIterator<Item = (&'a str, &'a str)>,
) -> Result<bool, RouterError> {
    let target = keyring_account(gateway, username)?;
    for (other_gateway, other_username) in remaining_pairs {
        if keyring_account(other_gateway, other_username)
            .is_ok_and(|other_account| other_account == target)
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
fn validate_ssid(ssid: &str) -> Result<String, RouterError> {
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
fn validate_wpa_passphrase(passphrase: &str) -> Result<(), RouterError> {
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

/// Shared helper validating a non-empty rule name up to `max_bytes` UTF-8 bytes without control chars.
fn validate_rule_name(raw: &str, max_bytes: usize) -> Result<String, RouterError> {
    if raw.chars().any(char::is_control) {
        return Err(RouterError::ValidationError(
            "Rule name cannot contain control characters.".into(),
        ));
    }
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err(RouterError::ValidationError(
            "Rule name cannot be empty.".into(),
        ));
    }
    if trimmed.len() > max_bytes {
        return Err(RouterError::ValidationError(format!(
            "Rule name must be {max_bytes} bytes or fewer."
        )));
    }
    Ok(trimmed.to_string())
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

    let name = validate_rule_name(&payload.name, 32)?;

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
        name,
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

    let name = validate_rule_name(&payload.name, 32)?;

    let ssid_id = payload.ssid_id.trim();
    if ssid_id.is_empty() || ssid_id.chars().any(char::is_control) {
        return Err(RouterError::ValidationError(
            "Select a valid Wi-Fi SSID for the MAC filter rule.".into(),
        ));
    }

    let mac_address = validate_mac_address(&payload.mac_address)?;

    Ok(WlanMacFilterRulePayload {
        id,
        name,
        ssid_id: ssid_id.to_string(),
        mac_address,
    })
}

/// Validates a port forwarding rule instance identifier (`_InstID`), rejecting empty,
/// control-character, or sentinel (`-1`) values.
pub fn validate_port_forwarding_rule_id(id: &str) -> Result<String, RouterError> {
    validate_instance_id(id, "Port forwarding rule identifier cannot be empty.")
}

fn validate_instance_id(id: &str, empty_message: &str) -> Result<String, RouterError> {
    let trimmed = id.trim();
    if trimmed.is_empty() || trimmed == "-1" || trimmed.chars().any(char::is_control) {
        return Err(RouterError::ValidationError(empty_message.into()));
    }
    Ok(trimmed.to_string())
}

/// Validates a static DHCP lease instance identifier (`_InstID`).
pub fn validate_dhcp_static_lease_id(id: &str) -> Result<String, RouterError> {
    validate_instance_id(id, "DHCP static lease identifier cannot be empty.")
}

/// Validates and normalizes a [`DhcpStaticLeasePayload`] before sending it to the router.
pub fn validate_dhcp_static_lease_payload(
    payload: &DhcpStaticLeasePayload,
) -> Result<DhcpStaticLeasePayload, RouterError> {
    let id = match payload.id.as_deref() {
        Some(raw) => Some(validate_dhcp_static_lease_id(raw)?),
        None => None,
    };
    let name = validate_rule_name(&payload.name, 32)?;
    let mac_address = validate_mac_address(&payload.mac_address)?;
    let ip_address = validate_lan_client_ipv4(&payload.ip_address)?;

    Ok(DhcpStaticLeasePayload {
        id,
        name,
        mac_address,
        ip_address,
    })
}

/// Validates and normalizes a [`WifiRadioRfPayload`] before sending it to the router.
pub fn validate_wifi_rf_payload(
    payload: &WifiRadioRfPayload,
) -> Result<WifiRadioRfPayload, RouterError> {
    let id = validate_instance_id(&payload.id, "Wi-Fi radio identifier cannot be empty.")?;

    let channel = payload.channel.trim();
    if channel.chars().any(char::is_control) || channel.len() > 16 {
        return Err(RouterError::ValidationError(
            "Wi-Fi channel value is invalid.".into(),
        ));
    }
    if !payload.auto_channel && (channel.is_empty() || !channel.bytes().all(|b| b.is_ascii_digit()))
    {
        return Err(RouterError::ValidationError(
            "Select a valid numeric Wi-Fi channel when Auto Channel is off.".into(),
        ));
    }

    let bandwidth = payload.bandwidth.trim();
    if bandwidth.is_empty() || bandwidth.len() > 16 || bandwidth.chars().any(char::is_control) {
        return Err(RouterError::ValidationError(
            "Select a valid Wi-Fi channel bandwidth.".into(),
        ));
    }

    if !(1..=100).contains(&payload.tx_power_percent) {
        return Err(RouterError::ValidationError(
            "Wi-Fi transmit power must be between 1% and 100%.".into(),
        ));
    }

    Ok(WifiRadioRfPayload {
        id,
        auto_channel: payload.auto_channel,
        auto_channel_skip_dfs: payload.auto_channel && payload.auto_channel_skip_dfs,
        channel: channel.to_string(),
        bandwidth: bandwidth.to_string(),
        tx_power_percent: payload.tx_power_percent,
    })
}

/// Validates and normalizes a [`DmzPayload`] before sending it to the router.
///
/// When `enabled` is `true`, `internal_client` MUST be a strict RFC1918 LAN IPv4 address.
/// When `enabled` is `false`, `internal_client` may be blank or a valid RFC1918 LAN IPv4 address.
pub fn validate_dmz_payload(payload: &DmzPayload) -> Result<DmzPayload, RouterError> {
    let trimmed = payload.internal_client.trim();
    let internal_client = if payload.enabled {
        validate_lan_client_ipv4(trimmed)?
    } else if trimmed.is_empty() {
        String::new()
    } else {
        validate_lan_client_ipv4(trimmed)?
    };

    Ok(DmzPayload {
        enabled: payload.enabled,
        internal_client,
    })
}

/// Validates a [`FirewallConfigPayload`] against ZTE F670L firmware bounds
/// (`firewall_dos_lua.lua`: `Threshold` in `1..=65535`).
pub fn validate_firewall_config_payload(
    payload: &FirewallConfigPayload,
) -> Result<FirewallConfigPayload, RouterError> {
    if !(1..=65_535).contains(&payload.dos_threshold) {
        return Err(RouterError::ValidationError(
            "Anti-DoS threshold must be between 1 and 65535.".into(),
        ));
    }

    Ok(payload.clone())
}

/// Validates an [`UpnpConfigPayload`] against ZTE F670L firmware bounds
/// (`upnp_upnp_lua.lua`: `ADPeriod` in `4..=1440` minutes, `TTL` in `1..=255` hops).
pub fn validate_upnp_config_payload(
    payload: &UpnpConfigPayload,
) -> Result<UpnpConfigPayload, RouterError> {
    if !(4..=1_440).contains(&payload.advertisement_period_minutes) {
        return Err(RouterError::ValidationError(
            "UPnP advertisement period must be between 4 and 1440 minutes.".into(),
        ));
    }
    if !(1..=255).contains(&payload.ttl) {
        return Err(RouterError::ValidationError(
            "UPnP TTL must be between 1 and 255 hops.".into(),
        ));
    }

    Ok(payload.clone())
}

/// Validates a URL filter rule instance identifier (`_InstID`).
pub fn validate_url_filter_rule_id(id: &str) -> Result<String, RouterError> {
    validate_instance_id(id, "URL filter rule identifier cannot be empty.")
}

/// Validates and normalizes a [`UrlFilterRulePayload`] before sending it to the router.
///
/// Matches ZTE F670L firmware bounds (`firewall_urlfilter_m.lua`):
/// - `name`: `1..=32` UTF-8 bytes, no control characters.
/// - `url`: `1..=128` printable ASCII characters without whitespace or control characters.
pub fn validate_url_filter_rule_payload(
    payload: &UrlFilterRulePayload,
) -> Result<UrlFilterRulePayload, RouterError> {
    let id = match payload.id.as_deref() {
        Some(raw) => Some(validate_url_filter_rule_id(raw)?),
        None => None,
    };

    let name = validate_rule_name(&payload.name, 32)?;

    if payload.url.chars().any(char::is_control) {
        return Err(RouterError::ValidationError(
            "URL filter pattern cannot contain control characters.".into(),
        ));
    }
    let url = payload.url.trim();
    if url.is_empty() {
        return Err(RouterError::ValidationError(
            "URL filter pattern cannot be empty.".into(),
        ));
    }
    if url.len() > 128 {
        return Err(RouterError::ValidationError(
            "URL filter pattern must be 128 characters or fewer.".into(),
        ));
    }
    if !url.bytes().all(|b| (0x21..=0x7E).contains(&b)) {
        return Err(RouterError::ValidationError(
            "URL filter pattern must use printable ASCII characters without spaces.".into(),
        ));
    }

    Ok(UrlFilterRulePayload {
        id,
        name,
        url: url.to_string(),
    })
}

/// Checks whether `candidate` is an RFC-compliant ASCII hostname (`1..=253` chars,
/// dot-separated alphanumeric/hyphen labels, never purely numeric).
pub fn is_valid_rfc_hostname(candidate: &str) -> bool {
    if candidate.is_empty() || candidate.len() > 253 {
        return false;
    }
    if candidate.starts_with('-') || candidate.starts_with('.') || candidate.ends_with('.') {
        return false;
    }
    if !candidate
        .bytes()
        .all(|b| b.is_ascii_alphanumeric() || b == b'.' || b == b'-')
    {
        return false;
    }
    // Purely numeric dot-separated tokens (e.g. `999.999.999.999` or `1.2.3.4.5`) are
    // malformed IPv4 literals, not hostnames.
    if candidate.bytes().all(|b| b.is_ascii_digit() || b == b'.') {
        return false;
    }

    for label in candidate.split('.') {
        if label.is_empty() || label.len() > 63 {
            return false;
        }
        let bytes = label.as_bytes();
        if !bytes[0].is_ascii_alphanumeric() || !bytes[bytes.len() - 1].is_ascii_alphanumeric() {
            return false;
        }
    }

    true
}

/// Validates and normalizes an IPv4, IPv6, or RFC-compliant ASCII hostname diagnostic target,
/// rejecting leading `-`, whitespace, control characters, and shell metacharacters.
pub fn validate_diagnostic_host_target(target: &str) -> Result<String, RouterError> {
    if target.chars().any(char::is_control) {
        return Err(RouterError::ValidationError(
            "Diagnostic target cannot contain spaces or control characters.".into(),
        ));
    }
    let trimmed = target.trim();
    if trimmed.is_empty() {
        return Err(RouterError::ValidationError(
            "Diagnostic target cannot be empty.".into(),
        ));
    }
    if trimmed.len() > 253 {
        return Err(RouterError::ValidationError(
            "Diagnostic target must be 253 characters or fewer.".into(),
        ));
    }
    if trimmed.starts_with('-') {
        return Err(RouterError::ValidationError(
            "Diagnostic target cannot start with '-'.".into(),
        ));
    }
    if trimmed.chars().any(char::is_whitespace) {
        return Err(RouterError::ValidationError(
            "Diagnostic target cannot contain spaces or control characters.".into(),
        ));
    }

    if let Ok(ipv4) = trimmed.parse::<Ipv4Addr>() {
        return Ok(ipv4.to_string());
    }
    if let Ok(ipv6) = trimmed.parse::<Ipv6Addr>() {
        return Ok(ipv6.to_string());
    }
    if is_valid_rfc_hostname(trimmed) {
        return Ok(trimmed.to_ascii_lowercase());
    }

    Err(RouterError::ValidationError(
        "Enter a valid IPv4 address, IPv6 address, or hostname (letters, digits, dots, and hyphens only)."
            .into(),
    ))
}

/// Validates and normalizes a [`RouterDiagnosticRequest`] before invoking router-side ping/traceroute.
pub fn validate_router_diagnostic_request(
    request: &RouterDiagnosticRequest,
) -> Result<RouterDiagnosticRequest, RouterError> {
    let target = validate_diagnostic_host_target(&request.target)?;

    let interface_id = match request.interface_id.as_deref() {
        Some(raw) => {
            if raw.chars().any(char::is_control) {
                return Err(RouterError::ValidationError(
                    "Interface identifier cannot contain control characters.".into(),
                ));
            }
            let trimmed = raw.trim();
            if trimmed.is_empty() {
                None
            } else {
                if trimmed.len() > 64 || !trimmed.bytes().all(|b| (0x21..=0x7E).contains(&b)) {
                    return Err(RouterError::ValidationError(
                        "Interface identifier must use printable ASCII characters without spaces."
                            .into(),
                    ));
                }
                Some(trimmed.to_string())
            }
        }
        None => None,
    };

    Ok(RouterDiagnosticRequest {
        kind: request.kind,
        target,
        interface_id,
    })
}

/// Validates and normalizes a [`DdnsUpdatePayload`] before sending it to the router.
///
/// Security invariant: Never echoes `password` in error messages.
pub fn validate_ddns_update_payload(
    payload: &DdnsUpdatePayload,
) -> Result<DdnsUpdatePayload, RouterError> {
    if payload.provider.chars().any(char::is_control) {
        return Err(RouterError::ValidationError(
            "DDNS provider name cannot contain control characters.".into(),
        ));
    }
    let provider = payload.provider.trim();
    if payload.enabled && provider.is_empty() {
        return Err(RouterError::ValidationError(
            "Select a DDNS provider before enabling Dynamic DNS.".into(),
        ));
    }
    if provider.len() > 64 || !provider.bytes().all(|b| (0x21..=0x7E).contains(&b)) {
        return Err(RouterError::ValidationError(
            "DDNS provider name must use printable ASCII characters without spaces.".into(),
        ));
    }

    if payload.username.chars().any(char::is_control) {
        return Err(RouterError::ValidationError(
            "DDNS username cannot contain control characters.".into(),
        ));
    }
    let username = payload.username.trim();
    if payload.enabled && username.is_empty() {
        return Err(RouterError::ValidationError(
            "DDNS username cannot be empty when Dynamic DNS is enabled.".into(),
        ));
    }
    if username.len() > 64 || !username.bytes().all(|b| (0x20..=0x7E).contains(&b)) {
        return Err(RouterError::ValidationError(
            "DDNS username must be 64 printable ASCII characters or fewer.".into(),
        ));
    }

    if payload.domain_name.chars().any(char::is_control) {
        return Err(RouterError::ValidationError(
            "DDNS domain name cannot contain control characters.".into(),
        ));
    }
    let domain_name = payload.domain_name.trim();
    let provider_omits_domain =
        provider.eq_ignore_ascii_case("DtDNS") || provider.eq_ignore_ascii_case("phddns");
    if payload.enabled && !provider_omits_domain && domain_name.is_empty() {
        return Err(RouterError::ValidationError(
            "DDNS hostname cannot be empty when Dynamic DNS is enabled.".into(),
        ));
    }
    if !domain_name.is_empty() && (domain_name.len() > 128 || !is_valid_rfc_hostname(domain_name)) {
        return Err(RouterError::ValidationError(
            "DDNS domain name must be a valid hostname (1–128 characters, letters, digits, dots, and hyphens only)."
                .into(),
        ));
    }

    let password = match payload.password.as_deref() {
        Some(raw) if !raw.is_empty() => {
            if raw.len() > 64 {
                return Err(RouterError::ValidationError(
                    "DDNS password must be 64 characters or fewer.".into(),
                ));
            }
            if !raw.bytes().all(|b| (0x20..=0x7E).contains(&b)) {
                return Err(RouterError::ValidationError(
                    "DDNS password must use printable ASCII characters only.".into(),
                ));
            }
            Some(raw.to_string())
        }
        _ => None,
    };

    Ok(DdnsUpdatePayload {
        enabled: payload.enabled,
        provider: provider.to_string(),
        username: username.to_string(),
        password,
        domain_name: domain_name.to_ascii_lowercase(),
    })
}

/// Validates a port forwarding target LAN host IPv4 address.
///
/// Strictly requires an RFC1918 private LAN IPv4 address (`10.0.0.0/8`, `172.16.0.0/12`,
/// `192.168.0.0/16`) and explicitly rejects loopback (`127.0.0.0/8`), unspecified (`0.0.0.0`),
/// multicast, broadcast, link-local, CGNAT, and public IPv4 addresses.
fn validate_lan_client_ipv4(raw: &str) -> Result<String, RouterError> {
    let trimmed = raw.trim();
    let ip: Ipv4Addr = trimmed.parse().map_err(|_| {
        RouterError::ValidationError(
            "LAN host must be a valid private RFC1918 IPv4 address (e.g. 192.168.1.50).".into(),
        )
    })?;

    if !is_strict_rfc1918_ipv4(ip) {
        return Err(RouterError::ValidationError(
            "LAN host must be a private RFC1918 IPv4 address (192.168.x.x, 10.x.x.x, or 172.16-31.x.x). Loopback, 0.0.0.0, multicast, broadcast, and public IPs are not allowed."
                .into(),
        ));
    }

    Ok(ip.to_string())
}

fn validate_port_range(start: u16, end: u16, label: &str) -> Result<(), RouterError> {
    if start == 0 || end == 0 {
        return Err(RouterError::ValidationError(format!(
            "{label} ports must be between 1 and 65535."
        )));
    }
    if start > end {
        return Err(RouterError::ValidationError(format!(
            "{label} start port must be less than or equal to end port."
        )));
    }
    Ok(())
}

fn validate_optional_remote_ipv4(
    raw: Option<&str>,
    field_label: &str,
) -> Result<Ipv4Addr, RouterError> {
    let Some(trimmed) = raw.map(str::trim).filter(|s| !s.is_empty()) else {
        return Ok(Ipv4Addr::UNSPECIFIED);
    };

    trimmed.parse::<Ipv4Addr>().map_err(|_| {
        RouterError::ValidationError(format!(
            "{field_label} must be a valid IPv4 address (or 0.0.0.0 for any host)."
        ))
    })
}

/// Validates and normalizes a [`PortForwardingPayload`] before sending it to the router.
pub fn validate_port_forwarding_payload(
    payload: &PortForwardingPayload,
) -> Result<PortForwardingPayload, RouterError> {
    let id = match payload.id.as_deref() {
        Some(raw) => Some(validate_port_forwarding_rule_id(raw)?),
        None => None,
    };

    let name = validate_rule_name(&payload.name, 64)?;
    let internal_client = validate_lan_client_ipv4(&payload.internal_client)?;

    validate_port_range(
        payload.external_port_start,
        payload.external_port_end,
        "External (WAN)",
    )?;
    validate_port_range(
        payload.internal_port_start,
        payload.internal_port_end,
        "Internal (LAN)",
    )?;

    let remote_start =
        validate_optional_remote_ipv4(payload.remote_host_start.as_deref(), "Remote host start")?;
    let remote_end =
        validate_optional_remote_ipv4(payload.remote_host_end.as_deref(), "Remote host end")?;

    if !remote_start.is_unspecified()
        && !remote_end.is_unspecified()
        && u32::from(remote_start) > u32::from(remote_end)
    {
        return Err(RouterError::ValidationError(
            "Remote host start IP must be less than or equal to remote host end IP.".into(),
        ));
    }

    Ok(PortForwardingPayload {
        id,
        name,
        enabled: payload.enabled,
        protocol: payload.protocol,
        internal_client,
        external_port_start: payload.external_port_start,
        external_port_end: payload.external_port_end,
        internal_port_start: payload.internal_port_start,
        internal_port_end: payload.internal_port_end,
        remote_host_start: Some(remote_start.to_string()),
        remote_host_end: Some(remote_end.to_string()),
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

    #[test]
    fn validates_port_forwarding_rule_ids() {
        assert_eq!(
            validate_port_forwarding_rule_id(" DEV.NAT.PtMapping1 ").unwrap(),
            "DEV.NAT.PtMapping1"
        );

        for bad in ["", "   ", "-1", " -1 ", "DEV\nNAT1", "DEV\tNAT1"] {
            assert!(
                matches!(
                    validate_port_forwarding_rule_id(bad),
                    Err(RouterError::ValidationError(_))
                ),
                "expected ValidationError for rule id {bad:?}"
            );
        }
    }

    #[test]
    fn validates_port_forwarding_payload_rfc1918_ports_and_defaults() {
        use crate::models::PortForwardingProtocol;

        let base = PortForwardingPayload {
            id: None,
            name: "  Home Server  ".into(),
            enabled: true,
            protocol: PortForwardingProtocol::Tcp,
            internal_client: " 192.168.1.50 ".into(),
            external_port_start: 8080,
            external_port_end: 8081,
            internal_port_start: 80,
            internal_port_end: 81,
            remote_host_start: None,
            remote_host_end: Some("   ".into()),
        };

        let validated = validate_port_forwarding_payload(&base).unwrap();
        assert_eq!(validated.id, None);
        assert_eq!(validated.name, "Home Server");
        assert_eq!(validated.internal_client, "192.168.1.50");
        assert_eq!(validated.remote_host_start.as_deref(), Some("0.0.0.0"));
        assert_eq!(validated.remote_host_end.as_deref(), Some("0.0.0.0"));

        // Accepts all three RFC1918 private blocks and full port boundaries (1..=65535)
        for valid_ip in ["10.0.0.12", "172.16.0.5", "172.31.255.254", "192.168.0.2"] {
            let mut p = base.clone();
            p.id = Some(" DEV.NAT.PtMapping2 ".into());
            p.internal_client = valid_ip.into();
            p.external_port_start = 1;
            p.external_port_end = 65535;
            p.internal_port_start = 1;
            p.internal_port_end = 65535;
            p.remote_host_start = Some("203.0.113.10".into());
            p.remote_host_end = Some("203.0.113.20".into());
            let ok = validate_port_forwarding_payload(&p).unwrap();
            assert_eq!(ok.id.as_deref(), Some("DEV.NAT.PtMapping2"));
            assert_eq!(ok.internal_client, valid_ip);
        }

        // Accepts 64-byte UTF-8 rule name; rejects 65 bytes, empty, and control chars
        let mut max_name = base.clone();
        max_name.name = "a".repeat(64);
        assert!(validate_port_forwarding_payload(&max_name).is_ok());

        for bad_name in [
            String::new(),
            "   ".into(),
            "a".repeat(65),
            "Bad\nName".into(),
        ] {
            let mut p = base.clone();
            p.name = bad_name;
            assert!(matches!(
                validate_port_forwarding_payload(&p),
                Err(RouterError::ValidationError(_))
            ));
        }

        // Rejects loopback, 0.0.0.0, multicast, broadcast, link-local, CGNAT, public, and non-IPv4
        let invalid_clients = [
            "",
            "127.0.0.1",
            "127.0.0.2",
            "0.0.0.0",
            "224.0.0.1",
            "239.255.255.250",
            "255.255.255.255",
            "169.254.1.1",
            "100.64.0.1",
            "172.15.255.255",
            "172.32.0.1",
            "192.169.1.1",
            "8.8.8.8",
            "1.1.1.1",
            "localhost",
            "::1",
        ];
        for bad_ip in invalid_clients {
            let mut p = base.clone();
            p.internal_client = bad_ip.into();
            assert!(
                matches!(
                    validate_port_forwarding_payload(&p),
                    Err(RouterError::ValidationError(_))
                ),
                "expected ValidationError for internal_client {bad_ip:?}"
            );
        }

        // Rejects port 0 and start > end on both external and internal ranges
        for (es, ee, is, ie) in [
            (0, 80, 80, 80),
            (80, 0, 80, 80),
            (8081, 8080, 80, 80),
            (80, 80, 0, 80),
            (80, 80, 80, 0),
            (80, 80, 9001, 9000),
        ] {
            let mut p = base.clone();
            p.external_port_start = es;
            p.external_port_end = ee;
            p.internal_port_start = is;
            p.internal_port_end = ie;
            assert!(matches!(
                validate_port_forwarding_payload(&p),
                Err(RouterError::ValidationError(_))
            ));
        }

        // Rejects invalid remote host IPs and reversed non-zero remote host ranges
        let mut bad_remote = base.clone();
        bad_remote.remote_host_start = Some("not-an-ip".into());
        assert!(matches!(
            validate_port_forwarding_payload(&bad_remote),
            Err(RouterError::ValidationError(_))
        ));

        let mut reversed_remote = base.clone();
        reversed_remote.remote_host_start = Some("203.0.113.20".into());
        reversed_remote.remote_host_end = Some("203.0.113.10".into());
        assert!(matches!(
            validate_port_forwarding_payload(&reversed_remote),
            Err(RouterError::ValidationError(_))
        ));

        // Rejects sentinel id "-1"
        let mut sentinel = base;
        sentinel.id = Some("-1".into());
        assert!(matches!(
            validate_port_forwarding_payload(&sentinel),
            Err(RouterError::ValidationError(_))
        ));
    }

    #[test]
    fn validates_dhcp_static_lease_payload_and_ids() {
        assert_eq!(
            validate_dhcp_static_lease_id(" DEV.V4DHCP.Server.Pool1.Bind1 ").unwrap(),
            "DEV.V4DHCP.Server.Pool1.Bind1"
        );
        for bad_id in ["", "   ", "-1", "BAD\nID"] {
            assert!(matches!(
                validate_dhcp_static_lease_id(bad_id),
                Err(RouterError::ValidationError(_))
            ));
        }

        let valid = DhcpStaticLeasePayload {
            id: None,
            name: "  Home NAS  ".into(),
            mac_address: "02-aa-bb-cc-dd-50".into(),
            ip_address: " 192.168.1.50 ".into(),
        };
        let norm = validate_dhcp_static_lease_payload(&valid).unwrap();
        assert_eq!(norm.name, "Home NAS");
        assert_eq!(norm.mac_address, "02:AA:BB:CC:DD:50");
        assert_eq!(norm.ip_address, "192.168.1.50");

        let mut bad_ip = valid.clone();
        bad_ip.ip_address = "127.0.0.1".into();
        assert!(matches!(
            validate_dhcp_static_lease_payload(&bad_ip),
            Err(RouterError::ValidationError(_))
        ));

        let mut bad_mac = valid.clone();
        bad_mac.mac_address = "FF:FF:FF:FF:FF:FF".into();
        assert!(matches!(
            validate_dhcp_static_lease_payload(&bad_mac),
            Err(RouterError::ValidationError(_))
        ));

        let mut long_name = valid;
        long_name.name = "x".repeat(33);
        assert!(matches!(
            validate_dhcp_static_lease_payload(&long_name),
            Err(RouterError::ValidationError(_))
        ));
    }

    #[test]
    fn validates_wifi_rf_dmz_firewall_and_upnp_payloads() {
        use crate::models::FirewallLevel;

        let rf = WifiRadioRfPayload {
            id: " DEV.WIFI.RD2 ".into(),
            auto_channel: false,
            auto_channel_skip_dfs: true,
            channel: " 149 ".into(),
            bandwidth: " 80MHz ".into(),
            tx_power_percent: 80,
        };
        let norm_rf = validate_wifi_rf_payload(&rf).unwrap();
        assert_eq!(norm_rf.id, "DEV.WIFI.RD2");
        assert!(!norm_rf.auto_channel_skip_dfs); // cleared when manual channel selected
        assert_eq!(norm_rf.channel, "149");
        assert_eq!(norm_rf.bandwidth, "80MHz");

        let mut bad_rf_power = rf.clone();
        bad_rf_power.tx_power_percent = 0;
        assert!(matches!(
            validate_wifi_rf_payload(&bad_rf_power),
            Err(RouterError::ValidationError(_))
        ));
        bad_rf_power.tx_power_percent = 101;
        assert!(matches!(
            validate_wifi_rf_payload(&bad_rf_power),
            Err(RouterError::ValidationError(_))
        ));

        let mut bad_rf_ch = rf;
        bad_rf_ch.channel = "Auto".into();
        assert!(matches!(
            validate_wifi_rf_payload(&bad_rf_ch),
            Err(RouterError::ValidationError(_))
        ));

        // DMZ: requires strict RFC1918 when enabled; allows blank when disabled
        assert_eq!(
            validate_dmz_payload(&DmzPayload {
                enabled: false,
                internal_client: "   ".into(),
            })
            .unwrap()
            .internal_client,
            ""
        );
        assert!(matches!(
            validate_dmz_payload(&DmzPayload {
                enabled: true,
                internal_client: "".into(),
            }),
            Err(RouterError::ValidationError(_))
        ));
        assert!(matches!(
            validate_dmz_payload(&DmzPayload {
                enabled: true,
                internal_client: "8.8.8.8".into(),
            }),
            Err(RouterError::ValidationError(_))
        ));
        assert_eq!(
            validate_dmz_payload(&DmzPayload {
                enabled: true,
                internal_client: " 192.168.1.90 ".into(),
            })
            .unwrap()
            .internal_client,
            "192.168.1.90"
        );

        // Firewall: Threshold 1..=65535
        assert!(
            validate_firewall_config_payload(&FirewallConfigPayload {
                enabled: true,
                level: FirewallLevel::High,
                dos_enabled: true,
                dos_threshold: 1,
            })
            .is_ok()
        );
        assert!(
            validate_firewall_config_payload(&FirewallConfigPayload {
                enabled: true,
                level: FirewallLevel::Medium,
                dos_enabled: true,
                dos_threshold: 65_535,
            })
            .is_ok()
        );
        for bad_thresh in [0, 65_536] {
            assert!(matches!(
                validate_firewall_config_payload(&FirewallConfigPayload {
                    enabled: true,
                    level: FirewallLevel::Low,
                    dos_enabled: true,
                    dos_threshold: bad_thresh,
                }),
                Err(RouterError::ValidationError(_))
            ));
        }

        // UPnP: ADPeriod 4..=1440, TTL 1..=255
        assert!(
            validate_upnp_config_payload(&UpnpConfigPayload {
                enabled: true,
                advertisement_period_minutes: 4,
                ttl: 1,
            })
            .is_ok()
        );
        assert!(
            validate_upnp_config_payload(&UpnpConfigPayload {
                enabled: false,
                advertisement_period_minutes: 1_440,
                ttl: 255,
            })
            .is_ok()
        );
        for (period, ttl) in [(3, 4), (1_441, 4), (30, 0), (30, 256)] {
            assert!(matches!(
                validate_upnp_config_payload(&UpnpConfigPayload {
                    enabled: true,
                    advertisement_period_minutes: period,
                    ttl,
                }),
                Err(RouterError::ValidationError(_))
            ));
        }
    }

    #[test]
    fn validates_url_filter_rule_payload_and_id() {
        assert_eq!(
            validate_url_filter_rule_id(" IGD.FWURL1 ").unwrap(),
            "IGD.FWURL1"
        );
        for bad_id in ["", "   ", "-1", "IGD\nURL1"] {
            assert!(matches!(
                validate_url_filter_rule_id(bad_id),
                Err(RouterError::ValidationError(_))
            ));
        }

        let valid = validate_url_filter_rule_payload(&UrlFilterRulePayload {
            id: None,
            name: "  Block Example  ".into(),
            url: "  example.org/ads  ".into(),
        })
        .expect("valid URL filter rule should pass");
        assert_eq!(valid.name, "Block Example");
        assert_eq!(valid.url, "example.org/ads");

        // Rejects long name, empty/space/control/long/non-ASCII URL
        assert!(matches!(
            validate_url_filter_rule_payload(&UrlFilterRulePayload {
                id: None,
                name: "x".repeat(33),
                url: "example.org".into(),
            }),
            Err(RouterError::ValidationError(_))
        ));
        for bad_url in [
            "",
            "   ",
            "example.org/has space",
            "example.org\nfoo",
            "exämple.org",
            &"a".repeat(129),
        ] {
            assert!(
                matches!(
                    validate_url_filter_rule_payload(&UrlFilterRulePayload {
                        id: None,
                        name: "Rule".into(),
                        url: bad_url.into(),
                    }),
                    Err(RouterError::ValidationError(_))
                ),
                "expected ValidationError for url {bad_url:?}"
            );
        }
    }

    #[test]
    fn validates_router_diagnostic_request_and_blocks_injection() {
        use crate::models::RouterDiagnosticKind;

        let ok = validate_router_diagnostic_request(&RouterDiagnosticRequest {
            kind: RouterDiagnosticKind::Ping,
            target: " Example.COM ".into(),
            interface_id: Some(" DEV.IP.IF3 ".into()),
        })
        .expect("valid diagnostic request should pass");
        assert_eq!(ok.target, "example.com");
        assert_eq!(ok.interface_id.as_deref(), Some("DEV.IP.IF3"));

        let blank_iface = validate_router_diagnostic_request(&RouterDiagnosticRequest {
            kind: RouterDiagnosticKind::Traceroute,
            target: "1.1.1.1".into(),
            interface_id: Some("   ".into()),
        })
        .expect("blank interface_id normalizes to None");
        assert_eq!(blank_iface.interface_id, None);

        for bad_target in [
            "",
            "-c",
            "--help",
            "1.1.1.1; rm -rf /",
            "1.1.1.1 && id",
            "999.999.999.999",
            "host\nname",
        ] {
            assert!(
                matches!(
                    validate_router_diagnostic_request(&RouterDiagnosticRequest {
                        kind: RouterDiagnosticKind::Ping,
                        target: bad_target.into(),
                        interface_id: None,
                    }),
                    Err(RouterError::ValidationError(_))
                ),
                "expected ValidationError for target {bad_target:?}"
            );
        }
    }

    #[test]
    fn validates_ddns_update_payload_without_echoing_password() {
        let ok = validate_ddns_update_payload(&DdnsUpdatePayload {
            enabled: true,
            provider: " No-IP ".into(),
            username: " homeuser ".into(),
            password: Some("ValidDdnsPass123!".into()),
            domain_name: " MyHome.Example.NET ".into(),
        })
        .expect("valid enabled DDNS payload should pass");
        assert_eq!(ok.provider, "No-IP");
        assert_eq!(ok.username, "homeuser");
        assert_eq!(ok.domain_name, "myhome.example.net");
        assert_eq!(ok.password.as_deref(), Some("ValidDdnsPass123!"));

        // Disabled DDNS allows blank fields
        let disabled = validate_ddns_update_payload(&DdnsUpdatePayload {
            enabled: false,
            provider: "DynDNS".into(),
            username: String::new(),
            password: Some(String::new()),
            domain_name: String::new(),
        })
        .expect("disabled DDNS with blank fields should pass");
        assert_eq!(disabled.password, None);

        // Enabled DDNS requires provider, username, and valid hostname (except DtDNS)
        assert!(matches!(
            validate_ddns_update_payload(&DdnsUpdatePayload {
                enabled: true,
                provider: "No-IP".into(),
                username: String::new(),
                password: None,
                domain_name: "home.example.net".into(),
            }),
            Err(RouterError::ValidationError(_))
        ));
        assert!(matches!(
            validate_ddns_update_payload(&DdnsUpdatePayload {
                enabled: true,
                provider: "No-IP".into(),
                username: "user".into(),
                password: None,
                domain_name: "not a host!".into(),
            }),
            Err(RouterError::ValidationError(_))
        ));

        // Password validation errors never echo password
        let bad_pw = "SecretNonAsciiPass\n\u{00E9}";
        let err = validate_ddns_update_payload(&DdnsUpdatePayload {
            enabled: true,
            provider: "DynDNS".into(),
            username: "user".into(),
            password: Some(bad_pw.into()),
            domain_name: "home.example.net".into(),
        })
        .unwrap_err();
        assert!(matches!(err, RouterError::ValidationError(_)));
        assert!(!err.to_string().contains(bad_pw));
    }

    #[test]
    fn validates_and_normalizes_login_path() {
        // None, empty, whitespace-only, and root "/" normalize to Ok(None).
        assert_eq!(validate_login_path(None).unwrap(), None);
        assert_eq!(validate_login_path(Some("")).unwrap(), None);
        assert_eq!(validate_login_path(Some("   ")).unwrap(), None);
        assert_eq!(validate_login_path(Some("/")).unwrap(), None);
        assert_eq!(validate_login_path(Some("  /  ")).unwrap(), None);

        // Valid portal paths and trailing-slash normalization.
        assert_eq!(
            validate_login_path(Some("/PLDTadminLogin")).unwrap(),
            Some("/PLDTadminLogin".into())
        );
        assert_eq!(
            validate_login_path(Some("  /PLDTadminLogin/  ")).unwrap(),
            Some("/PLDTadminLogin".into())
        );
        assert_eq!(
            validate_login_path(Some("/fh")).unwrap(),
            Some("/fh".into())
        );
        assert_eq!(
            validate_login_path(Some("/fh/")).unwrap(),
            Some("/fh".into())
        );
        assert_eq!(
            validate_login_path(Some("/isp/admin-1_v2")).unwrap(),
            Some("/isp/admin-1_v2".into())
        );
        assert_eq!(
            validate_login_path(Some("/isp/admin-1/")).unwrap(),
            Some("/isp/admin-1".into())
        );

        // Exact 64-char boundary is accepted.
        let max_len = format!("/{}", "a".repeat(63));
        assert_eq!(max_len.len(), 64);
        assert_eq!(validate_login_path(Some(&max_len)).unwrap(), Some(max_len));

        // Invalid paths must be rejected with ValidationError.
        let over_max = format!("/{}", "a".repeat(64));
        let invalid_cases = [
            "PLDTadminLogin",
            "isp/admin",
            "//",
            "//admin",
            "/isp//admin",
            "/PLDTadminLogin//",
            "/../etc",
            "/isp/../admin",
            "/..",
            "/PLDTadminLogin?next=1",
            "/PLDTadminLogin#frag",
            "/PLDT admin",
            "/PLDT\tadmin",
            "/PLDTadminLogin\n",
            "/PLDTadminLogin\r",
            "/PLDT\x00admin",
            "/index.html",
            "/admin@isp",
            "/admin%20login",
            "/ädmïn",
            over_max.as_str(),
        ];
        for bad in invalid_cases {
            let res = validate_login_path(Some(bad));
            assert!(
                matches!(res, Err(RouterError::ValidationError(_))),
                "expected ValidationError for login_path {bad:?}, got {res:?}"
            );
        }
    }
}
