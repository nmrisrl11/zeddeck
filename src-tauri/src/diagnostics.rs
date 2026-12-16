use std::net::{IpAddr, Ipv4Addr, Ipv6Addr, SocketAddr};
use std::process::Stdio;
use std::sync::{Mutex as StdMutex, OnceLock};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use tokio::net::{TcpStream, lookup_host};
use tokio::process::Command;
use tokio::sync::{Semaphore, SemaphorePermit};
use url::Host;

use crate::error::RouterError;
use crate::security;

/// Default number of ICMP echo requests sent by `Ping`.
pub const DEFAULT_PING_COUNT: u8 = 4;

/// Maximum allowed ICMP echo count for `Ping`.
pub const MAX_PING_COUNT: u8 = 4;

/// Default maximum hop limit for `Traceroute`.
pub const DEFAULT_TRACEROUTE_HOPS: u8 = 15;

/// Maximum allowed hop limit for `Traceroute`.
pub const MAX_TRACEROUTE_HOPS: u8 = 15;

/// Default number of TCP connect probes for `GatewayLatency`.
pub const DEFAULT_GATEWAY_PROBES: u8 = 3;

/// Maximum allowed TCP connect probes for `GatewayLatency`.
pub const MAX_GATEWAY_PROBES: u8 = 4;

/// Maximum wall-clock duration allowed for any single diagnostic run.
pub const DIAGNOSTIC_TIMEOUT: Duration = Duration::from_secs(15);

/// Per-probe TCP connect timeout for `GatewayLatency`.
pub const GATEWAY_PROBE_TIMEOUT: Duration = Duration::from_secs(3);

/// Maximum UTF-8 byte length preserved in `DiagnosticResult.output` (16 KB).
pub const MAX_OUTPUT_BYTES: usize = 16 * 1024;

/// Minimum cooldown interval between consecutive diagnostic runs.
pub const DIAGNOSTIC_COOLDOWN: Duration = Duration::from_secs(1);

const MAX_DNS_RESULTS: usize = 64;
const TRUNCATION_NOTICE: &str = "\n... (output truncated)";

/// Read-only local host network diagnostic operation.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum DiagnosticKind {
    Ping,
    DnsLookup,
    Traceroute,
    GatewayLatency,
}

/// Request parameters for executing a local host network diagnostic.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiagnosticRequest {
    pub kind: DiagnosticKind,
    pub target: String,
    #[serde(default)]
    pub count: Option<u8>,
}

/// Normalized output of a local host network diagnostic run.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiagnosticResult {
    pub kind: DiagnosticKind,
    pub target: String,
    pub success: bool,
    pub summary: String,
    pub output: String,
    pub latency_ms: Option<f64>,
    pub ran_at: u64,
}

/// Lightweight concurrency and cooldown guard ensuring at most one diagnostic runs at
/// a time and rapid clicks cannot spawn process storms.
pub struct DiagnosticThrottle {
    semaphore: Semaphore,
    last_finished_at: StdMutex<Option<Instant>>,
    cooldown: Duration,
}

impl DiagnosticThrottle {
    /// Creates a new throttle guard allowing 1 concurrent run with `cooldown` between runs.
    pub fn new(cooldown: Duration) -> Self {
        Self {
            semaphore: Semaphore::new(1),
            last_finished_at: StdMutex::new(None),
            cooldown,
        }
    }

    fn try_acquire(&self) -> Result<DiagnosticPermit<'_>, RouterError> {
        let permit = self.semaphore.try_acquire().map_err(|_| {
            RouterError::ValidationError(
                "A network diagnostic is already running. Wait for it to finish before starting another."
                    .into(),
            )
        })?;

        let last_finished = *self
            .last_finished_at
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        if let Some(prev) = last_finished
            && prev.elapsed() < self.cooldown
        {
            drop(permit);
            return Err(RouterError::ValidationError(
                "Please wait a moment before running another diagnostic.".into(),
            ));
        }

        Ok(DiagnosticPermit {
            _permit: permit,
            last_finished_at: &self.last_finished_at,
        })
    }
}

struct DiagnosticPermit<'a> {
    _permit: SemaphorePermit<'a>,
    last_finished_at: &'a StdMutex<Option<Instant>>,
}

impl Drop for DiagnosticPermit<'_> {
    fn drop(&mut self) {
        let mut guard = self
            .last_finished_at
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        *guard = Some(Instant::now());
    }
}

fn global_throttle() -> &'static DiagnosticThrottle {
    static THROTTLE: OnceLock<DiagnosticThrottle> = OnceLock::new();
    THROTTLE.get_or_init(|| DiagnosticThrottle::new(DIAGNOSTIC_COOLDOWN))
}

fn current_epoch_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn round_ms(value: f64) -> f64 {
    (value * 100.0).round() / 100.0
}

fn is_valid_rfc_hostname(candidate: &str) -> bool {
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

/// Validates and normalizes a diagnostic target strictly according to `kind`.
///
/// Security invariants:
/// - For `GatewayLatency`, enforces RFC1918 LAN IPv4 URL validation via `security::validate_gateway_url`.
/// - For `Ping`, `DnsLookup`, and `Traceroute`, accepts only valid IPv4/IPv6 literals or
///   RFC-compliant ASCII hostnames (`1..=253` chars, `[a-zA-Z0-9.-]`), never starting with
///   `-` and containing zero whitespace, control chars, or shell metacharacters.
pub fn validate_diagnostic_target(
    kind: DiagnosticKind,
    target: &str,
) -> Result<String, RouterError> {
    if kind == DiagnosticKind::GatewayLatency {
        let validated = security::validate_gateway_url(target)?;
        return Ok(security::normalize_gateway_str(&validated));
    }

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

/// Validates and defaults the optional `count` parameter (ping packets, traceroute hops,
/// or gateway latency probes) within strict safety caps.
pub fn validate_diagnostic_count(
    kind: DiagnosticKind,
    count: Option<u8>,
) -> Result<u8, RouterError> {
    match kind {
        DiagnosticKind::Ping => {
            let value = count.unwrap_or(DEFAULT_PING_COUNT);
            if !(1..=MAX_PING_COUNT).contains(&value) {
                return Err(RouterError::ValidationError(format!(
                    "Ping count must be between 1 and {MAX_PING_COUNT}."
                )));
            }
            Ok(value)
        }
        DiagnosticKind::Traceroute => {
            let value = count.unwrap_or(DEFAULT_TRACEROUTE_HOPS);
            if !(1..=MAX_TRACEROUTE_HOPS).contains(&value) {
                return Err(RouterError::ValidationError(format!(
                    "Traceroute max hops must be between 1 and {MAX_TRACEROUTE_HOPS}."
                )));
            }
            Ok(value)
        }
        DiagnosticKind::GatewayLatency => {
            let value = count.unwrap_or(DEFAULT_GATEWAY_PROBES);
            if !(1..=MAX_GATEWAY_PROBES).contains(&value) {
                return Err(RouterError::ValidationError(format!(
                    "Gateway latency probe count must be between 1 and {MAX_GATEWAY_PROBES}."
                )));
            }
            Ok(value)
        }
        DiagnosticKind::DnsLookup => Ok(1),
    }
}

/// Truncates diagnostic text output safely on a UTF-8 character boundary so IPC payloads
/// never exceed `max_bytes`.
pub fn truncate_output(raw: &str, max_bytes: usize) -> String {
    let trimmed = raw.trim_end();
    if trimmed.len() <= max_bytes {
        return trimmed.to_string();
    }
    if max_bytes <= TRUNCATION_NOTICE.len() {
        let mut end = max_bytes;
        while end > 0 && !trimmed.is_char_boundary(end) {
            end -= 1;
        }
        return trimmed[..end].to_string();
    }

    let mut cut = max_bytes - TRUNCATION_NOTICE.len();
    while cut > 0 && !trimmed.is_char_boundary(cut) {
        cut -= 1;
    }
    let mut out = String::with_capacity(cut + TRUNCATION_NOTICE.len());
    out.push_str(&trimmed[..cut]);
    out.push_str(TRUNCATION_NOTICE);
    out
}

/// Best-effort extracts the average round-trip latency (in milliseconds) from Windows or
/// Unix `ping` output.
pub fn parse_ping_average_latency_ms(output: &str) -> Option<f64> {
    // Unix summary: `rtt min/avg/max/mdev = 10.123/12.456/15.789/1.234 ms`
    // macOS summary: `round-trip min/avg/max/stddev = ... ms`
    for line in output.lines() {
        let lower = line.to_ascii_lowercase();
        if let Some(pos) = lower.find("average =") {
            let rest = &line[pos + "average =".len()..];
            if let Some(ms) = parse_leading_ms_token(rest) {
                return Some(round_ms(ms));
            }
        }
        if lower.contains("min/avg/max")
            && let Some((_, rhs)) = line.split_once('=')
        {
            let stats_token = rhs.split_whitespace().next().unwrap_or("");
            let mut parts = stats_token.split('/');
            let _min = parts.next();
            if let Some(avg_str) = parts.next()
                && let Ok(avg) = avg_str.parse::<f64>()
                && avg.is_finite()
                && avg >= 0.0
            {
                return Some(round_ms(avg));
            }
        }
    }

    // Fallback: average individual `time=14ms`, `time=14.2 ms`, or `time<1ms` replies.
    let mut sum = 0.0f64;
    let mut count = 0u32;
    for line in output.lines() {
        let lower = line.to_ascii_lowercase();
        if let Some(pos) = lower.find("time=") {
            let rest = &line[pos + "time=".len()..];
            if let Some(ms) = parse_leading_ms_token(rest) {
                sum += ms;
                count += 1;
            }
        } else if lower.contains("time<1ms") || lower.contains("time<1 ms") {
            sum += 0.5;
            count += 1;
        }
    }

    if count > 0 {
        Some(round_ms(sum / f64::from(count)))
    } else {
        None
    }
}

fn parse_leading_ms_token(input: &str) -> Option<f64> {
    let trimmed = input.trim_start();
    if let Some(rest) = trimmed.strip_prefix('<') {
        let num_str: String = rest
            .chars()
            .take_while(|c| c.is_ascii_digit() || *c == '.')
            .collect();
        if let Ok(val) = num_str.parse::<f64>()
            && val.is_finite()
            && val > 0.0
        {
            return Some(val / 2.0);
        }
        return None;
    }

    let num_str: String = trimmed
        .chars()
        .take_while(|c| c.is_ascii_digit() || *c == '.')
        .collect();
    if num_str.is_empty() {
        return None;
    }
    let val: f64 = num_str.parse().ok()?;
    if val.is_finite() && val >= 0.0 {
        Some(val)
    } else {
        None
    }
}

fn build_ping_command_spec(target: &str, count: u8) -> (&'static str, Vec<String>) {
    let count_str = count.to_string();
    #[cfg(windows)]
    {
        (
            "ping",
            vec![
                "-n".into(),
                count_str,
                "-w".into(),
                "2000".into(),
                target.into(),
            ],
        )
    }
    #[cfg(target_os = "macos")]
    {
        (
            "ping",
            vec![
                "-c".into(),
                count_str,
                "-W".into(),
                "2000".into(),
                target.into(),
            ],
        )
    }
    #[cfg(all(not(windows), not(target_os = "macos")))]
    {
        (
            "ping",
            vec![
                "-c".into(),
                count_str,
                "-W".into(),
                "2".into(),
                target.into(),
            ],
        )
    }
}

fn build_traceroute_command_spec(target: &str, max_hops: u8) -> (&'static str, Vec<String>) {
    let hops_str = max_hops.to_string();
    #[cfg(windows)]
    {
        (
            "tracert",
            vec![
                "-d".into(),
                "-h".into(),
                hops_str,
                "-w".into(),
                "1000".into(),
                target.into(),
            ],
        )
    }
    #[cfg(not(windows))]
    {
        (
            "traceroute",
            vec![
                "-n".into(),
                "-m".into(),
                hops_str,
                "-w".into(),
                "1".into(),
                target.into(),
            ],
        )
    }
}

async fn run_process_diagnostic(
    kind: DiagnosticKind,
    target: String,
    program: &'static str,
    args: Vec<String>,
) -> Result<DiagnosticResult, RouterError> {
    let mut cmd = Command::new(program);
    cmd.args(&args)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true);

    #[cfg(windows)]
    {
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }

    let child = cmd.spawn().map_err(|_| {
        RouterError::HttpError(format!(
            "Could not launch the local '{program}' utility on this system."
        ))
    })?;

    let started = Instant::now();
    let output_res = tokio::time::timeout(DIAGNOSTIC_TIMEOUT, child.wait_with_output()).await;
    let elapsed_ms = round_ms(started.elapsed().as_secs_f64() * 1000.0);

    match output_res {
        Err(_) => Ok(DiagnosticResult {
            kind,
            target,
            success: false,
            summary: format!(
                "Diagnostic timed out after {} seconds.",
                DIAGNOSTIC_TIMEOUT.as_secs()
            ),
            output: format!(
                "Command '{program}' exceeded the {}s execution limit and was terminated.",
                DIAGNOSTIC_TIMEOUT.as_secs()
            ),
            latency_ms: None,
            ran_at: current_epoch_ms(),
        }),
        Ok(Err(_)) => Err(RouterError::HttpError(format!(
            "Failed to read output from local '{program}' utility."
        ))),
        Ok(Ok(proc_out)) => {
            let stdout = String::from_utf8_lossy(&proc_out.stdout);
            let stderr = String::from_utf8_lossy(&proc_out.stderr);
            let combined = match (stdout.trim().is_empty(), stderr.trim().is_empty()) {
                (false, true) => stdout.into_owned(),
                (true, false) => stderr.into_owned(),
                (false, false) => format!("{}\n{}", stdout.trim_end(), stderr.trim_end()),
                (true, true) => String::new(),
            };

            let truncated = truncate_output(&combined, MAX_OUTPUT_BYTES);
            let success = proc_out.status.success();
            let latency_ms = match kind {
                DiagnosticKind::Ping => parse_ping_average_latency_ms(&truncated),
                DiagnosticKind::Traceroute => Some(elapsed_ms),
                _ => None,
            };

            let summary = match (kind, success, latency_ms) {
                (DiagnosticKind::Ping, true, Some(avg)) => {
                    format!("Ping succeeded with {avg:.2} ms average RTT.")
                }
                (DiagnosticKind::Ping, true, None) => "Ping completed successfully.".into(),
                (DiagnosticKind::Ping, false, _) => "Ping failed or target did not respond.".into(),
                (DiagnosticKind::Traceroute, true, _) => {
                    format!("Traceroute completed in {elapsed_ms:.0} ms.")
                }
                (DiagnosticKind::Traceroute, false, _) => {
                    "Traceroute did not complete cleanly.".into()
                }
                _ => "Diagnostic finished.".into(),
            };

            Ok(DiagnosticResult {
                kind,
                target,
                success,
                summary,
                output: truncated,
                latency_ms,
                ran_at: current_epoch_ms(),
            })
        }
    }
}

async fn run_dns_lookup(target: String) -> Result<DiagnosticResult, RouterError> {
    let started = Instant::now();
    let lookup_res =
        tokio::time::timeout(DIAGNOSTIC_TIMEOUT, lookup_host((target.clone(), 0u16))).await;
    let elapsed_ms = round_ms(started.elapsed().as_secs_f64() * 1000.0);

    match lookup_res {
        Err(_) => Ok(DiagnosticResult {
            kind: DiagnosticKind::DnsLookup,
            target,
            success: false,
            summary: format!(
                "DNS lookup timed out after {} seconds.",
                DIAGNOSTIC_TIMEOUT.as_secs()
            ),
            output: "The local OS resolver did not respond within the timeout window.".into(),
            latency_ms: None,
            ran_at: current_epoch_ms(),
        }),
        Ok(Err(_)) => Ok(DiagnosticResult {
            kind: DiagnosticKind::DnsLookup,
            target: target.clone(),
            success: false,
            summary: format!("Could not resolve '{target}'."),
            output: format!("No DNS records were returned for '{target}'."),
            latency_ms: Some(elapsed_ms),
            ran_at: current_epoch_ms(),
        }),
        Ok(Ok(addrs)) => {
            let mut unique_ips: Vec<IpAddr> = Vec::new();
            for addr in addrs {
                let ip = addr.ip();
                if !unique_ips.contains(&ip) {
                    unique_ips.push(ip);
                    if unique_ips.len() >= MAX_DNS_RESULTS {
                        break;
                    }
                }
            }

            if unique_ips.is_empty() {
                return Ok(DiagnosticResult {
                    kind: DiagnosticKind::DnsLookup,
                    target: target.clone(),
                    success: false,
                    summary: format!("No IP addresses resolved for '{target}'."),
                    output: String::new(),
                    latency_ms: Some(elapsed_ms),
                    ran_at: current_epoch_ms(),
                });
            }

            let output = truncate_output(
                &unique_ips
                    .iter()
                    .map(ToString::to_string)
                    .collect::<Vec<_>>()
                    .join("\n"),
                MAX_OUTPUT_BYTES,
            );
            let count = unique_ips.len();
            let noun = if count == 1 { "address" } else { "addresses" };

            Ok(DiagnosticResult {
                kind: DiagnosticKind::DnsLookup,
                target,
                success: true,
                summary: format!("Resolved {count} IP {noun} in {elapsed_ms:.2} ms."),
                output,
                latency_ms: Some(elapsed_ms),
                ran_at: current_epoch_ms(),
            })
        }
    }
}

async fn run_gateway_latency(
    gateway_url: String,
    probes: u8,
) -> Result<DiagnosticResult, RouterError> {
    // Re-validate unconditionally so only RFC1918 LAN IPv4 (or 127.0.0.1) gateways are probed.
    let parsed_url = security::validate_gateway_url(&gateway_url)?;
    let normalized = security::normalize_gateway_str(&parsed_url);
    let ip = match parsed_url.host() {
        Some(Host::Ipv4(ip)) => ip,
        _ => {
            return Err(RouterError::InvalidGateway(
                "Gateway host must be a direct private IPv4 address.".into(),
            ));
        }
    };
    let port = parsed_url.port_or_known_default().unwrap_or(443);
    let socket_addr = SocketAddr::from((ip, port));

    let mut samples: Vec<f64> = Vec::with_capacity(usize::from(probes));
    let mut lines: Vec<String> = Vec::with_capacity(usize::from(probes) + 2);
    lines.push(format!("Probing {normalized} (TCP {socket_addr})..."));

    for idx in 1..=probes {
        let started = Instant::now();
        match tokio::time::timeout(GATEWAY_PROBE_TIMEOUT, TcpStream::connect(socket_addr)).await {
            Ok(Ok(stream)) => {
                let rtt = round_ms(started.elapsed().as_secs_f64() * 1000.0);
                drop(stream);
                samples.push(rtt);
                lines.push(format!("Probe {idx}/{probes}: connected in {rtt:.2} ms"));
            }
            Ok(Err(_)) => {
                lines.push(format!(
                    "Probe {idx}/{probes}: connection refused or unreachable"
                ));
            }
            Err(_) => {
                lines.push(format!(
                    "Probe {idx}/{probes}: timed out after {}s",
                    GATEWAY_PROBE_TIMEOUT.as_secs()
                ));
            }
        }
    }

    if samples.is_empty() {
        return Ok(DiagnosticResult {
            kind: DiagnosticKind::GatewayLatency,
            target: normalized,
            success: false,
            summary: "Gateway did not respond to TCP latency probes.".into(),
            output: truncate_output(&lines.join("\n"), MAX_OUTPUT_BYTES),
            latency_ms: None,
            ran_at: current_epoch_ms(),
        });
    }

    let min_ms = samples.iter().copied().fold(f64::INFINITY, f64::min);
    let max_ms = samples.iter().copied().fold(0.0f64, f64::max);
    let avg_ms = round_ms(samples.iter().sum::<f64>() / samples.len() as f64);
    lines.push(format!(
        "Summary: {}/{} succeeded — min {min_ms:.2} ms, avg {avg_ms:.2} ms, max {max_ms:.2} ms",
        samples.len(),
        probes
    ));

    Ok(DiagnosticResult {
        kind: DiagnosticKind::GatewayLatency,
        target: normalized,
        success: true,
        summary: format!(
            "Gateway responded ({}/{} probes) with {avg_ms:.2} ms average RTT.",
            samples.len(),
            probes
        ),
        output: truncate_output(&lines.join("\n"), MAX_OUTPUT_BYTES),
        latency_ms: Some(avg_ms),
        ran_at: current_epoch_ms(),
    })
}

/// Executes a read-only local host network diagnostic with strict input validation,
/// zero shell invocation, bounded timeouts/output, and a provided throttle guard.
pub async fn run_local_diagnostic_with_throttle(
    request: DiagnosticRequest,
    throttle: &DiagnosticThrottle,
) -> Result<DiagnosticResult, RouterError> {
    let target = validate_diagnostic_target(request.kind, &request.target)?;
    let count = validate_diagnostic_count(request.kind, request.count)?;

    let _permit = throttle.try_acquire()?;

    match request.kind {
        DiagnosticKind::Ping => {
            let (program, args) = build_ping_command_spec(&target, count);
            run_process_diagnostic(DiagnosticKind::Ping, target, program, args).await
        }
        DiagnosticKind::Traceroute => {
            let (program, args) = build_traceroute_command_spec(&target, count);
            run_process_diagnostic(DiagnosticKind::Traceroute, target, program, args).await
        }
        DiagnosticKind::DnsLookup => run_dns_lookup(target).await,
        DiagnosticKind::GatewayLatency => run_gateway_latency(target, count).await,
    }
}

/// Executes a read-only local host network diagnostic protected by the global
/// concurrency + cooldown throttle guard.
pub async fn run_local_diagnostic(
    request: DiagnosticRequest,
) -> Result<DiagnosticResult, RouterError> {
    run_local_diagnostic_with_throttle(request, global_throttle()).await
}

#[cfg(test)]
mod tests {
    use tokio::net::TcpListener;

    use super::*;

    #[test]
    fn accepts_valid_diagnostic_targets() {
        assert_eq!(
            validate_diagnostic_target(DiagnosticKind::Ping, " 192.168.1.1 ").unwrap(),
            "192.168.1.1"
        );
        assert_eq!(
            validate_diagnostic_target(DiagnosticKind::Ping, "1.1.1.1").unwrap(),
            "1.1.1.1"
        );
        assert_eq!(
            validate_diagnostic_target(DiagnosticKind::DnsLookup, "Example.COM").unwrap(),
            "example.com"
        );
        assert_eq!(
            validate_diagnostic_target(DiagnosticKind::Traceroute, "sub-1.router.local").unwrap(),
            "sub-1.router.local"
        );
        assert_eq!(
            validate_diagnostic_target(DiagnosticKind::Ping, "2606:4700:4700::1111").unwrap(),
            "2606:4700:4700::1111"
        );
        assert_eq!(
            validate_diagnostic_target(DiagnosticKind::GatewayLatency, "https://192.168.1.1/")
                .unwrap(),
            "https://192.168.1.1"
        );
    }

    #[test]
    fn rejects_flag_injection_and_shell_metacharacters() {
        let malicious_targets = [
            "",
            "   ",
            "-n",
            "-c",
            "--version",
            "-t 192.168.1.1",
            "1.1.1.1; calc",
            "1.1.1.1 && whoami",
            "1.1.1.1 | cat /etc/passwd",
            "$(whoami).example.com",
            "`whoami`.example.com",
            "example.com\ncalc",
            "example.com\t1.1.1.1",
            "example.com/path",
            "https://example.com",
            ".leadingdot.com",
            "trailingdot.com.",
            "bad..label.com",
            "-badlabel.com",
            "bad.-label.com",
            "bad.label-.com",
            "999.999.999.999",
            "1.2.3.4.5",
            "fe80::1%eth0",
        ];

        for bad in malicious_targets {
            for kind in [
                DiagnosticKind::Ping,
                DiagnosticKind::DnsLookup,
                DiagnosticKind::Traceroute,
            ] {
                assert!(
                    matches!(
                        validate_diagnostic_target(kind, bad),
                        Err(RouterError::ValidationError(_))
                    ),
                    "expected ValidationError for kind={kind:?} target={bad:?}"
                );
            }
        }

        // Exceeds 253 chars or 63-char label
        let too_long_host = format!("{}.com", "a".repeat(250));
        assert!(matches!(
            validate_diagnostic_target(DiagnosticKind::DnsLookup, &too_long_host),
            Err(RouterError::ValidationError(_))
        ));
        let too_long_label = format!("{}.example.com", "a".repeat(64));
        assert!(matches!(
            validate_diagnostic_target(DiagnosticKind::DnsLookup, &too_long_label),
            Err(RouterError::ValidationError(_))
        ));
    }

    #[test]
    fn gateway_latency_enforces_rfc1918_lan_urls() {
        assert!(matches!(
            validate_diagnostic_target(DiagnosticKind::GatewayLatency, "https://8.8.8.8"),
            Err(RouterError::InvalidGateway(_))
        ));
        assert!(matches!(
            validate_diagnostic_target(DiagnosticKind::GatewayLatency, "https://example.com"),
            Err(RouterError::InvalidGateway(_))
        ));
        assert!(matches!(
            validate_diagnostic_target(DiagnosticKind::GatewayLatency, "192.168.1.1"),
            Err(RouterError::InvalidGateway(_))
        ));
    }

    #[test]
    fn validates_diagnostic_count_caps() {
        assert_eq!(
            validate_diagnostic_count(DiagnosticKind::Ping, None).unwrap(),
            DEFAULT_PING_COUNT
        );
        assert_eq!(
            validate_diagnostic_count(DiagnosticKind::Ping, Some(1)).unwrap(),
            1
        );
        assert_eq!(
            validate_diagnostic_count(DiagnosticKind::Ping, Some(4)).unwrap(),
            4
        );
        assert!(matches!(
            validate_diagnostic_count(DiagnosticKind::Ping, Some(0)),
            Err(RouterError::ValidationError(_))
        ));
        assert!(matches!(
            validate_diagnostic_count(DiagnosticKind::Ping, Some(5)),
            Err(RouterError::ValidationError(_))
        ));

        assert_eq!(
            validate_diagnostic_count(DiagnosticKind::Traceroute, None).unwrap(),
            DEFAULT_TRACEROUTE_HOPS
        );
        assert_eq!(
            validate_diagnostic_count(DiagnosticKind::Traceroute, Some(15)).unwrap(),
            15
        );
        assert!(matches!(
            validate_diagnostic_count(DiagnosticKind::Traceroute, Some(0)),
            Err(RouterError::ValidationError(_))
        ));
        assert!(matches!(
            validate_diagnostic_count(DiagnosticKind::Traceroute, Some(16)),
            Err(RouterError::ValidationError(_))
        ));

        assert_eq!(
            validate_diagnostic_count(DiagnosticKind::GatewayLatency, None).unwrap(),
            DEFAULT_GATEWAY_PROBES
        );
        assert!(matches!(
            validate_diagnostic_count(DiagnosticKind::GatewayLatency, Some(0)),
            Err(RouterError::ValidationError(_))
        ));
        assert!(matches!(
            validate_diagnostic_count(DiagnosticKind::GatewayLatency, Some(5)),
            Err(RouterError::ValidationError(_))
        ));
    }

    #[test]
    fn command_specs_never_invoke_a_shell() {
        let (ping_bin, ping_args) = build_ping_command_spec("1.1.1.1", 2);
        assert_eq!(ping_bin, "ping");
        assert!(!ping_args.iter().any(|a| a == "/c" || a == "-C"));
        assert_eq!(ping_args.last().map(String::as_str), Some("1.1.1.1"));

        let (trace_bin, trace_args) = build_traceroute_command_spec("1.1.1.1", 8);
        assert!(matches!(trace_bin, "tracert" | "traceroute"));
        assert_eq!(trace_args.last().map(String::as_str), Some("1.1.1.1"));
    }

    #[test]
    fn truncates_output_safely_on_utf8_boundaries() {
        let short = "hello world";
        assert_eq!(truncate_output(short, 64), "hello world");

        let repeated = "🔥".repeat(50);
        let truncated = truncate_output(&repeated, 64);
        assert!(truncated.len() <= 64);
        assert!(truncated.ends_with(TRUNCATION_NOTICE));
    }

    #[test]
    fn parses_windows_and_unix_ping_latency() {
        let windows_out = "\
Pinging 1.1.1.1 with 32 bytes of data:
Reply from 1.1.1.1: bytes=32 time=12ms TTL=56
Reply from 1.1.1.1: bytes=32 time=16ms TTL=56
Approximate round trip times in milli-seconds:
    Minimum = 12ms, Maximum = 16ms, Average = 14ms";
        assert_eq!(parse_ping_average_latency_ms(windows_out), Some(14.0));

        let windows_subms = "Minimum = 0ms, Maximum = 0ms, Average = <1ms";
        assert_eq!(parse_ping_average_latency_ms(windows_subms), Some(0.5));

        let unix_out = "\
64 bytes from 1.1.1.1: icmp_seq=1 ttl=56 time=11.4 ms
rtt min/avg/max/mdev = 10.200/12.345/15.600/1.100 ms";
        assert_eq!(parse_ping_average_latency_ms(unix_out), Some(12.35));

        let fallback_out = "Reply: time=10ms\nReply: time=20ms";
        assert_eq!(parse_ping_average_latency_ms(fallback_out), Some(15.0));

        assert_eq!(parse_ping_average_latency_ms("Request timed out."), None);
    }

    #[test]
    fn diagnostic_models_serialize_camel_case() {
        assert_eq!(
            serde_json::to_string(&DiagnosticKind::Ping).unwrap(),
            "\"ping\""
        );
        assert_eq!(
            serde_json::to_string(&DiagnosticKind::DnsLookup).unwrap(),
            "\"dnsLookup\""
        );
        assert_eq!(
            serde_json::to_string(&DiagnosticKind::Traceroute).unwrap(),
            "\"traceroute\""
        );
        assert_eq!(
            serde_json::to_string(&DiagnosticKind::GatewayLatency).unwrap(),
            "\"gatewayLatency\""
        );

        let req: DiagnosticRequest = serde_json::from_str(
            r#"{"kind":"gatewayLatency","target":"https://192.168.1.1","count":2}"#,
        )
        .expect("DiagnosticRequest should deserialize");
        assert_eq!(req.kind, DiagnosticKind::GatewayLatency);
        assert_eq!(req.count, Some(2));

        let res = DiagnosticResult {
            kind: DiagnosticKind::DnsLookup,
            target: "example.com".into(),
            success: true,
            summary: "Resolved 1 IP address.".into(),
            output: "93.184.216.34".into(),
            latency_ms: Some(8.25),
            ran_at: 1_750_000_000_000,
        };
        let json = serde_json::to_value(&res).unwrap();
        assert_eq!(json["kind"], "dnsLookup");
        assert_eq!(json["latencyMs"], 8.25);
        assert_eq!(json["ranAt"], 1_750_000_000_000u64);
    }

    #[tokio::test]
    async fn throttle_guard_blocks_concurrent_and_rapid_runs() {
        let throttle = DiagnosticThrottle::new(Duration::from_millis(80));

        let permit = throttle
            .try_acquire()
            .expect("first permit should be acquired");
        assert!(matches!(
            throttle.try_acquire(),
            Err(RouterError::ValidationError(_))
        ));
        drop(permit);

        // Immediately after completion, cooldown rejects rapid re-run.
        assert!(matches!(
            throttle.try_acquire(),
            Err(RouterError::ValidationError(_))
        ));

        tokio::time::sleep(Duration::from_millis(100)).await;
        assert!(throttle.try_acquire().is_ok());
    }

    #[tokio::test]
    async fn gateway_latency_measures_local_loopback_tcp_rtt() {
        let listener = TcpListener::bind("127.0.0.1:0")
            .await
            .expect("loopback listener should bind");
        let port = listener.local_addr().unwrap().port();

        let accept_task = tokio::spawn(async move {
            for _ in 0..2 {
                let _ = listener.accept().await;
            }
        });

        let throttle = DiagnosticThrottle::new(Duration::ZERO);
        let result = run_local_diagnostic_with_throttle(
            DiagnosticRequest {
                kind: DiagnosticKind::GatewayLatency,
                target: format!("http://127.0.0.1:{port}"),
                count: Some(2),
            },
            &throttle,
        )
        .await
        .expect("gateway latency diagnostic should succeed");

        let _ = accept_task.await;
        assert!(result.success);
        assert_eq!(result.kind, DiagnosticKind::GatewayLatency);
        assert_eq!(result.target, format!("http://127.0.0.1:{port}"));
        assert!(result.latency_ms.is_some());
        assert!(result.output.contains("Summary: 2/2 succeeded"));
    }
}
