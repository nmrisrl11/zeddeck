<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/cover-dark.webp" />
    <source media="(prefers-color-scheme: light)" srcset="docs/assets/cover-light.webp" />
    <img alt="ZedDeck — Your router, without the 2008 web panel." src="docs/assets/cover-dark.webp" width="100%" />
  </picture>
</p>

# ZedDeck

**Your router, without the 2008 web panel.**

An open-source, 100% local cross-platform desktop control center for **ZTE Lua/XML (`V9+`)** fiber routers (built for **ZTE F670L** on PLDT & multi-ISP firmware plus sibling `F670`/`F680`/`F6600P`/`F6605P` models)—powered by **Tauri v2 (Rust)**, **React 19**, **TypeScript 6**, **Tailwind CSS v4**, and **shadcn/ui (Radix UI)**.

[![License: MIT](https://img.shields.io/badge/License-MIT-10b981.svg)](LICENSE)
[![Tauri v2](https://img.shields.io/badge/Tauri-v2-24c8db.svg)](https://v2.tauri.app/)
[![React 19](https://img.shields.io/badge/React-19-38bdf8.svg)](https://react.dev/)
[![Rust 2024](https://img.shields.io/badge/Rust-2024-f59e0b.svg)](https://www.rust-lang.org/)

---

## About

Checking who is connected to your home network, blocking a device, or updating your Wi-Fi password shouldn't require opening a browser, clicking past a self-signed certificate warning on `https://192.168.1.1`, re-entering admin credentials every time, and digging through a cramped legacy router web panel.

**ZedDeck** replaces that workflow with a fast, lightweight native desktop console for **Windows, macOS, and Linux** that talks directly to your router over your local network:

- **Zero cloud backends** — no remote servers, no user accounts, no phoning home.
- **Zero telemetry** — no analytics, crash uploads, or background tracking.
- **Cross-platform native OS security** — optional saved passwords live exclusively in **Windows Credential Manager**, **macOS Keychain**, or **Linux Secret Service** via Cargo target-specific `keyring` features and are never exposed to the WebView, enforced under a strict local-only Tauri v2 CSP.
- **Calm Dark & Light console themes** — neutral Carbon/Zinc dark mode by default with full crisp Light mode parity, persisted locally with zero flash on startup and synced across Login, TopBar, and System preferences.
- **Multi-router adapter registry & capability-aware UI** — `v1.2.0` ships a non-destructive `probe_gateway()` adapter registry (`adapters/registry.rs`), 16-flag `RouterCapabilities` gating, and a generalized **ZTE Lua/XML (`V9+`)** multi-ISP adapter (`zte_lua_v9`), while isolating protocol, crypto, and XML parsing so capture-gated `v1.2.x` **Huawei (`HG8145V5`/`EG8145V5`)** and **FiberHome (`HG6245D`/`AN5506`)** adapters plug in cleanly without frontend changes.

---

## Screenshots

|                                                                                                            Overview & Live Telemetry                                                                                                             |                                                                                              Connected Devices & DHCP                                                                                               |
| :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------: | :-----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------: |
| ![ZedDeck Overview dashboard showing TopBar Global Search and Notification Center, connected client KPIs, router hardware, CPU and memory sparklines, PON optical signal, WAN uplink, and Ethernet ports](docs/assets/screenshots/overview.webp) | ![ZedDeck Connected Devices workspace with Connected Devices and DHCP Static Leases tabs, band filters, CSV and JSON export, nicknames, Wake-on-LAN, and Recent Activity log](docs/assets/screenshots/devices.webp) |
|                                                                                                       **Wi-Fi Networks & Radio Controls**                                                                                                        |                                                                                      **Access Control (5-Tab Security Suite)**                                                                                      |
|                          ![ZedDeck Wi-Fi Networks view with 2.4 GHz and 5 GHz SSID cards, Radio and Advanced / Nearby Scan tabs, client isolation, max clients, and offline QR code](docs/assets/screenshots/wifi.webp)                          |   ![ZedDeck Access Control workspace showing the single-row 5-tab bar (MAC Filter, Schedules, Port Forwarding, URL Filter, Security), per-SSID policies, and rules](docs/assets/screenshots/access-control.webp)    |
|                                                                                                    **System, Notifications & Admin Controls**                                                                                                    |                                                                                           **Local & Router Diagnostics**                                                                                            |
|     ![ZedDeck System General view showing the 4-tab System bar, router hardware details, detected ZTE Lua/XML V9+ adapter, session credentials, Desktop Preferences, and Notifications and Sound card](docs/assets/screenshots/system.webp)      |       ![ZedDeck System Diagnostics view showing the 4-tab System bar, This PC vs Router probe source toggle, and a completed local Ping probe with copyable output](docs/assets/screenshots/diagnostics.webp)       |

---

## Features

- **Fast Local Connection, Multi-ISP Portal Support, Multi-Router Profiles & Session Management**
  - Direct Rust HTTP/HTTPS client with non-destructive `probe_gateway()` auto-detection (zero credentials sent), SHA-256 challenge-response authentication (`login_token` + `_sessionTOKEN` rotation), auto-detected `commConf`/RSA encryption (preserving PLDT encrypted defaults), and **3-layer login portal resolution** (explicit validated **Advanced → Login Portal Path** override → data-driven ISP portal table such as `adminpldt` → `/PLDTadminLogin` with `404` fallback → `/` root default).
  - Strict **RFC1918 private-LAN validation** (`192.168.0.0/16`, `10.0.0.0/8`, `172.16.0.0/12`, `127.0.0.1`) supporting custom private gateway subnets (e.g., `192.168.100.1`, `192.168.0.1`, `10.0.0.1` behind mesh or cascaded routers), with `.no_proxy()` proxy bypass and off-LAN redirects disabled before accepting the router's self-signed TLS certificate.
  - 2-column desktop Connect screen with a hardware-console LAN schematic, bare private-IP URL normalization, collapsed **Advanced → Login Portal Path** override, and **Multi-Router Saved Profiles** (storing non-sensitive `loginPath` & detected `adapterId` for home, office, and family gateways) with 1-click **Quick Connect**, rename, and forget—backed exclusively by your native OS keychain.
  - Actionable error guidance for wrong credentials, unreachable gateway, unsupported gateway families (`UnsupportedRouter`), firmware-omitted features (`UnsupportedFeature`), or ZTE's single-admin-session lock.
  - Automatic session re-authentication on idle `SessionTimeout` and bounded best-effort logout on Disconnect or app close.
- **Overview Dashboard, Live Sparklines & WAN/LAN Telemetry**
  - Four click-through metric cards (**Total Connected**, **5 GHz**, **2.4 GHz**, **Wired LAN**) with `font-mono tabular-nums` counters.
  - Router hardware summary (model, gateway, uptime, firmware/hardware versions, active wireless SSIDs) with CPU/memory load meters and **rolling local SVG sparklines**.
  - Live **WAN / Internet Uplink** telemetry (Online/Offline status, IPv4/IPv6 with 1-click Copy, Gateway, DNS servers, WAN uptime, optional **WAN Outage Alerts**), read-only **Fiber / PON Optical Signal Health** (Rx/Tx optical power in dBm with Optimal/Marginal/Weak classification, ONT temperature, supply voltage, bias current, GPON `O5 Operation` state, ONU ID, PON uptime, and LOS warning on superadmin `adminpldt`), **Ethernet Ports (`LAN1`–`LAN4`)** link speed, duplex, and RX/TX byte counters, plus live local **LAN & Wi-Fi RX/TX throughput sparklines**.
  - Visibility-aware configurable auto-refresh (`10s` / `15s` / `30s` / `60s`), ticking `Updated …` readout, and throttled zero-CLS manual refresh consolidated in the Sidebar `GatewaySyncDock` alongside the live gateway `StatusPill`.
- **Connected Devices, DHCP Static Leases, Rich Inspection, Wake-on-LAN & Activity Log**
  - Real-time table merging wireless (`2.4G` / `5G`) and wired (`LAN`) clients with quiet monochrome band badges, SSID / LAN port info, and Wi-Fi signal strength (`RSSI`).
  - Instant debounced local search (`/` shortcut; `Ctrl/Cmd+K` opens Global Search) across custom nickname, router hostname, IP address, and MAC address, segmented band filters (`All`, `5G`, `2.4G`, `LAN`), and **CSV / JSON inventory export** (RFC-4180 escaped with formula-injection neutralization).
  - **Device Details Dialog:** Inspect full router-reported client metrics (IPv4/IPv6/MAC copy, RSSI, SNR, noise, Wi-Fi mode, channel width, MCS, TX/RX link rates, connect/link time, cumulative RX/TX bytes & packets), reserve a static LAN IP in 1 click (**Reserve IP**), trigger local **Wake-on-LAN** magic packets (`UDP :9`), and quick **Block / Unblock**.
  - **DHCP & Static Leases (`lanMgrIpv4`):** Compact read-only **DHCP Pool & LAN DNS** summary (pool range, subnet, lease duration, DNS servers) paired with a searchable **Static Leases** table to add, edit, and delete MAC-to-IP reservations with connected-device quick-picker and duplicate conflict warnings.
  - **Local Device Nicknames**, collapsible **Device Activity Log** (recent join/leave/IP-change events stored locally), and unified **Block / Unblock** supporting both immediate **Wi-Fi Blacklist** and **Scheduled Internet Blocking**.
- **Wi-Fi Controls, Manual RF / Radio / Schedule / Band Steering Tuning, Nearby Scan & Offline QR**
  - **Networks:** Dedicated **2.4 GHz** and **5 GHz** network cards (with collapsible secondary SSID slots and Band Steering hint), SSID (`1–32` UTF-8 bytes) & WPA2/WPA3 passphrase (`8–63` ASCII) editing with verified `getEncode`/`setEncode` AES-256-CBC + RSA-2048 cryptography, per-SSID **Client Isolation (VAP Isolation)** & **Max Clients (`1–64`)**, redacted before/after confirmation diff, and **100% local offline Wi-Fi QR Code** modal with PNG download.
  - **Radio & Advanced:** Master **2.4 GHz & 5 GHz Radio Power** switches (with disconnect confirmation), per-band **Manual Wi-Fi RF Channel (Auto + 5 GHz Skip DFS or fixed channel), Channel Width (`Auto`/`20MHz`/`40MHz`/`80MHz`) & TX Power (`20%`–`100%`)** controls with reconnect confirmation, **Wi-Fi Radio Sleep Schedule** (24-hour Radix `Select` pickers supporting overnight windows), **WLAN Band Steering** with **Load Balancing & 2.4G/5G RSSI Threshold Tuning (`-95` to `-30` dBm)**, **Isolate All SSID (AP Isolation)**, **WPS** toggle, and **Automatic Channel Scan**.
  - **Nearby Scan:** On-demand surrounding **2.4 GHz** and **5 GHz** Wi-Fi RF analyzer sorted by RSSI with SSID, BSSID, channel, signal quality, and security mode.
- **Access Control & Security (WLAN MAC Filtering, Scheduled Blocking, Port Forwarding, URL Filter, Firewall / DMZ / UPnP / DDNS)**
  - **Wi-Fi MAC Filter (`wlanAdvanced`):** Per-SSID `No Filter` / `Black List` / `White List` policies (with lockout warning before enabling `White List`), searchable MAC filter rules, automatic uppercase `AA:BB:CC:DD:EE:FF` MAC formatting & live validation, and dual-band (`2.4G + 5G`) rule creation.
  - **Scheduled Blocking (`parentCtrl`):** Create, edit, toggle, and delete MAC-based internet blocking rules (`firewall_parentctrl_lua.lua`) 24/7 or on custom days and 24-hour schedules with self-lockout guardrails.
  - **Port Forwarding (`portForwarding`, `adminpldt` superadmin):** Create, edit, toggle, and delete LAN port-mapping rules (`firewall_portforwarding_lua.lua`) with TCP/UDP/Both protocol filters, RFC1918 LAN IP validation, external port overlap conflict warnings, connected-device quick-picker, optional remote host bounds, and automatic WAN CGNAT (`100.64.0.0/10`) caution notice (handled gracefully with a calm privilege notice on standard `admin` accounts).
  - **Security & UPnP (`firewall` / `dmz` / `upnp` / `ddns`, `adminpldt` superadmin):** Manage **Firewall Level (`Low`/`Medium`/`High`) & Anti-DoS** (with confirmation before disabling or lowering protection), **DMZ Host** (strict RFC1918 LAN IP + connected-device quick-picker + exposure warning & confirmation), **UPnP IGD** (enable, advertisement period & TTL), and **Dynamic DNS (DDNS)** (provider picker, status badge, write-only `setEncode`-encrypted password)—all gracefully gated on standard `admin` accounts.
  - **URL Filter (`filterCriteria`, `adminpldt` superadmin):** Segmented `Disabled` / `Black List` / `White List` policy control (with confirmation before enabling `White List`), debounced searchable URL rules table, Add/Edit/Delete dialogs, and calm privilege notice on standard `admin` accounts.
- **System, Local & Router Diagnostics, Router Logs, Privacy-First Updates & Local Backup**
  - **General:** Router hardware/firmware details with detected adapter label and masked-by-default serial reveal & copy, **Multi-Router Saved Profiles** management (with `loginPath` badges & editor), **Change Router Admin Password** (`accountMgr` with verified AES/RSA crypto & OS keychain sync), **Desktop Preferences** (**Dark & Light Appearance**, **Auto-Refresh Interval**, **Launch at OS Login** starting `--minimized` to tray, **Minimize to System Tray**), **Notifications & Sound** (monochrome TopBar **Notification Center** dropdown with live nickname-aware reactive descriptions, capability-aware category toggles, **Native OS Toast Notifications**, and pure Web Audio **Synthetic Notification Sounds** in `Console` / `Soft` / `Crisp` styles with zero audio files), clean **Disconnect**, and **Reboot Router**.
  - **Diagnostics:** Segmented **Probe Source** switch between **This PC** (read-only local host **Gateway Latency**, **Ping**, **DNS Lookup**, and **Traceroute** executed directly from Rust with zero shell invocation, strict target sanitization, and cooldown throttling) and **Router** (dynamic connected router model executing **Ping** and **Traceroute** via `networkDiag` with bounded polling, 16 KB cap, and calm capability/privilege notices).
  - **Logs (`logMgr`, superadmin):** Bounded, sanitized router system log viewer with debounced search, severity/keyword filtering, 1-click Copy, and `.log` download (calm capability/privilege notice when unavailable).
  - **Updates & Backup:** Privacy-first **Check for updates** (`tauri-plugin-updater` + minisign verification against GitHub Releases, strictly user-triggered or explicit opt-in—default OFF), plus schema-validated **Local JSON Backup Export & Import** for nicknames, known MACs, theme, and preferences (including notification & sound settings; never includes router passwords or tokens).
  - **Capability-Aware Global Search (`Ctrl/Cmd+K`) & Keyboard Shortcuts:** Instant in-app command palette (`Ctrl/Cmd+K`) searching live connected devices (nickname, hostname, IPv4/IPv6, MAC), live Wi-Fi SSIDs, available views & sub-tabs (automatically omitting sections unsupported by the connected router's `RouterCapabilities`), and 6 safe quick actions; `/` focuses a local search input or falls back to Global Search; `Ctrl/Cmd+R` refreshes router state; `1`–`5` switch views when no input or dialog is active.

---

## Supported vs. Deferred Controls

### Supported (`v1.2.0`)

> **Release Note:** **`v1.2.0`** introduces ZedDeck's **Multi-ISP & Multi-Router Foundation**: non-destructive `probe_gateway()` auto-detection (`adapters/registry.rs`), **16-flag `RouterCapabilities`** gating with runtime `unsupportedFeature` degradation, **3-layer login portal resolution** with a collapsed Connect **Advanced → Login Portal Path** override (persisted per profile), a generalized **ZTE Lua/XML (`V9+`)** adapter supporting multi-ISP `F670L` and sibling `F670`/`F680`/`F6600P`/`F6605P` builds, **capability-aware Global Search**, and **nickname-aware live/reactive notifications & native OS toasts**—on top of the complete `v1.1.0` Group 1 + Group 2 control suite (prebuilt cross-platform installers at [GitHub Releases](https://github.com/nmrisrl11/zeddeck/releases/latest)).

- **Multi-ISP & Multi-Router Foundation (`v1.2.0`):** Non-destructive `probe_gateway()` adapter auto-detection (RFC1918 + `.no_proxy()` + `Policy::none()`, zero credentials), `RouterCapabilities` gating + runtime `unsupportedFeature` fallback across all views and Global Search, 3-layer login portal path resolution (explicit `loginPath` override → ISP portal map w/ `404` fallback → `/`), HTTP/HTTPS tolerance, shell `commConf`/RSA auto-detection (preserving PLDT encrypted defaults), and generalized ZTE Lua/XML (`V9+`) support across PLDT & non-PLDT `F670L` plus sibling `F670`/`F680`/`F6600P`/`F6605P` ONTs
- **Overview & Telemetry:** Live device counts, router uptime/CPU/memory with local sparklines, WAN IPv4/IPv6/Gateway/DNS/uptime + WAN Outage Alerts, `LAN1`–`LAN4` link speeds & RX/TX counters, and live local LAN/Wi-Fi RX/TX throughput sparklines (`v1.0.0`); plus read-only **Fiber / PON Optical Signal Health** (`optical_info_lua.lua`, Rx/Tx dBm, temp, voltage, bias current, GPON state, ONU ID, PON uptime, LOS warning — `v1.1.0`)
- **Connected Devices & DHCP:** Live Wi-Fi (`2.4G` / `5G`) and wired (`LAN`) clients, local search (`/`), band filters, CSV/JSON export, rich **Device Details** inspection dialog, **Wake-on-LAN** magic packets, local **Device Activity Log**, local nicknames, and unified quick Block/Unblock (`v1.0.0`); plus **DHCP Pool/DNS & Static Leases** (`lanMgrIpv4`) with 1-click **Reserve IP** (`v1.1.0`)
- **Wi-Fi Management:** SSID, WPA2/WPA3 password (`getEncode`/`setEncode` crypto), Enable/Hide SSID, per-SSID **Client Isolation & Max Clients (`1–64`)**, 100% local offline **Wi-Fi QR Code** + PNG export, **2.4G/5G Radio Power**, **Wi-Fi Radio Sleep Schedule**, **Band Steering + RSSI/Load-Balance Tuning**, **AP Isolation**, **WPS**, **Auto Channel Scan**, and **Surrounding Wi-Fi Analyzer** (`v1.0.0`); plus **Manual Wi-Fi RF Channel / Channel Width / TX Power** (incl. Auto & 5 GHz Skip DFS — `v1.1.0`)
- **Access Control & Security:** Per-SSID **WLAN MAC Filtering** (`No Filter` / `Black List` / `White List` + rules), **Scheduled Parental Controls** (24/7 or custom days & hours), and **Port Forwarding** (`firewall_portforwarding_lua.lua` with CGNAT caution & port conflict checks) (`v1.0.0`); plus **URL Filtering** (`filterCriteria` blacklist/whitelist + rules) and **Security & UPnP** (**Firewall Level / Anti-DoS**, **DMZ Host**, **UPnP IGD**, and **Dynamic DNS (DDNS)** with encrypted write-only password — `v1.1.0`)
- **Router Admin, Diagnostics, Logs & System:** 3-layer login portal resolution (including automatic `/PLDTadminLogin` for `adminpldt` & custom `loginPath` overrides), **Multi-Router Saved Profiles**, **Admin Account Password Change** (`accountMgr` with automatic OS keychain sync), masked serial reveal, **Local Host Diagnostics** (Gateway Latency, Ping, DNS, Traceroute), **Local JSON Backup Export/Import**, auto-relogin on timeout, best-effort logout on exit, and **Router Reboot** (`v1.0.0`); plus **Router-Side Ping / Traceroute (`networkDiag`)** and **Router System Logs (`logMgr`)** (`v1.1.0`)
- **Desktop Utility Features:** **Dark & Light console themes**, **Capability-Aware Global Search (`Ctrl/Cmd+K`)**, monochrome TopBar **Notification Center Dropdown** with **nickname-aware live/reactive descriptions** (`v1.2.0`) & **Synthetic Web Audio Notification Sounds** (`v1.1.0`), cross-platform **OS Keychain** (Windows/macOS/Linux), **System Tray** with live connected-device count & **Launch at OS Login (`--minimized`)**, **Native OS Toast Notifications** (`tauri-plugin-notification`), **Configurable Auto-Refresh**, **Keyboard Shortcuts**, and **Privacy-First User-Triggered / Opt-In Signed Updates** (`tauri-plugin-updater` + core `app.request_restart()`)

### Deferred — Intentionally Excluded for Safety

- **ISP WAN / PON / VLAN / Bridge / TR-069 / VoIP Mutations, Firmware Flashing, Factory Reset & Telnet/SSH Exploits:** Excluded to prevent loss of fiber internet/voice service or hardware damage (read-only WAN status shipped in `v1.0.0`; read-only Fiber / PON optical signal telemetry shipped in `v1.1.0`).

### Deferred — Planned for Post-v1.2.0 Releases ([docs/roadmap.md](docs/roadmap.md))

- **Capture-Gated Vendor Adapters (`v1.2.x`):** **Huawei EchoLife / OptiXstar (`HG8145V5` / `EG8145V5`)** and **FiberHome GPON (`HG6245D` / `AN5506`)** plug into the `v1.2.0` `adapters/registry.rs` & `RouterCapabilities` architecture once verified anonymized captures are collected (see [CONTRIBUTING.md](CONTRIBUTING.md) and [docs/multi-router-v1.2.md](docs/multi-router-v1.2.md); hard 3-family GPON cap).
- **OS Code Signing & Notarization (`v2.0`):** Windows Authenticode and macOS Apple Developer signing/notarization on top of v1.x's minisign-verified updater pipeline.

---

## Download & Verification

Prebuilt desktop installers for **Windows (x64)**, **macOS (Apple Silicon & Intel)**, and **Linux (x64)** are published on [GitHub Releases](https://github.com/nmrisrl11/zeddeck/releases/latest):

- **Windows:** Download the **`.msi`** installer (recommended) or the NSIS `.exe` setup binary.
- **macOS:** Download the Apple Silicon (`aarch64`) or Intel (`x64`) `.dmg` disk image.
- **Linux:** Download the `.deb` package or portable `.AppImage`.

### Unsigned Open-Source Builds

ZedDeck v1.x is 100% open-source and compiled directly in GitHub Actions from this public repository, without paid commercial EV code-signing certificates yet (see [docs/roadmap.md](docs/roadmap.md#phase-3--os-code-signing-notarization--ecosystem-polish-v20)):

- **Windows SmartScreen:** If Windows Defender SmartScreen shows _"Windows protected your PC / Unknown publisher"_, click **More info** → **Run anyway** (the `.msi` installer generally triggers fewer heuristic prompts than NSIS `.exe` stubs).
- **macOS Gatekeeper:** On first launch, if macOS reports the app is from an unidentified developer, open **System Settings → Privacy & Security** and click **Open Anyway**.

### SHA-256 Checksums & VirusTotal Reports

Every release attaches a `SHA256SUMS.txt` manifest and (when `VIRUSTOTAL_API_KEY` is configured) automated **VirusTotal v3** scan permalinks directly in the release notes so you can verify downloads before installing:

```powershell
# Windows (PowerShell) — compare output against SHA256SUMS.txt
Get-FileHash .\ZedDeck_*_x64_en-US.msi -Algorithm SHA256
```

```bash
# macOS — compare output against SHA256SUMS.txt
shasum -a 256 ZedDeck_*.dmg

# Linux — verify directly against SHA256SUMS.txt
sha256sum -c SHA256SUMS.txt --ignore-missing
```

---

## Tech Stack & Tools

| Layer              | Technology / Tool                                                                                                                                                                                                                                 |
| :----------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Desktop Core**   | [Tauri v2](https://v2.tauri.app/) (`2.13.x`, `tray-icon`, Rust-only `opener` / `notification` / `autostart` / `updater` plugins), Rust (`edition = "2024"`)                                                                                       |
| **Rust Crates**    | `reqwest` (`rustls-tls`, `cookies`), `quick-xml`, `sha2`, `hex`, `aes`, `cbc`, `rsa`, `rand`, `base64`, `keyring`, `tokio` (`net`, `process`, `sync`, `time`), `thiserror`, `url`                                                                 |
| **Frontend**       | [React 19](https://react.dev/), [Vite 8](https://vite.dev/), [TypeScript 6](https://www.typescriptlang.org/), [Zustand 5](https://zustand.docs.pmnd.rs/), `cmdk`, `qrcode`                                                                        |
| **UI & Styling**   | [Tailwind CSS v4](https://tailwindcss.com/), [shadcn/ui](https://ui.shadcn.com/) (Radix UI), [Lucide Icons](https://lucide.dev/)                                                                                                                  |
| **DX, Tests & CI** | [pnpm](https://pnpm.io/), [OXC](https://oxc.rs/) (`oxlint`, `oxfmt`), `tailwind-lint`, [Vitest](https://vitest.dev/), [Playwright](https://playwright.dev/), [Lefthook](https://lefthook.dev/), `cargo clippy`, parallel cached GitHub Actions CI |

---

## Architecture Overview

```text
React 19 + shadcn/ui Frontend (WebView)
  └── Typed IPC Bridge (src/lib/tauri-api.ts)
        │  Tauri invoke() JSON
Rust Backend (src-tauri/)
  ├── AppState, Multi-Profile Store (profiles.json) & System Tray (state.rs, tray.rs)
  ├── 61 Tauri IPC Commands & Exit Logout / --minimized Hook (commands.rs, lib.rs)
  ├── RFC1918 TLS Guard, Validators & OS Keychain Wrapper (security.rs)
  ├── Native Notifications, Opt-In Minisign Updater, WoL & Shell-Free Diagnostics
  ├── Adapter Registry (adapters/registry.rs: probe_gateway, create_adapter)
  └── RouterAdapter Trait (adapters/mod.rs — 49 methods, RouterCapabilities)
        └── ZteF670lAdapter (adapters/zte_f670l/ — zte_lua_v9 multi-ISP V9+)
              │  Direct LAN HTTP/HTTPS (RFC1918, default https://192.168.1.1)
Local ISP GPON ONT / ZTE Lua/XML V9+ Gateway
```

---

## Prerequisites & Local Development

### Prerequisites

- **Node.js** `24+` & **pnpm** `12+`
- **Rust** toolchain (`rustc` / `cargo` supporting Rust edition 2024)
- **Windows:** [Microsoft C++ Build Tools](https://visualstudio.microsoft.com/visual-cpp-build-tools/) (_Desktop development with C++_) and WebView2 (pre-installed on Windows 10/11)
- **macOS:** Xcode Command Line Tools (`xcode-select --install`)
- **Linux (Debian/Ubuntu):** `build-essential`, `libgtk-3-dev`, `libwebkit2gtk-4.1-dev`, `libayatana-appindicator3-dev`, `librsvg2-dev`, `libssl-dev`, `libsecret-1-dev`, `libxdo-dev`, `pkg-config`

### Setup & Run

```bash
# Install frontend dependencies
pnpm install

# Launch the native Tauri desktop app in development mode
pnpm tauri dev
```

> **Windows PowerShell tip:** If PowerShell execution policy blocks `.ps1` shims, invoke `pnpm.cmd` instead of `pnpm` (e.g. `pnpm.cmd tauri dev`).
>
> **Offline UI development:** Running `pnpm dev` or `pnpm tauri dev` includes a dev-only **Dev Simulator** (`Ctrl+Shift+D` on the Connect screen, strictly hidden during real live router sessions, sandboxed from live `localStorage`, and stripped from production builds) for previewing all views and mock IPC flows without a live router (see [CONTRIBUTING.md](CONTRIBUTING.md#offline-ui-development-dev-simulator)).

### Verification & Testing Commands

```bash
# Frontend quality & build
pnpm typecheck
pnpm lint:all
pnpm format:check
pnpm build

# Frontend unit tests & coverage (Vitest + V8)
pnpm test
pnpm test:coverage

# Frontend E2E tests (Playwright Chromium; first run: `pnpm exec playwright install chromium`)
pnpm test:e2e

# Rust backend checks (inside src-tauri/)
cd src-tauri
cargo fmt --check
cargo check
cargo test
cargo clippy --all-targets -- -D warnings
```

### Git Hooks, CI & Release Workflows

- **Lefthook (`lefthook.yml`):** Installed automatically via `pnpm install` (`prepare` script). Runs parallel `pre-commit` checks (`oxlint`, `tailwind-lint`, `oxfmt`, `rustfmt` on staged files) and parallel `pre-push` checks (`pnpm typecheck`, `pnpm test`, `cargo test`, `cargo clippy`). Bypass once if needed with `LEFTHOOK=0 git commit ...` (or `--no-verify`).
- **GitHub Actions CI (`.github/workflows/ci.yml`):** Runs 5 parallel cached job groups (`frontend-quality`, `frontend-unit`, `frontend-build`, `frontend-e2e`, and 3-OS `rust-core` matrix across `windows-latest`, `macos-latest`, and `ubuntu-latest`) with pnpm store, Playwright Chromium, and Cargo (`swatinem/rust-cache`) caching, gated by a single `ci-pass` summary check.
- **GitHub Actions Release (`.github/workflows/release.yml`):** Triggered on `v*` tag pushes or manual `workflow_dispatch`. Runs frontend + Rust verification gates first, creates a draft GitHub Release with auto-generated release notes, builds cross-platform bundles via `tauri-apps/tauri-action` for **Windows x64** (branded WiX `.msi` & NSIS `.exe` installers using `src-tauri/icons/windows/*.bmp`), **macOS Apple Silicon & Intel** (`.dmg` + signed `.app.tar.gz` updater bundles via `--bundles dmg,app`), and **Linux x64** (`.deb` & `.AppImage`) with minisign-signed updater artifacts and `latest.json` across Windows, macOS, and Linux when `TAURI_SIGNING_PRIVATE_KEY` (and `ZEDDECK_UPDATER_PUBKEY`) secrets are configured, and finalizes the draft release with `SHA256SUMS.txt` checksums plus optional automated **VirusTotal v3** scan links (`VIRUSTOTAL_API_KEY`) in the release notes and job summary (see [docs/security.md](docs/security.md#51-minisign-updater-key-setup-backup--rotation)).

---

## Documentation

Full architecture, protocol, design, and security blueprints live in [`docs/`](docs/):

| Document                                                                           | Description                                                                                                                    |
| :--------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------- |
| [docs/brand.md](docs/brand.md)                                                     | Brand identity, product voice, microcopy, and open-source trademark guidelines                                                 |
| [docs/design-system.md](docs/design-system.md)                                     | Neutral Dark & Light console palette, semantic tokens, typography, and desktop craft rules                                     |
| [docs/architecture.md](docs/architecture.md)                                       | Tauri v2 two-layer architecture, `RouterAdapter` trait, IPC commands, and folder structure                                     |
| [docs/global-search-and-notifications.md](docs/global-search-and-notifications.md) | Global Search (`Ctrl/Cmd+K`) searchable registry, monochrome Notification Center dropdown, and Web Audio sound engine          |
| [docs/zte-protocol.md](docs/zte-protocol.md)                                       | Live-verified ZTE F670L HTTP/XML protocol, `getEncode`/`setEncode` crypto, and full control schemas                            |
| [docs/security.md](docs/security.md)                                               | Zero-cloud privacy guarantees, RFC1918 TLS scoping, cross-platform OS keychain, mutation guards, and minisign updater signing  |
| [docs/mvp.md](docs/mvp.md)                                                         | v1.0 MVP user flows, supported vs. deferred scope boundaries, and acceptance criteria                                          |
| [docs/implementation-plan.md](docs/implementation-plan.md)                         | Phased engineering checklist (Phases 0–8 shipped through `v1.2.0`; `v1.2.x` capture-gated adapters planned)                    |
| [docs/multi-router-v1.2.md](docs/multi-router-v1.2.md)                             | `v1.2.x` multi-ISP & multi-router adapter blueprint (3-family GPON cap, `RouterCapabilities`, 3-layer login portal path)       |
| [docs/roadmap.md](docs/roadmap.md)                                                 | Post-v1.2 roadmap (`v1.2.0` foundation shipped; `v1.2.x` capture-gated Huawei/FiberHome & `v2.0` OS code signing/notarization) |
| [docs/references.md](docs/references.md)                                           | Open-source ZTE protocol references, Tauri v2 patterns, and desktop UX inspirations                                            |

---

## Compatibility & Trademark Notice

- **Supported Routers (`v1.2.0`):** **ZTE Lua/XML (`V9+`)** family (`zte_lua_v9` via `adapters/registry.rs` + `ZteF670lAdapter`) — fixture-verified on **PLDT ZTE F670L** (`https://192.168.1.1`) and generalized for multi-ISP `F670L` (Converge, Globe, IndiHome, generic builds) and sibling `V9+` models (`F670`, `F680`, `F6600P`, `F6605P`) over HTTP or HTTPS RFC1918 private LAN subnets (e.g., `192.168.100.1`, `192.168.0.1`, `10.0.0.1`) with optional custom **Advanced → Login Portal Path** overrides and `RouterCapabilities` feature gating.
- **Planned Capture-Gated Families (`v1.2.x`):** **Huawei EchoLife / OptiXstar (`HG8145V5` / `EG8145V5`)** and **FiberHome GPON (`HG6245D` / `AN5506`)** will plug into the same `RouterAdapter` registry once verified anonymized captures are collected (see [CONTRIBUTING.md](CONTRIBUTING.md)).
- **Account Privileges:** Standard `admin` accounts support live device monitoring, WAN/LAN telemetry, Wi-Fi & radio/advanced controls (including manual RF channel/width/TX power), nearby Wi-Fi scanning, WLAN MAC filtering, Scheduled Blocking, local host diagnostics, and admin password changes; superadmin accounts (e.g., PLDT `adminpldt` automatically routed through `/PLDTadminLogin`, or ISP superadmin accounts via `/` or a custom `loginPath`) additionally unlock **Fiber / PON Optical Signal Telemetry**, **DHCP Pool & Static Leases**, **Port Forwarding**, **URL Filtering**, **Firewall Level / Anti-DoS, DMZ Host, UPnP IGD & Dynamic DNS (DDNS)**, **Router-Side Ping/Traceroute**, **Router System Logs**, and remote **Device Reboot** (unsupported firmware features and account-role limits are distinguished cleanly with calm notices).
- **Disclaimer:** ZedDeck is an independent, unofficial open-source project. It is **not affiliated with, endorsed by, or sponsored by ZTE Corporation, Huawei Technologies, FiberHome, or PLDT**. All product names and trademarks belong to their respective owners.

---

## Contributing

Contributions are welcome! Please read [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request to review our cross-platform development setup, verification gate, and strict local-only security invariants.

---

## License

Licensed under the [MIT License](LICENSE).
