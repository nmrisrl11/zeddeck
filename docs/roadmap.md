# ZEDDECK — Post-MVP Roadmap

> Planned enhancements after **ZedDeck v1.0** for ZTE F670L routers.
>
> **v1.0 Scope vs. Multi-Router Extensibility:** **v1.0** ships `ZteF670lAdapter` targeting the PLDT ZTE F670L, while the Rust `RouterAdapter` trait (`src-tauri/src/adapters/mod.rs`) strictly isolates all model-specific HTTP endpoints, crypto, and XML parsing so v1.2 ZTE/Huawei/FiberHome adapters plug in without frontend changes.
>
> **Graduated into v1.0:** **WLAN MAC Filtering**, **Scheduled Parental Controls**, **Port Forwarding & Automatic `adminpldt` (`/PLDTadminLogin`) Superadmin Login**, **Wi-Fi Radio, Sleep Schedule & Band Steering Tuning**, **Per-SSID VAP Isolation & Max Clients**, **Nearby Wi-Fi Scanner**, **Offline Wi-Fi QR Code Share**, **WAN & Ethernet Port Telemetry + Local CPU/Memory/LAN/Wi-Fi Sparklines**, **Rich Device Details, Wake-on-LAN, Activity Log & CSV/JSON/Local Backup Export**, **Multi-Router Saved Profiles**, **Local Host Network Diagnostics**, **Admin Account Password Change (`accountMgr`)**, **Cross-Platform System Tray + Launch at OS Login**, **Native OS Toast Notifications (`tauri-plugin-notification`)**, **Unknown-Device & WAN Outage Alerts**, **Configurable Auto-Refresh & Keyboard Shortcuts**, **Privacy-First User-Triggered / Opt-In Signed Updates (`tauri-plugin-updater` + core `app.request_restart()`)**, **Dark & Light Mode**, and **Cross-Platform OS Keychain Support (Windows, macOS, Linux)** all shipped in **v1.0**.

---

## Safety Boundary (Intentionally Excluded)

The following categories remain **strictly out of scope** in ZedDeck to protect users from losing internet service, bricking hardware, or compromising local-first privacy:

- **ISP WAN / PON / VLAN / Bridge / TR-069 / VoIP Mutations:** Mutating ISP provisioning stays strictly excluded to prevent accidental loss of fiber internet, IPTV, or voice service. Read-only WAN status telemetry is supported in v1.0, and read-only optical/PON signal telemetry is planned in Group 2 below.
- **Firmware Flashing & Image Uploads:** High brick risk; firmware updates belong strictly to official ISP or vendor recovery paths.
- **Factory Reset:** Destructive wipe of router and ISP/LAN configuration.
- **Telnet / SSH Unlock Exploits & Privilege-Escalation Workarounds:** ZedDeck communicates exclusively via standard web-panel HTTP/XML endpoints under the user's own credentials.
- **Cloud Backends, User Accounts & Telemetry:** Zero remote servers, zero tracking, zero background phoning home (see [docs/security.md](security.md)).

---

## Phase 1 — Group 2: Future ZTE F670L Capture Backlog (v1.1 / Post-v1.0)

The following ZTE F670L capabilities require verified live router DevTools captures (`menuView`, `menuData` GET/POST payloads, `Check`/`encode` signing behavior, and `admin` vs. `adminpldt` visibility) before implementation. See **Section 7** of [docs/zte-protocol.md](zte-protocol.md#7-future-capture-targets-group-2-backlog--devtools-capture-guide) for the capture table and redaction checklist.

- **DHCP Static Leases / LAN IP Reservations (+ DHCP Pool & DNS View):** Bind friendly MAC-to-IP reservations directly from the Connected Devices view, plus inspect LAN DHCP pool range, lease time, and LAN DNS configuration.
- **Optical / PON Fiber Signal Telemetry (Read-Only):** Read-only GPON optical Rx/Tx power (dBm), ONT temperature, supply voltage, and bias current to help diagnose fiber line drops without ever mutating PON settings.
- **UPnP Status & Active Mappings:** Read-only inspection of UPnP enable status and active router-managed UPnP port mappings (complementing v1.0's manual Port Forwarding rules).
- **DMZ Host & Firewall Security Level / Anti-DoS:** Validated LAN DMZ host assignment (restricted to RFC1918 LAN targets with explicit exposure warnings) and firewall security level / Anti-DoS toggles.
- **Manual Wi-Fi Channel, Channel Width (20/40/80 MHz) & TX Power:** Explicit 2.4 GHz / 5 GHz channel selection, channel width (`20` / `40` / `80` MHz), and transmit power controls beyond v1.0's Auto Channel Refresh.
- **URL Filtering / Website Blocking:** Router-level domain/URL filter rules complementing v1.0's MAC-based Scheduled Blocking.
- **Router-Side Diagnostics (Router Ping / Traceroute) & System Logs (`logMgr`):** Invoke ping and traceroute directly from the router's own interfaces (complementing v1.0's local-host diagnostics) and inspect router system/security logs.
- **Dynamic DNS (DDNS) Configuration:** Configure supported router DDNS providers with strict credential redaction and validation.
- **Exact WAN Interface Byte Counters:** Capture router-reported WAN interface RX/TX byte counters to power exact WAN uplink throughput sparklines (complementing v1.0's LAN Ethernet and Wi-Fi client throughput sparklines).

---

## Phase 2 — Multi-Router Adapter Ecosystem (v1.2)

- Build directly on the Rust `RouterAdapter` trait—v1.0 ships `ZteF670lAdapter`, while all protocol/XML/crypto logic stays isolated in `src-tauri/src/adapters/` so additional ISP GPON router adapters (especially popular in the Philippines & Southeast Asia) plug in without frontend changes:
  - **ZTE family:** F660, F670, F680, F6600P (shared Lua/XML/crypto helpers)
  - **Huawei:** HG8145V5 / EchoLife series
  - **FiberHome:** AN5506 / HG6245D series
- Auto-detect router model on connect and select the matching adapter automatically.
- Expand community adapter contribution docs (`CONTRIBUTING.md`) with fixture recording guides.

---

## Phase 3 — OS Code Signing, Notarization & Ecosystem Polish (v2.0)

- **OS Code Signing & Notarization:** Add Windows Authenticode signing and macOS Apple Developer signing/notarization (to eliminate SmartScreen and Gatekeeper warnings) on top of v1.0's minisign-verified `latest.json` updater pipeline (`.github/workflows/release.yml`).
- **Exact WAN Uplink Throughput & Historical Insights (Local):** Pair Group 2's exact WAN interface byte counters with local-only throughput charts and extended session diagnostics while keeping zero cloud storage.
