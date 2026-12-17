# ZEDDECK — v1.0 MVP Specification

> Core user flow, desktop features, supported vs. deferred scope boundaries, and acceptance criteria for **ZedDeck v1.0** targeting the **PLDT ZTE F670L** router on **Windows, macOS, and Linux**.

---

## 1. Core User Flow

1. **Launch & Connect:**
   - User opens ZedDeck and sees a focused 2-column **Connect to your router** screen pre-filled with `https://192.168.1.1` and `admin` (entering `adminpldt` automatically uses the router's `/PLDTadminLogin` superadmin flow while keeping the gateway URL strictly root-only RFC1918). Even the same router model (ZTE F670L) can live on non-default private subnets (e.g., `192.168.100.1`, `192.168.0.1`, `10.0.0.1` behind mesh or cascaded routers), so the gateway URL is editable while remaining strictly scoped to RFC1918 private IPv4 ranges + `127.0.0.1`. Paired with a top-right Dark/Light theme switcher and local-first privacy summary.
   - Optional checkbox: **Save credentials** (with an optional custom **Profile name** up to 40 chars) in the native OS keychain (**Windows Credential Manager**, **macOS Keychain**, or **Linux Keyring**).
   - If saved credentials exist, ZedDeck presents a **Saved router profile** Quick Connect banner (for 1 profile) or a multi-router profile list (for multiple profiles) with 1-click **Quick Connect** and **Forget** without ever exposing passwords to the WebView, while manual login uses **Sign in to Router**.
2. **Overview Dashboard (`Overview` view):**
   - Four click-through summary cards: **Total Connected**, **5 GHz Clients**, **2.4 GHz Clients**, and **Wired LAN** (`font-mono tabular-nums`).
   - **Router Info & Active Wireless:** model (`ZTE F670L`), gateway IP, uptime, hardware/firmware versions, CPU/memory load meters paired with compact rolling SVG **Sparklines**, and broadcasting SSIDs.
   - **WAN / Internet Uplink, Local Throughput & Ethernet Ports (`LAN1`–`LAN4`):** primary uplink online status (with optional **WAN Outage Alerts**), IPv4/IPv6 with 1-click Copy, Gateway, DNS servers, WAN uptime, collapsible secondary ISP interfaces (e.g. VoIP/IPTV), live local **LAN & Wi-Fi RX/TX throughput sparklines**, and per-port link speed + cumulative RX/TX byte counters.
   - Restrained **Router Power** strip with **Reboot Router** (confirmation modal), while live gateway status (`StatusPill`), ticking `Updated …` timestamp, configurable `Auto · 10s/15s/30s/60s` polling, and throttled zero-CLS `Refresh` live in the unified Sidebar **`GatewaySyncDock`**.
3. **Connected Devices (`Devices` view):**
   - Searchable (`/` or `Ctrl/Cmd+K`), filterable table merging all connected Wi-Fi (`2.4G` / `5G`) and wired (`LAN`) clients with quiet monochrome band badges, SSID/LAN port info, Wi-Fi signal strength (`RSSI`), and **CSV / JSON inventory export**.
   - Columns: **Device** (inline editable local nickname + router hostname; `"Unknown Device"` indicates a client whose DHCP lease did not report a hostname—distinct from **Unknown-Device Alerts**), **Interface**, **IP Address** (1-click Copy), **MAC Address** (1-click Copy), and **Access** (`Blocked` badge, **Inspect** details button, quick **Wake-on-LAN** button on wired LAN rows, and bordered **Block / Unblock** actions supporting both immediate **Wi-Fi Blacklist** and **Scheduled Blocking**).
   - **Device Details Dialog & Activity Log:** Inspect full router-reported client metrics (RSSI, SNR, noise, Wi-Fi mode, channel width, MCS, TX/RX link rates, connect/link time, cumulative RX/TX bytes & packets) and trigger local **Wake-on-LAN** (`UDP :9`); view recent local join/leave/IP-change events in the collapsible **Device Activity Log**.
   - **Local Device Nicknames:** Users assign friendly labels (e.g. `"Living Room TV"`) keyed by MAC address and persisted locally.
4. **Wi-Fi Controls (`Wi-Fi` view — 3 tabs):**
   - **Networks:** Dedicated **2.4 GHz** and **5 GHz** cards (with collapsible secondary SSID slots and Band Steering note) to view/edit SSID, WPA2/WPA3 passphrase (verified `getEncode`/`setEncode` AES-256-CBC + RSA-2048 crypto, show/hide, copy), **Enable Network**, **Hide SSID**, per-SSID **Client Isolation (VAP Isolation)**, and **Max Clients (`1–64`)**, backed by dual client + Rust validation, a redacted diff confirmation modal, and a **100% local offline Wi-Fi QR Code** modal with PNG download.
   - **Radio & Advanced:** Master 2.4 GHz & 5 GHz **Radio Power** toggles (with disconnect confirmation), **Wi-Fi Radio Sleep Schedule** (24-hour Radix `Select` pickers supporting overnight windows), **WLAN Band Steering** with **Load Balancing & 2.4G/5G RSSI Threshold Tuning (`-95` to `-30` dBm)**, **Isolate All SSID (AP Isolation)**, **WPS**, and **Automatic Channel Scan**.
   - **Nearby Scan:** On-demand surrounding 2.4 GHz / 5 GHz Wi-Fi RF analyzer sorted by RSSI.
5. **Access Control (`Access Control` view — 3 tabs):**
   - **Wi-Fi MAC Filter (`wlanAdvanced`):** Per-SSID segmented `No Filter` / `Black List` / `White List` policies (with lockout confirmation before enabling `White List`) plus searchable MAC filter rules and dual-band (`2.4G + 5G`) creation.
   - **Scheduled Blocking (`parentCtrl`):** Create, edit, toggle, and delete MAC-based internet blocking rules (`firewall_parentctrl_lua.lua`) 24/7 or on custom day/time schedules with connected-device quick-picker and self-lockout guardrails.
   - **Port Forwarding (`portForwarding`, `adminpldt` superadmin):** Create, edit, toggle, and delete LAN port-mapping rules (`firewall_portforwarding_lua.lua`) with connected-device LAN IP quick-picker, TCP/UDP/Both protocol filter, external port conflict warnings, optional remote host bounds, and a quiet WAN CGNAT (`100.64.0.0/10`) caution notice; shows a calm privilege notice on standard `admin` accounts.
6. **System & Preferences (`System` view — 3 tabs):**
   - **General:** Stacked full-width workspace featuring **Router Hardware** (model, gateway, uptime, hardware/firmware, masked-by-default serial reveal/copy), a 2-column row pairing **Session & Saved Profiles** (multi-router profile list with **Save Current**, **Rename**, OS-aware **Forget**, and clean **Disconnect**) with **Admin Account Security** (guided **Change Admin Password** via `accountMgr` with verified AES-256-CBC + RSA-2048 encryption & OS keychain sync), a full-width 2-column **Desktop Preferences** grid (**Appearance** Dark/Light toggle, **Auto-Refresh Interval** `10s`/`15s`/`30s`/`60s`, **Minimize to System Tray**, **Launch at OS Login** starting `--minimized` to tray, **WAN Outage Alerts** & **Unknown-Device Alerts** dispatched via **Native OS Toast Notifications** + in-app banner, and **Reset known devices**), and a compact full-width **Power Control** card (**Reboot Router**).
   - **Diagnostics:** Read-only local host **Gateway Latency**, **Ping**, **DNS Lookup**, and **Traceroute** executed directly from Rust (zero shell invocation, strict target validation, cooldown throttling, monospace copyable output).
   - **Updates & Backup:** Privacy-first **App Updates** (user-triggered **Check for updates** and opt-in startup check—default OFF—backed by minisign-verified GitHub Releases `latest.json` with clean router logout before restart) and schema-validated **Local Backup Export & Import** (`.json` for nicknames, known MACs, theme, and preferences—never includes passwords or tokens).

---

## 2. Supported vs. Deferred Scope Boundaries

### Supported in v1.0

- **Overview & WAN/LAN Telemetry:** Live device counts, router uptime/CPU/memory with rolling sparklines, WAN IPv4/IPv6/Gateway/DNS/uptime + WAN Outage Alerts, `LAN1`–`LAN4` link speed & RX/TX counters, and live local LAN/Wi-Fi RX/TX throughput sparklines
- **Connected Devices:** Wi-Fi/LAN monitoring, debounced search (`/` / `Ctrl+K`), band filter, CSV/JSON export, Copy IP/MAC, rich **Device Details** dialog, **Wake-on-LAN** magic packets, local **Device Activity Log**, local nicknames, and unified quick Block/Unblock
- **Wi-Fi Management:** SSID, WPA2/WPA3 password with verified encryption, Enable/Hide SSID, per-SSID **Client Isolation & Max Clients (`1–64`)**, **100% Local Offline Wi-Fi QR Code** (+ PNG export), **2.4G/5G Radio Power**, **Wi-Fi Radio Sleep Schedule**, **Band Steering + RSSI/Load-Balance Tuning**, **AP Isolation**, **WPS**, **Auto Channel Scan**, and **Nearby Wi-Fi Scanner**
- **Access Control:** Per-SSID **WLAN MAC Filtering** (`No Filter` / `Black List` / `White List` + rules), **Scheduled Parental Controls** (24/7 or custom schedules), and **Port Forwarding** (`firewall_portforwarding_lua.lua`, superadmin `adminpldt`, handled gracefully on standard `admin`)
- **Router Admin, Diagnostics & System:** Automatic `/PLDTadminLogin` login for superadmin **`adminpldt`**, **Multi-Router Saved Profiles**, **Admin Account Password Change** (`accountMgr` with OS keychain sync), **Local Host Diagnostics** (Gateway Latency, Ping, DNS, Traceroute), **Local JSON Backup Export/Import**, auto-relogin on timeout, clean logout on exit, and **Reboot Router** (superadmin accounts)
- **Desktop Utility & Craft:** **Dark & Light Mode** (persisted locally with zero-FOUC boot), **Cross-Platform System Tray** with live connected-device count, minimize-to-tray & **Launch at OS Login (`--minimized`)**, **Native OS Toast Notifications** (`tauri-plugin-notification`), **Configurable Auto-Refresh**, **Keyboard Shortcuts**, **Privacy-First User-Triggered / Opt-In Signed Updates** (`tauri-plugin-updater` + core `app.request_restart()`), and **Cross-Platform OS Keychain** (Windows, macOS, Linux)

### Deferred — Intentionally Excluded for Safety

- **ISP WAN / PON / VLAN / Bridge / TR-069 / VoIP mutations, firmware flashing, factory reset & Telnet/SSH unlock exploits** — excluded to prevent accidental loss of fiber provisioning/voice service or hardware damage (read-only WAN status telemetry is supported in v1.0, and read-only optical/PON signal telemetry is planned in Group 2).

### Deferred — Planned for Post-v1.0 Releases ([docs/roadmap.md](roadmap.md))

- **Group 2 ZTE F670L Capture Backlog (v1.1):** DHCP Static Leases (+ DHCP pool/DNS view), Read-Only Optical/PON Fiber Signal Telemetry (GPON Rx/Tx dBm, temp/voltage), UPnP Status & Active Mappings, DMZ Host & Firewall Security Level / Anti-DoS, Manual Wi-Fi Channel / Width (20/40/80 MHz) & TX Power, URL Filtering, Router-Side Ping/Traceroute & System Logs (`logMgr`), Dynamic DNS (DDNS), and Exact WAN Interface Byte Counters (requires live router DevTools captures — see [docs/zte-protocol.md](zte-protocol.md#7-future-capture-targets-group-2-backlog--devtools-capture-guide))
- **Multi-router adapters (v1.2):** `v1.0` ships `ZteF670lAdapter`, while `RouterAdapter` isolates all protocol logic so v1.2 ZTE / Huawei / FiberHome adapters plug in without frontend changes

---

## 3. v1.0 Acceptance Criteria

1. Connects cleanly to a live **PLDT ZTE F670L** at `https://192.168.1.1` (or custom RFC1918 private subnets such as `192.168.100.1`, `192.168.0.1`, `10.0.0.1`) with zero browser certificate warnings, zero CORS errors, and strict RFC1918 + `.no_proxy()` LAN scoping.
2. Accurately lists active Wi-Fi (`2.4G` / `5G`) and wired (`LAN`) devices with IP, MAC, RSSI, and hostname, supporting instant search, band filtering, local nicknames, 1-click Copy IP/MAC, and unified Block/Unblock.
3. Updating a 2.4 GHz or 5 GHz SSID/password decodes and re-encodes `KeyPassphrase` with verified firmware crypto, validates inputs, prompts for confirmation, applies cleanly, generates local offline QR codes, and handles temporary Wi-Fi reconnection gracefully.
4. Managing WLAN MAC Filter policies/rules, Scheduled Parental Controls, and Port Forwarding rules validates MAC addresses, RFC1918 LAN IPs, port ranges, and schedules on both client and Rust, warns against whitelist/self-lockout and CGNAT/port conflicts, handles `admin`-vs-`adminpldt` privileges gracefully, and syncs cleanly with the router.
5. Admin password changes encrypt credentials with verified firmware crypto and keep saved OS keychain entries in sync; **Reboot Router** works cleanly on superadmin accounts (and fails gracefully on standard `admin`); **Disconnect** / app close logs out cleanly so the browser panel isn't left locked.
6. Saved credentials use the native OS keychain (**Windows Credential Manager**, **macOS Keychain**, or **Linux Secret Service**) exclusively—zero plaintext passwords on disk, in WebView storage, or in logs, enforced under a strict local-only Tauri v2 CSP.
7. Renders cleanly in both **Dark** and **Light** modes across all 6 views down to `900 × 620` with WCAG AA contrast, neutral focus rings, persistent footer, and graceful error handling (wrong password, unreachable router, single-session conflict, idle `SessionTimeout` auto-relogin).
