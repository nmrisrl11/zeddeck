# ZEDDECK — Post-MVP Roadmap

> Planned enhancements after **ZedDeck v1.2.0** for multi-vendor GPON routers and OS code signing.
>
> **v1.x Scope vs. Multi-Router Extensibility:** **`v1.0.0`** and **`v1.1.0`** shipped `ZteF670lAdapter` targeting the PLDT ZTE F670L, while **`v1.2.0`** ships the `adapters/registry.rs` auto-detection layer, `RouterCapabilities` gating, and generalized multi-ISP **ZTE Lua/XML (`V9+`)** support so capture-gated `v1.2.x` Huawei/FiberHome adapters plug in without frontend changes.
>
> **Shipped in `v1.0.0` (Group 1 + Port Forwarding):** **WLAN MAC Filtering**, **Scheduled Parental Controls**, **Port Forwarding & Automatic `adminpldt` (`/PLDTadminLogin`) Superadmin Login**, **Wi-Fi Radio, Sleep Schedule & Band Steering Tuning**, **Per-SSID VAP Isolation & Max Clients**, **Nearby Wi-Fi Scanner**, **Offline Wi-Fi QR Code Share**, **WAN & Ethernet Port Telemetry + Local CPU/Memory/LAN/Wi-Fi Sparklines**, **Rich Device Details, Wake-on-LAN, Activity Log & CSV/JSON/Local Backup Export**, **Multi-Router Saved Profiles**, **Local Host Network Diagnostics**, **Admin Account Password Change (`accountMgr`)**, **Cross-Platform System Tray + Launch at OS Login**, **Native OS Toast Notifications (`tauri-plugin-notification`)**, **Unknown-Device & WAN Outage Alerts**, **Configurable Auto-Refresh & Keyboard Shortcuts**, **Privacy-First User-Triggered / Opt-In Signed Updates (`tauri-plugin-updater` + core `app.request_restart()`)**, **Dark & Light Mode**, and **Cross-Platform OS Keychain Support (Windows, macOS, Linux)**.
>
> **Shipped in `v1.1.0` (Complete Group 2 ZTE F670L Suite + Global Search, Notification Center & Synthetic Sounds):** All **8 implementable Group 2 ZTE F670L capabilities** (Read-Only Fiber / PON Optical Signal Telemetry, DHCP Pool/LAN DNS & Static Leases, Manual Wi-Fi Channel/Width/TX Power, Firewall Level/Anti-DoS/DMZ/UPnP IGD/DDNS, URL Filtering, Router-Side Ping/Traceroute & Router System Logs) plus **Global Search (`Ctrl/Cmd+K`)**, **Monochrome Notification Center Dropdown**, and **Synthetic Web Audio Notification Sounds**.

---

## Safety Boundary (Intentionally Excluded)

The following categories remain **strictly out of scope** in ZedDeck to protect users from losing internet service, bricking hardware, or compromising local-first privacy:

- **ISP WAN / PON / VLAN / Bridge / TR-069 / VoIP Mutations:** Mutating ISP provisioning stays strictly excluded to prevent accidental loss of fiber internet, IPTV, or voice service. Read-only WAN status telemetry (`v1.0.0`) and read-only optical/PON fiber signal telemetry (`v1.1.0`) are supported.
- **Firmware Flashing, Image Uploads & `config.bin` Patching:** High brick risk; firmware updates and binary backup patching belong strictly to official ISP or vendor recovery paths.
- **Factory Reset:** Destructive wipe of router and ISP/LAN configuration.
- **Telnet / SSH Unlock Exploits & Privilege-Escalation Workarounds (`webFac` / Factory Mode):** ZedDeck communicates exclusively via standard web-panel HTTP(S) endpoints under the user's own credentials.
- **Cloud Backends, User Accounts & Telemetry:** Zero remote servers, zero tracking, zero background phoning home (see [docs/security.md](security.md)).

---

## Phase 1 — Group 2 ZTE F670L Capture Suite & Desktop UX (`v1.1.0` — Complete)

All **8 implementable Group 2 ZTE F670L capabilities** have been live-captured, fixture-tested, and shipped in **`v1.1.0`** (alongside Global Search, the monochrome Notification Center dropdown, and synthetic Web Audio notification sounds; see Sections 3 & 5 of [docs/zte-protocol.md](zte-protocol.md)):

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

## Phase 2 — Multi-ISP & Multi-Router Adapter Ecosystem (`v1.2.x`)

> Full engineering specification: [docs/multi-router-v1.2.md](multi-router-v1.2.md).

### Scope & Limitation Rules

- **ISP Fiber / GPON Niche Only:** Stay focused on local ISP GPON ONTs rather than sprawling into consumer/mesh routers or cloud-locked ecosystems.
- **Hard 3-Family Cap for `v1.2.x`:** **ZTE Lua/XML (`V9+`)**, **Huawei (`HG8145V5`/`EG8145V5`)**, and **FiberHome (`HG6245D`/`AN5506`)**.
- **Fixture-Verified Only:** Never ship an adapter without anonymized protocol fixtures and passing Rust unit tests.

### `v1.2.0` — Foundation & Multi-ISP ZTE Lua/XML (`V9+`) (Complete)

- [x] **Adapter Registry & Gateway Auto-Detection (`probe_gateway`):** Fingerprints the local gateway family safely over RFC1918 LAN (`.no_proxy()`, `redirect::Policy::none()`, zero credentials) before login and dispatches via `create_adapter()`.
- [x] **`RouterCapabilities` Contract:** Returns per-router/firmware capability flags to React (`resolveRouterCapabilities`) and propagates runtime `unsupportedFeature` errors so unsupported tabs/controls display calm `<UnsupportedCapabilityAlert>` (`role="note"`) notices distinct from account-privilege notices and Global Search omits unavailable sections.
- [x] **3-Layer Login Portal Handling:** Defaults `/` for standard & non-PLDT superadmin accounts, uses a data-driven ISP portal table (`adminpldt` → `/PLDTadminLogin`) with `404` fallback, and supports an optional validated **Advanced → Login Portal Path** override saved per profile (`profiles.json`).
- [x] **Generalized ZTE Lua/XML (`V9+`) Adapter:** Extended `ZteF670lAdapter` (`zte_lua_v9`) to support non-PLDT **ZTE F670L** (Converge, Globe, IndiHome, generic builds) and sibling `V9+` Lua/XML models (**F670**, **F680**, **F6600P**, **F6605P**) with HTTP/HTTPS tolerance, shell `commConf`/RSA auto-detection (preserving PLDT encrypted defaults), and resilient `_tag` fallback.
- [x] **Frontend, Notifications & Dev Simulator Support:** Wired `RouterCapabilities` gating, ISP-agnostic model/privilege copy, nickname-aware live/reactive device notifications & OS toasts, Connect & System Saved Profile `loginPath` inputs, and multi-ISP / limited-firmware (`PLDT F670L`, `Generic F6600P`, `Restricted ISP`, `UnsupportedRouter`) Dev Simulator presets.
- [x] **Sanitized Capture & Adapter Guide ([CONTRIBUTING.md](../CONTRIBUTING.md)):** Step-by-step DevTools capture and redaction checklist so community members can safely contribute anonymized router fixtures.
- [x] **Release Prep & Tag (`v1.2.0`):** Refreshed `docs/assets/screenshots/*.webp`, bumped version `1.1.0` → `1.2.0`, verified full CI gate, and tagged `v1.2.0`.

### `v1.2.x` — Capture-Gated Vendor Adapters (Max 2 Additional Families)

- [ ] **Huawei EchoLife / OptiXstar (`HG8145V5` / `EG8145V5`):** Built behind `RouterAdapter` once verified anonymized fixtures are available.
- [ ] **FiberHome GPON (`HG6245D` / `AN5506`):** Built behind `RouterAdapter` once verified anonymized fixtures are available.

### Explicitly Deferred Out of `v1.2.x`

- Older ZTE `.gch` (`F609` / `F660`), Nokia GPON, OpenWrt, MikroTik, TP-Link, and all cloud-only mesh systems.

---

## Phase 3 — OS Code Signing, Notarization & Ecosystem Polish (v2.0)

- **OS Code Signing & Notarization:** Add Windows Authenticode signing and macOS Apple Developer signing/notarization (to eliminate SmartScreen and Gatekeeper warnings) on top of v1.x's minisign-verified `latest.json` updater pipeline (`.github/workflows/release.yml`).
- **Historical Throughput Insights (Local):** Extended local-only session throughput history and per-adapter native WAN byte counters (for future router models whose firmware exposes WAN RX/TX counters; PLDT ZTE F670L firmware does not expose WAN byte counters) while keeping zero cloud storage.
