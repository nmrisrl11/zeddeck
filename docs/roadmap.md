# ZEDDECK — Post-MVP Roadmap

> Planned enhancements after **ZedDeck v1.0.0** for ZTE F670L routers.
>
> **v1.x Scope vs. Multi-Router Extensibility:** **v1.0.0** (current released tag) and upcoming **v1.1.0** (complete on `main`; version intentionally held at `1.0.0` until release) ship `ZteF670lAdapter` targeting the PLDT ZTE F670L, while the Rust `RouterAdapter` trait (`src-tauri/src/adapters/mod.rs`) strictly isolates all model-specific HTTP endpoints, crypto, and XML parsing so **v1.2** ZTE/Huawei/FiberHome adapters plug in without frontend changes.
>
> **Shipped in `v1.0.0` (Group 1 + Port Forwarding):** **WLAN MAC Filtering**, **Scheduled Parental Controls**, **Port Forwarding & Automatic `adminpldt` (`/PLDTadminLogin`) Superadmin Login**, **Wi-Fi Radio, Sleep Schedule & Band Steering Tuning**, **Per-SSID VAP Isolation & Max Clients**, **Nearby Wi-Fi Scanner**, **Offline Wi-Fi QR Code Share**, **WAN & Ethernet Port Telemetry + Local CPU/Memory/LAN/Wi-Fi Sparklines**, **Rich Device Details, Wake-on-LAN, Activity Log & CSV/JSON/Local Backup Export**, **Multi-Router Saved Profiles**, **Local Host Network Diagnostics**, **Admin Account Password Change (`accountMgr`)**, **Cross-Platform System Tray + Launch at OS Login**, **Native OS Toast Notifications (`tauri-plugin-notification`)**, **Unknown-Device & WAN Outage Alerts**, **Configurable Auto-Refresh & Keyboard Shortcuts**, **Privacy-First User-Triggered / Opt-In Signed Updates (`tauri-plugin-updater` + core `app.request_restart()`)**, **Dark & Light Mode**, and **Cross-Platform OS Keychain Support (Windows, macOS, Linux)**.
>
> **Complete on `main` — Slated for `v1.1.0` (Complete Group 2 ZTE F670L Suite + Global Search, Notification Center & Synthetic Sounds):** All **8 implementable Group 2 ZTE F670L capabilities** (Read-Only Fiber / PON Optical Signal Telemetry, DHCP Pool/LAN DNS & Static Leases, Manual Wi-Fi Channel/Width/TX Power, Firewall Level/Anti-DoS/DMZ/UPnP IGD/DDNS, URL Filtering, Router-Side Ping/Traceroute & Router System Logs) plus **Global Search (`Ctrl/Cmd+K`)**, **Monochrome Notification Center Dropdown**, and **Synthetic Web Audio Notification Sounds** are complete and verified on `main`, awaiting the deferred `1.1.0` version bump and tag.

---

## Safety Boundary (Intentionally Excluded)

The following categories remain **strictly out of scope** in ZedDeck to protect users from losing internet service, bricking hardware, or compromising local-first privacy:

- **ISP WAN / PON / VLAN / Bridge / TR-069 / VoIP Mutations:** Mutating ISP provisioning stays strictly excluded to prevent accidental loss of fiber internet, IPTV, or voice service. Read-only WAN status telemetry (`v1.0.0`) and read-only optical/PON fiber signal telemetry (complete on `main`, slated for `v1.1.0`) are supported.
- **Firmware Flashing & Image Uploads:** High brick risk; firmware updates belong strictly to official ISP or vendor recovery paths.
- **Factory Reset:** Destructive wipe of router and ISP/LAN configuration.
- **Telnet / SSH Unlock Exploits & Privilege-Escalation Workarounds:** ZedDeck communicates exclusively via standard web-panel HTTP/XML endpoints under the user's own credentials.
- **Cloud Backends, User Accounts & Telemetry:** Zero remote servers, zero tracking, zero background phoning home (see [docs/security.md](security.md)).

---

## Phase 1 — Group 2 ZTE F670L Capture Suite (Complete on `main` — Slated for `v1.1.0`)

All **8 implementable Group 2 ZTE F670L capabilities** have been live-captured, fixture-tested, and completed on `main` for the upcoming **`v1.1.0`** release (version intentionally held at `1.0.0` until release; see Sections 3 & 5 of [docs/zte-protocol.md](zte-protocol.md)):

- [x] **Read-Only Fiber / PON Optical Signal Telemetry (`ponopticalinfo` / `optical_info_lua.lua`)**
- [x] **DHCP Pool / LAN DNS View & Static IP Leases (`lanMgrIpv4`, incl. 1-click Reserve IP)**
- [x] **Manual Wi-Fi Channel, Channel Width (`Auto`/`20MHz`/`40MHz`/`80MHz`) & TX Power (`wlanBasic`)**
- [x] **DMZ Host, Firewall Level (`Low`/`Medium`/`High`) & Anti-DoS (`dmz`/`firewall`)**
- [x] **UPnP IGD Configuration (`upnp` / `upnp_upnp_lua.lua`)**
- [x] **URL Filtering / Website Blocking (`filterCriteria` / `firewall_urlfilter_m.lua`)**
- [x] **Router-Side Ping / Traceroute (`networkDiag`) & Router System Logs (`logMgr`)**
- [x] **Dynamic DNS (DDNS) Configuration (`ddns` / `ddns_lua.lua` with verified `setEncode` password encryption)**
- **Note on Exact WAN Interface Byte Counters (Firmware Limitation):** Live PLDT ZTE F670L `wan_internetstatus_lua.lua` (`ID_WAN_COMFIG`) captures confirmed that F670L firmware does **not** expose WAN interface RX/TX byte counters via the web panel; ZedDeck v1.x instead derives live local throughput sparklines from Ethernet port (`status_lan_info_lua.lua`) and Wi-Fi client (`wlan_client_stat_lua.lua`) byte counters. Future adapters for other router models may expose native WAN counters where firmware supports them.

---

## Phase 2 — Multi-Router Adapter Ecosystem (v1.2)

- Build directly on the Rust `RouterAdapter` trait—v1.x ships `ZteF670lAdapter`, while all protocol/XML/crypto logic stays isolated in `src-tauri/src/adapters/` so additional ISP GPON router adapters (especially popular in the Philippines & Southeast Asia) plug in without frontend changes:
  - **ZTE family:** F660, F670, F680, F6600P (shared Lua/XML/crypto helpers)
  - **Huawei:** HG8145V5 / EchoLife series
  - **FiberHome:** AN5506 / HG6245D series
- Auto-detect router model on connect and select the matching adapter automatically.
- Expand community adapter contribution docs (`CONTRIBUTING.md`) with fixture recording guides.

---

## Phase 3 — OS Code Signing, Notarization & Ecosystem Polish (v2.0)

- **OS Code Signing & Notarization:** Add Windows Authenticode signing and macOS Apple Developer signing/notarization (to eliminate SmartScreen and Gatekeeper warnings) on top of v1.x's minisign-verified `latest.json` updater pipeline (`.github/workflows/release.yml`).
- **Historical Throughput Insights (Local):** Extended local-only session throughput history and per-adapter native WAN byte counters (for future router models whose firmware exposes WAN RX/TX counters; PLDT ZTE F670L firmware does not expose WAN byte counters) while keeping zero cloud storage.
