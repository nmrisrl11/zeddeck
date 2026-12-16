# ZEDDECK — v1.0 MVP Specification

> Core user flow, desktop features, supported vs. deferred scope boundaries, and acceptance criteria for **ZedDeck v1.0** targeting the **PLDT ZTE F670L** router on **Windows, macOS, and Linux**.

---

## 1. Core User Flow

1. **Launch & Connect:**
   - User opens ZedDeck and sees a focused 2-column **Connect to your router** screen pre-filled with `https://192.168.1.1` and `admin`. Even the same router model (ZTE F670L) can live on non-default private subnets (e.g., `192.168.100.1`, `192.168.0.1`, `10.0.0.1` behind mesh or cascaded routers), so the gateway URL is editable while remaining strictly scoped to RFC1918 private IPv4 ranges + `127.0.0.1`. Paired with a top-right Dark/Light theme switcher and local-first privacy summary.
   - Optional checkbox: **Save credentials** in the native OS keychain (**Windows Credential Manager**, **macOS Keychain**, or **Linux Keyring**).
   - If saved credentials already exist, ZedDeck presents a dedicated **Saved router profile** banner with 1-click **Quick Connect** (and **Forget**) without ever exposing the password to the WebView, while manual login uses **Sign in to Router**.
2. **Overview Dashboard (`Overview` view):**
   - Four click-through summary cards: **Total Connected**, **5 GHz Clients**, **2.4 GHz Clients**, and **Wired LAN** (`font-mono tabular-nums`).
   - **Router Info & Active Wireless:** model (`ZTE F670L`), gateway IP, uptime, hardware/firmware versions, CPU/memory load meters, and broadcasting SSIDs.
   - **WAN / Internet Uplink & Ethernet Ports (`LAN1`–`LAN4`):** primary uplink online status, IPv4/IPv6 with 1-click Copy, Gateway, DNS servers, WAN uptime, collapsible secondary ISP interfaces (e.g. VoIP/IPTV), and per-port link speed + cumulative RX/TX byte counters.
   - Restrained **Router Power** strip with **Reboot Router** (confirmation modal), while live gateway status (`StatusPill`), ticking `Updated …` timestamp, `Auto` polling (`15s`), and zero-CLS `Refresh` live in the unified Sidebar **`GatewaySyncDock`**.
3. **Connected Devices (`Devices` view):**
   - Searchable, filterable table merging all connected Wi-Fi (`2.4G` / `5G`) and wired (`LAN`) clients with quiet monochrome band badges, SSID/LAN port info, and Wi-Fi signal strength (`RSSI`).
   - Columns: **Device** (inline editable local nickname + router hostname; `"Unknown Device"` indicates a client whose DHCP lease did not report a hostname—distinct from **Unknown-Device Alerts**), **Interface**, **IP Address** (1-click Copy), **MAC Address** (1-click Copy), and **Access** (`Blocked` badge + bordered **Block / Unblock** actions supporting both immediate **Wi-Fi Blacklist** and **Scheduled Blocking**).
   - **Local Device Nicknames:** Users assign friendly labels (e.g. `"Living Room TV"`) keyed by MAC address and persisted locally.
4. **Wi-Fi Controls (`Wi-Fi` view — 3 tabs):**
   - **Networks:** Dedicated **2.4 GHz** and **5 GHz** cards (with collapsible secondary SSID slots and Band Steering note) to view/edit SSID, WPA2/WPA3 passphrase (verified `getEncode`/`setEncode` AES-256-CBC + RSA-2048 crypto, show/hide, copy), **Enable Network**, and **Hide SSID**, backed by dual client + Rust validation, a redacted diff confirmation modal, and a **100% local offline Wi-Fi QR Code** modal with PNG download.
   - **Radio & Advanced:** Master 2.4 GHz & 5 GHz **Radio Power** toggles (with disconnect confirmation), **WLAN Band Steering**, **Isolate All SSID (AP Isolation)**, **WPS**, and **Automatic Channel Scan**.
   - **Nearby Scan:** On-demand surrounding 2.4 GHz / 5 GHz Wi-Fi RF analyzer sorted by RSSI.
5. **Access Control (`Access Control` view — 2 tabs):**
   - **Wi-Fi MAC Filter (`wlanAdvanced`):** Per-SSID segmented `No Filter` / `Black List` / `White List` policies (with lockout confirmation before enabling `White List`) plus searchable MAC filter rules and dual-band (`2.4G + 5G`) creation.
   - **Scheduled Blocking (`parentCtrl`):** Create, edit, toggle, and delete MAC-based internet blocking rules (`firewall_parentctrl_lua.lua`) 24/7 or on custom day/time schedules with connected-device quick-picker and self-lockout guardrails.
6. **System & Preferences (`System` view):**
   - **Router Hardware:** model, gateway, uptime, hardware/firmware, and masked-by-default serial reveal/copy.
   - **Session & Saved Credentials:** OS-aware **Forget Saved Credentials** and clean **Disconnect** (logs out of router).
   - **Admin Account Security:** Guided **Change Admin Password** (`accountMgr`) with verified AES-256-CBC + RSA-2048 encryption and automatic OS keychain sync.
   - **Desktop Preferences:** **Appearance** (`Dark` / `Light` theme toggle), **Minimize to System Tray** (with live connected-device tray status), **Unknown-Device Alerts** (baselines all connected MACs on first load or after reset and alerts via a dismissible top-of-`<main>` banner—plus best-effort WebView `Notification` when permitted—only when a brand-new MAC joins on a subsequent poll; distinct from `"Unknown Device"` rows caused by missing DHCP hostnames, with true native OS toast notifications planned via `tauri-plugin-notification` in v1.1), and **Reset known devices**.
   - **Power Control:** Isolated **Reboot Router** action with confirmation dialog (supported on superadmin accounts; graceful privilege message on standard `admin`).

---

## 2. Supported vs. Deferred Scope Boundaries

### Supported in v1.0

- **Overview & WAN/LAN Telemetry:** Live device counts, router uptime/CPU/memory, WAN IPv4/IPv6/Gateway/DNS/uptime, and `LAN1`–`LAN4` link speed & RX/TX counters
- **Connected Devices:** Wi-Fi/LAN monitoring, debounced search, band filter, Copy IP/MAC, local nicknames, and unified quick Block/Unblock
- **Wi-Fi Management:** SSID, WPA2/WPA3 password with verified encryption, Enable/Hide SSID, **100% Local Offline Wi-Fi QR Code** (+ PNG export), **2.4G/5G Radio Power**, **Band Steering**, **AP Isolation**, **WPS**, **Auto Channel Scan**, and **Nearby Wi-Fi Scanner**
- **Access Control:** Per-SSID **WLAN MAC Filtering** (`No Filter` / `Black List` / `White List` + rules) and **Scheduled Parental Controls** (24/7 or custom schedules)
- **Router Admin & System:** **Admin Account Password Change** (`accountMgr` with OS keychain sync), auto-relogin on timeout, clean logout on exit, and **Reboot Router** (superadmin accounts)
- **Desktop Utility & Craft:** **Dark & Light Mode** (persisted locally with zero-FOUC boot), **Cross-Platform System Tray** with live connected-device count & minimize-to-tray, **Unknown-Device Alerts**, and **Cross-Platform OS Keychain** (Windows, macOS, Linux)

### Deferred — Intentionally Excluded for Safety (v1.x)

- **ISP WAN / PON / TR-069 / VoIP configuration** — mutating ISP provisioning is excluded to prevent accidental loss of ISP fiber provisioning or voice service (read-only WAN status telemetry is supported).

### Deferred — Planned for Later Releases

- **Native OS Toast Notifications (`tauri-plugin-notification`)** for Unknown-Device Alerts (since WebView2 often blocks the Web `Notification` API)
- **Privacy-First Opt-In Desktop Auto-Updates** (`tauri-plugin-updater` + `tauri-plugin-process` + minisign-signed GitHub Releases `latest.json`, strictly user-triggered or opt-in)
- **Port Forwarding, DMZ & Firewall rule editor**
- **DHCP static leases / LAN reservations**
- **Multi-router adapters** beyond ZTE F670L (`v1.0` ships `ZteF670lAdapter`, while `RouterAdapter` isolates all protocol logic so v1.2 ZTE / Huawei / FiberHome adapters plug in without frontend changes)

---

## 3. v1.0 Acceptance Criteria

1. Connects cleanly to a live **PLDT ZTE F670L** at `https://192.168.1.1` (or custom RFC1918 private subnets such as `192.168.100.1`, `192.168.0.1`, `10.0.0.1`) with zero browser certificate warnings, zero CORS errors, and strict RFC1918 + `.no_proxy()` LAN scoping.
2. Accurately lists active Wi-Fi (`2.4G` / `5G`) and wired (`LAN`) devices with IP, MAC, RSSI, and hostname, supporting instant search, band filtering, local nicknames, 1-click Copy IP/MAC, and unified Block/Unblock.
3. Updating a 2.4 GHz or 5 GHz SSID/password decodes and re-encodes `KeyPassphrase` with verified firmware crypto, validates inputs, prompts for confirmation, applies cleanly, generates local offline QR codes, and handles temporary Wi-Fi reconnection gracefully.
4. Managing WLAN MAC Filter policies/rules and Scheduled Parental Controls validates MAC addresses and schedules on both client and Rust, warns against whitelist/self-lockout, and syncs cleanly with the router.
5. Admin password changes encrypt credentials with verified firmware crypto and keep saved OS keychain entries in sync; **Reboot Router** works cleanly on superadmin accounts (and fails gracefully on standard `admin`); **Disconnect** / app close logs out cleanly so the browser panel isn't left locked.
6. Saved credentials use the native OS keychain (**Windows Credential Manager**, **macOS Keychain**, or **Linux Secret Service**) exclusively—zero plaintext passwords on disk, in WebView storage, or in logs, enforced under a strict local-only Tauri v2 CSP.
7. Renders cleanly in both **Dark** and **Light** modes across all 6 views down to `900 × 620` with WCAG AA contrast, neutral focus rings, persistent footer, and graceful error handling (wrong password, unreachable router, single-session conflict, idle `SessionTimeout` auto-relogin).
