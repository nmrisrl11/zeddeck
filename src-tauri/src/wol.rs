use std::net::{IpAddr, Ipv4Addr, SocketAddr, UdpSocket};
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};

use crate::error::RouterError;
use crate::security;

/// Length in bytes of a standard Wake-on-LAN magic packet (`6 * 0xFF + 16 * 6-byte MAC`).
pub const MAGIC_PACKET_LEN: usize = 102;

/// Standard Wake-on-LAN UDP destination port (RFC discard port `9`).
pub const DEFAULT_WOL_PORT: u16 = 9;

/// Default limited LAN broadcast IPv4 address (`255.255.255.255`).
pub const GLOBAL_BROADCAST_IP: Ipv4Addr = Ipv4Addr::BROADCAST;

/// Result of dispatching a local Wake-on-LAN magic packet.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WakeOnLanResult {
    pub mac_address: String,
    pub broadcast_address: String,
    pub sent_at: u64,
}

fn current_epoch_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

/// Validates and parses a MAC address into its normalized uppercase colon-separated
/// string (`AA:BB:CC:DD:EE:FF`) and raw 6-byte array.
pub fn parse_mac_bytes(mac_address: &str) -> Result<(String, [u8; 6]), RouterError> {
    let normalized = security::validate_mac_address(mac_address)?;
    let mut bytes = [0u8; 6];
    for (idx, part) in normalized.split(':').enumerate() {
        bytes[idx] = u8::from_str_radix(part, 16).map_err(|_| {
            RouterError::ValidationError(
                "Enter a valid MAC address (e.g. AA:BB:CC:DD:EE:FF).".into(),
            )
        })?;
    }
    Ok((normalized, bytes))
}

/// Builds a standard 102-byte Wake-on-LAN magic packet (`6x 0xFF` followed by `16x` the
/// 6-byte target MAC address) and returns `(normalized_mac, packet_bytes)`.
pub fn build_magic_packet(
    mac_address: &str,
) -> Result<(String, [u8; MAGIC_PACKET_LEN]), RouterError> {
    let (normalized, mac_bytes) = parse_mac_bytes(mac_address)?;
    let mut packet = [0u8; MAGIC_PACKET_LEN];
    packet[..6].fill(0xFF);
    for chunk in packet[6..].as_chunks_mut::<6>().0 {
        chunk.copy_from_slice(&mac_bytes);
    }
    Ok((normalized, packet))
}

/// Validates and resolves the UDP broadcast destination for a Wake-on-LAN magic packet.
///
/// Security invariant: Only allows the global LAN broadcast (`255.255.255.255`) or a
/// validated private RFC1918 LAN IPv4 address (plus `127.0.0.1` for local loopback tests).
/// Never allows public internet IP addresses or hostnames.
pub fn resolve_broadcast_target(
    broadcast_ip: Option<&str>,
    port: Option<u16>,
) -> Result<SocketAddr, RouterError> {
    let resolved_port = match port {
        Some(0) => {
            return Err(RouterError::ValidationError(
                "Wake-on-LAN UDP port must be between 1 and 65535.".into(),
            ));
        }
        Some(p) => p,
        None => DEFAULT_WOL_PORT,
    };

    let ip = match broadcast_ip.map(str::trim).filter(|s| !s.is_empty()) {
        None => GLOBAL_BROADCAST_IP,
        Some(raw) => {
            let parsed: Ipv4Addr = raw.parse().map_err(|_| {
                RouterError::ValidationError(
                    "Broadcast address must be a valid private LAN IPv4 address (e.g. 192.168.1.255) or 255.255.255.255."
                        .into(),
                )
            })?;
            if parsed != GLOBAL_BROADCAST_IP && !security::is_allowed_lan_ipv4(parsed) {
                return Err(RouterError::InvalidGateway(
                    "Wake-on-LAN broadcast target must be 255.255.255.255 or a private RFC1918 LAN IPv4 address."
                        .into(),
                ));
            }
            parsed
        }
    };

    Ok(SocketAddr::from((ip, resolved_port)))
}

async fn send_packet_to_target(
    normalized_mac: String,
    packet: [u8; MAGIC_PACKET_LEN],
    target: SocketAddr,
) -> Result<WakeOnLanResult, RouterError> {
    tokio::task::spawn_blocking(move || {
        let bind_addr = if target.ip().is_loopback() {
            "127.0.0.1:0"
        } else {
            "0.0.0.0:0"
        };
        let socket = UdpSocket::bind(bind_addr).map_err(|_| {
            RouterError::HttpError("Could not bind a local UDP socket for Wake-on-LAN.".into())
        })?;
        socket.set_broadcast(true).map_err(|_| {
            RouterError::HttpError(
                "Could not enable UDP broadcast on the local Wake-on-LAN socket.".into(),
            )
        })?;

        let sent = socket.send_to(&packet, target).map_err(|_| {
            RouterError::Unreachable(format!(
                "Failed to transmit Wake-on-LAN magic packet to {target}."
            ))
        })?;
        if sent != MAGIC_PACKET_LEN {
            return Err(RouterError::HttpError(
                "Wake-on-LAN magic packet was truncated during transmission.".into(),
            ));
        }

        // When a directed RFC1918 subnet broadcast is requested, also best-effort send to
        // 255.255.255.255:9 for single-interface hosts that route limited broadcast directly.
        if !target.ip().is_loopback() && target.ip() != IpAddr::V4(GLOBAL_BROADCAST_IP) {
            let global = SocketAddr::from((GLOBAL_BROADCAST_IP, target.port()));
            let _ = socket.send_to(&packet, global);
        }

        Ok(WakeOnLanResult {
            mac_address: normalized_mac,
            broadcast_address: target.to_string(),
            sent_at: current_epoch_ms(),
        })
    })
    .await
    .map_err(|_| RouterError::HttpError("Wake-on-LAN transmission task failed.".into()))?
}

/// Validates `mac_address` and optional RFC1918 `broadcast_ip`, builds a 102-byte
/// Wake-on-LAN magic packet, and transmits it over local UDP broadcast (`:9`).
///
/// Zero external network calls are ever made.
pub async fn send_magic_packet(
    mac_address: &str,
    broadcast_ip: Option<&str>,
) -> Result<WakeOnLanResult, RouterError> {
    let (normalized_mac, packet) = build_magic_packet(mac_address)?;
    let target = resolve_broadcast_target(broadcast_ip, None)?;
    send_packet_to_target(normalized_mac, packet, target).await
}

#[cfg(test)]
mod tests {
    use std::time::Duration;

    use super::*;

    #[test]
    fn builds_exact_102_byte_magic_packet() {
        let (mac, packet) =
            build_magic_packet(" aa-bb-cc-dd-ee-01 ").expect("valid MAC should build packet");
        assert_eq!(mac, "AA:BB:CC:DD:EE:01");
        assert_eq!(packet.len(), MAGIC_PACKET_LEN);
        assert_eq!(&packet[..6], &[0xFF; 6]);

        let expected_mac = [0xAA, 0xBB, 0xCC, 0xDD, 0xEE, 0x01];
        for rep in 0..16 {
            let start = 6 + rep * 6;
            assert_eq!(&packet[start..start + 6], &expected_mac);
        }
    }

    #[test]
    fn rejects_invalid_zero_and_broadcast_macs() {
        let invalid = [
            "",
            "   ",
            "00:00:00:00:00:00",
            "FF:FF:FF:FF:FF:FF",
            "ff-ff-ff-ff-ff-ff",
            "AA:BB:CC:DD:EE",
            "GG:BB:CC:DD:EE:01",
            "AABBCCDDEEFF",
        ];
        for bad in invalid {
            assert!(
                matches!(
                    build_magic_packet(bad),
                    Err(RouterError::ValidationError(_))
                ),
                "expected ValidationError for MAC {bad:?}"
            );
        }
    }

    #[test]
    fn validates_broadcast_targets_and_blocks_public_ips() {
        assert_eq!(
            resolve_broadcast_target(None, None).unwrap(),
            SocketAddr::from((Ipv4Addr::BROADCAST, DEFAULT_WOL_PORT))
        );
        assert_eq!(
            resolve_broadcast_target(Some("   "), None).unwrap(),
            SocketAddr::from((Ipv4Addr::BROADCAST, DEFAULT_WOL_PORT))
        );
        assert_eq!(
            resolve_broadcast_target(Some("255.255.255.255"), None).unwrap(),
            SocketAddr::from((Ipv4Addr::BROADCAST, DEFAULT_WOL_PORT))
        );
        assert_eq!(
            resolve_broadcast_target(Some(" 192.168.1.255 "), None).unwrap(),
            SocketAddr::from((Ipv4Addr::new(192, 168, 1, 255), DEFAULT_WOL_PORT))
        );
        assert_eq!(
            resolve_broadcast_target(Some("10.0.0.255"), Some(7)).unwrap(),
            SocketAddr::from((Ipv4Addr::new(10, 0, 0, 255), 7))
        );
        assert_eq!(
            resolve_broadcast_target(Some("172.16.0.255"), None).unwrap(),
            SocketAddr::from((Ipv4Addr::new(172, 16, 0, 255), DEFAULT_WOL_PORT))
        );

        assert!(matches!(
            resolve_broadcast_target(Some("8.8.8.8"), None),
            Err(RouterError::InvalidGateway(_))
        ));
        assert!(matches!(
            resolve_broadcast_target(Some("1.1.1.1"), None),
            Err(RouterError::InvalidGateway(_))
        ));
        assert!(matches!(
            resolve_broadcast_target(Some("example.com"), None),
            Err(RouterError::ValidationError(_))
        ));
        assert!(matches!(
            resolve_broadcast_target(Some("::1"), None),
            Err(RouterError::ValidationError(_))
        ));
        assert!(matches!(
            resolve_broadcast_target(None, Some(0)),
            Err(RouterError::ValidationError(_))
        ));
    }

    #[test]
    fn wake_on_lan_result_serializes_camel_case() {
        let result = WakeOnLanResult {
            mac_address: "AA:BB:CC:DD:EE:01".into(),
            broadcast_address: "255.255.255.255:9".into(),
            sent_at: 1_750_000_000_000,
        };
        let json = serde_json::to_value(&result).expect("WakeOnLanResult should serialize");
        assert_eq!(json["macAddress"], "AA:BB:CC:DD:EE:01");
        assert_eq!(json["broadcastAddress"], "255.255.255.255:9");
        assert_eq!(json["sentAt"], 1_750_000_000_000u64);
    }

    #[tokio::test]
    async fn sends_exact_magic_packet_over_loopback_without_lan_side_effects() {
        let listener = UdpSocket::bind("127.0.0.1:0").expect("loopback listener should bind");
        listener
            .set_read_timeout(Some(Duration::from_secs(2)))
            .expect("read timeout should be set");
        let port = listener.local_addr().unwrap().port();

        let (mac, packet) = build_magic_packet("02:1a:2b:3c:4d:5e").unwrap();
        let target = resolve_broadcast_target(Some("127.0.0.1"), Some(port)).unwrap();
        let result = send_packet_to_target(mac, packet, target)
            .await
            .expect("loopback magic packet send should succeed");

        assert_eq!(result.mac_address, "02:1A:2B:3C:4D:5E");
        assert_eq!(result.broadcast_address, format!("127.0.0.1:{port}"));
        assert!(result.sent_at > 0);

        let mut buf = [0u8; 128];
        let (len, _) = listener
            .recv_from(&mut buf)
            .expect("loopback listener should receive magic packet");
        assert_eq!(len, MAGIC_PACKET_LEN);
        assert_eq!(&buf[..MAGIC_PACKET_LEN], &packet);
    }
}
