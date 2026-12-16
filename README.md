<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/cover-dark.webp" />
    <source media="(prefers-color-scheme: light)" srcset="docs/assets/cover-light.webp" />
    <img alt="ZedDeck — Your router, without the 2008 web panel." src="docs/assets/cover-dark.webp" width="100%" />
  </picture>
</p>

# ZedDeck

**Your router, without the 2008 web panel.**

An open-source, 100% local cross-platform desktop control center for **ZTE F670L** (PLDT Fibr) routers—built with **Tauri v2 (Rust)**, **React 19**, **TypeScript 6**, **Tailwind CSS v4**, and **shadcn/ui (Radix UI)**.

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
- **Adapter-ready Rust core** — v1.0 ships `ZteF670lAdapter`, while the `RouterAdapter` trait isolates all protocol, crypto, and XML parsing so v1.2 ZTE/Huawei/FiberHome adapters plug in cleanly without frontend changes.

---

## Screenshots

|                                                             Overview & WAN/LAN Telemetry                                                              |                                                                Connected Devices                                                                 |
| :---------------------------------------------------------------------------------------------------------------------------------------------------: | :----------------------------------------------------------------------------------------------------------------------------------------------: |
|       ![ZedDeck Overview dashboard showing connected device counts, WAN uplink, and LAN1–LAN4 telemetry](docs/assets/screenshots/overview.webp)       | ![ZedDeck Connected Devices table with band filters, signal strength, nicknames, and quick block controls](docs/assets/screenshots/devices.webp) |
|                                                        **Wi-Fi Networks, Radio & Offline QR**                                                         |                                                 **Access Control (WLAN MAC Filter & Schedules)**                                                 |
| ![ZedDeck Wi-Fi Networks view with 2.4 GHz and 5 GHz SSID cards, passphrase controls, and offline QR code sharing](docs/assets/screenshots/wifi.webp) |       ![ZedDeck Access Control workspace showing per-SSID WLAN MAC filter policies and rules](docs/assets/screenshots/access-control.webp)       |

---

## Features

- **Fast Local Connection & Session Management**
  - Direct Rust HTTPS client with SHA-256 challenge-response authentication (`login_token` + `_sessionTOKEN` rotation).
  - Strict **RFC1918 private-LAN validation** (`192.168.0.0/16`, `10.0.0.0/8`, `172.16.0.0/12`, `127.0.0.1`) supporting custom private gateway subnets (e.g., `192.168.100.1`, `192.168.0.1`, `10.0.0.1` behind mesh or cascaded routers), with `.no_proxy()` proxy bypass and off-LAN redirects disabled before accepting the router's self-signed TLS certificate.
  - 2-column desktop Connect screen with a hardware-console LAN schematic, bare private-IP URL normalization, and optional 1-click **Saved Profile Quick Connect** backed by your native OS keychain.
  - Actionable error guidance for wrong credentials, unreachable gateway, or ZTE's single-admin-session lock.
  - Automatic session re-authentication on idle `SessionTimeout` and bounded best-effort logout on Disconnect or app close.
- **Overview Dashboard & WAN/LAN Telemetry**
  - Four click-through metric cards (**Total Connected**, **5 GHz**, **2.4 GHz**, **Wired LAN**) with `font-mono tabular-nums` counters.
  - Live **WAN / Internet Uplink** telemetry (Online/Offline status, IPv4/IPv6 with 1-click Copy, Gateway, DNS servers, WAN uptime) and **Ethernet Ports (`LAN1`–`LAN4`)** link speed, duplex, and RX/TX byte counters.
  - Router hardware summary (model, gateway, uptime, firmware/hardware versions, CPU/memory telemetry, and active wireless SSIDs).
  - Visibility-aware background auto-refresh (`15s` interval), ticking `Updated …` readout, and zero-CLS manual refresh consolidated in the Sidebar `GatewaySyncDock` alongside the live gateway `StatusPill`.
- **Connected Devices**
  - Real-time table merging wireless (`2.4G` / `5G`) and wired (`LAN`) clients with quiet monochrome band badges, SSID / LAN port info, and Wi-Fi signal strength (`RSSI`).
  - Instant debounced search across custom nickname, router hostname, IP address, and MAC address, plus segmented band filters (`All`, `5G`, `2.4G`, `LAN`).
  - 1-click **Copy IP**, **Copy MAC**, **Local Device Nicknames** (persisted locally by MAC), and unified **Block / Unblock** supporting both immediate **Wi-Fi Blacklist** and **Scheduled Internet Blocking**.
- **Wi-Fi Controls, Radio/Advanced Settings, Nearby Scan & Offline QR**
  - **Networks:** Dedicated **2.4 GHz** and **5 GHz** network cards (with collapsible secondary SSID slots and Band Steering hint), SSID (`1–32` UTF-8 bytes) & WPA2/WPA3 passphrase (`8–63` ASCII) editing with verified `getEncode`/`setEncode` AES-256-CBC + RSA-2048 cryptography, redacted before/after confirmation diff, and **100% local offline Wi-Fi QR Code** modal with PNG download.
  - **Radio & Advanced:** Master **2.4 GHz & 5 GHz Radio Power** switches (with disconnect confirmation), **WLAN Band Steering**, **Isolate All SSID (AP Isolation)**, **WPS** toggle, and **Automatic Channel Scan**.
  - **Nearby Scan:** On-demand surrounding **2.4 GHz** and **5 GHz** Wi-Fi RF analyzer sorted by RSSI with SSID, BSSID, channel, signal quality, and security mode.
- **Access Control (WLAN MAC Filtering & Scheduled Blocking)**
  - **Wi-Fi MAC Filter (`wlanAdvanced`):** Per-SSID `No Filter` / `Black List` / `White List` policies (with lockout warning before enabling `White List`), searchable MAC filter rules, automatic uppercase `AA:BB:CC:DD:EE:FF` MAC formatting & live validation, and dual-band (`2.4G + 5G`) rule creation.
  - **Scheduled Blocking (`parentCtrl`):** Create, edit, toggle, and delete MAC-based internet blocking rules (`firewall_parentctrl_lua.lua`) 24/7 or on custom days and 24-hour schedules with self-lockout guardrails.
- **System, Admin Security & Desktop Preferences**
  - Router hardware/firmware details with masked-by-default serial number reveal & copy.
  - **Change Router Admin Password** (`accountMgr`) using verified AES-256-CBC + RSA-2048 encryption, confirmation modal, and automatic OS keychain update when credentials are saved.
  - **Desktop Preferences:** **Dark & Light Appearance** toggle (synced across Login, TopBar, and System), cross-platform **Minimize to System Tray** with live status label (`ZedDeck — Connected (N devices)`), **Unknown-Device Alerts** (baselines connected MACs on first load and displays a dismissible top-of-`<main>` banner when a brand-new MAC joins on a subsequent poll—distinct from `"Unknown Device"` rows caused by missing DHCP hostnames), and 1-click **Reset known devices** re-baselining.
  - OS-aware keychain controls (**Forget Saved Credentials** in Windows Credential Manager, macOS Keychain, or Linux Keyring), clean **Disconnect**, and **Reboot Router**.

---

## Supported vs. Deferred Controls

### Supported Now

- **Overview & WAN/LAN Telemetry:** Live device counts, router uptime/CPU/memory, WAN IPv4/IPv6/Gateway/DNS/uptime, and `LAN1`–`LAN4` link speeds & RX/TX counters
- **Connected Devices:** Live Wi-Fi (`2.4G` / `5G`) and wired (`LAN`) clients, search, band filters, Copy IP/MAC, local nicknames, and unified quick Block/Unblock
- **Wi-Fi Management:** SSID, WPA2/WPA3 password (`getEncode`/`setEncode` crypto), Enable/Hide SSID, 100% local offline **Wi-Fi QR Code** + PNG export, **2.4G/5G Radio Power**, **Band Steering**, **AP Isolation**, **WPS**, **Auto Channel Scan**, and **Surrounding Wi-Fi Analyzer**
- **Access Control:** Per-SSID **WLAN MAC Filtering** (`No Filter` / `Black List` / `White List` + rules) and **Scheduled Parental Controls** (24/7 or custom days & hours)
- **Router Admin & System:** **Admin Account Password Change** (`accountMgr` with automatic OS keychain sync), masked serial reveal, auto-relogin on timeout, best-effort logout on exit, and **Router Reboot** (supported on superadmin `adminpldt`; handled gracefully on standard `admin`)
- **Desktop Utility Features:** **Dark & Light console themes**, cross-platform **OS Keychain** (Windows/macOS/Linux), **System Tray** with live connected-device count & minimize-to-tray, and **Unknown-Device Alerts**

### Deferred — Intentionally Excluded for Safety (v1.x)

- **ISP WAN / PON / TR-069 / VoIP Configuration:** Mutating ISP provisioning remains excluded to prevent accidental loss of fiber internet or telephone service (read-only WAN uplink status telemetry is supported).

### Deferred — Planned for Later Releases

- **Native OS Toast Notifications (`tauri-plugin-notification`)** for Unknown-Device Alerts across Windows, macOS, and Linux (v1.1)
- **Privacy-First Opt-In Desktop Auto-Updates** (`tauri-plugin-updater` + `tauri-plugin-process` + minisign-signed GitHub Releases `latest.json`, strictly user-triggered or opt-in)
- **Port Forwarding, DMZ, Firewall Rule Editor & DHCP Static Leases**
- **Multi-Router Adapters (v1.2):** v1.0 ships `ZteF670lAdapter`, while `RouterAdapter` isolates all protocol logic so additional ZTE, Huawei, and FiberHome adapters plug in without frontend changes

---

## Tech Stack & Tools

| Layer              | Technology / Tool                                                                                                                                                                                                                                 |
| :----------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Desktop Core**   | [Tauri v2](https://v2.tauri.app/) (`2.13.x`, `tray-icon`), Rust (`edition = "2024"`)                                                                                                                                                              |
| **Rust Crates**    | `reqwest` (`rustls-tls`, `cookies`), `quick-xml`, `sha2`, `hex`, `aes`, `cbc`, `rsa`, `rand`, `base64`, `keyring`, `tokio`, `thiserror`, `url`                                                                                                    |
| **Frontend**       | [React 19](https://react.dev/), [Vite 8](https://vite.dev/), [TypeScript 6](https://www.typescriptlang.org/), [Zustand 5](https://zustand.docs.pmnd.rs/), `qrcode`                                                                                |
| **UI & Styling**   | [Tailwind CSS v4](https://tailwindcss.com/), [shadcn/ui](https://ui.shadcn.com/) (Radix UI), [Lucide Icons](https://lucide.dev/)                                                                                                                  |
| **DX, Tests & CI** | [pnpm](https://pnpm.io/), [OXC](https://oxc.rs/) (`oxlint`, `oxfmt`), `tailwind-lint`, [Vitest](https://vitest.dev/), [Playwright](https://playwright.dev/), [Lefthook](https://lefthook.dev/), `cargo clippy`, parallel cached GitHub Actions CI |

---

## Architecture Overview

```text
React 19 + shadcn/ui Frontend (WebView)
  └── Typed IPC Bridge (src/lib/tauri-api.ts)
        │  Tauri invoke() JSON
Rust Backend (src-tauri/)
  ├── AppState, Non-Sensitive Profile Store & System Tray (state.rs, tray.rs)
  ├── 27 Tauri IPC Commands & Exit Logout Hook (commands.rs, lib.rs)
  ├── RFC1918 TLS Guard, Validators & OS Keychain Wrapper (security.rs)
  └── RouterAdapter Trait (adapters/mod.rs)
        └── ZteF670lAdapter (adapters/zte_f670l/{mod,auth,controls,crypto,xml}.rs)
              │  Direct LAN HTTPS (RFC1918, default 192.168.1.1)
Local ZTE F670L Router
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
- **GitHub Actions Release (`.github/workflows/release.yml`):** Triggered on `v*` tag pushes or manual `workflow_dispatch`. Runs frontend + Rust verification gates first, creates a draft GitHub Release with auto-generated release notes, and builds cross-platform bundles via `tauri-apps/tauri-action` for **Windows x64** (`.exe` NSIS & `.msi`), **macOS Apple Silicon & Intel** (`.dmg`), and **Linux x64** (`.deb` & `.AppImage`).

---

## Documentation

Full architecture, protocol, design, and security blueprints live in [`docs/`](docs/):

| Document                                                   | Description                                                                                                           |
| :--------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------- |
| [docs/brand.md](docs/brand.md)                             | Brand identity, product voice, microcopy, and open-source trademark guidelines                                        |
| [docs/design-system.md](docs/design-system.md)             | Neutral Dark & Light console palette, semantic tokens, typography, and desktop craft rules                            |
| [docs/architecture.md](docs/architecture.md)               | Tauri v2 two-layer architecture, `RouterAdapter` trait, IPC commands, and folder structure                            |
| [docs/zte-protocol.md](docs/zte-protocol.md)               | Live-verified ZTE F670L HTTP/XML protocol, `getEncode`/`setEncode` crypto, and full control schemas                   |
| [docs/security.md](docs/security.md)                       | Zero-cloud privacy guarantees, RFC1918 TLS scoping, cross-platform OS keychain, and mutation guards                   |
| [docs/mvp.md](docs/mvp.md)                                 | v1.0 MVP user flows, supported vs. deferred scope boundaries, and acceptance criteria                                 |
| [docs/implementation-plan.md](docs/implementation-plan.md) | Phased engineering checklist (Phases 0–6)                                                                             |
| [docs/roadmap.md](docs/roadmap.md)                         | Post-v1.0 roadmap (native OS toasts, opt-in signed updater, firewall/DMZ, multi-router ZTE/Huawei/FiberHome adapters) |
| [docs/references.md](docs/references.md)                   | Open-source ZTE protocol references, Tauri v2 patterns, and desktop UX inspirations                                   |

---

## Compatibility & Trademark Notice

- **Supported Router (v1.0):** ZTE F670L via `ZteF670lAdapter` (tested on PLDT Fibr firmware at `https://192.168.1.1`; supports custom RFC1918 private gateway subnets such as `192.168.100.1`, `192.168.0.1`, or `10.0.0.1` behind mesh/cascaded routers). Additional ZTE, Huawei, and FiberHome adapters plug into `RouterAdapter` in v1.2 without frontend changes.
- **Account Privileges:** Standard PLDT `admin` accounts support live device monitoring, WAN/LAN telemetry, Wi-Fi & radio/advanced controls, nearby Wi-Fi scanning, WLAN MAC filtering, Parental Controls, and admin password changes; PLDT restricts remote **Device Reboot** to superadmin accounts (`adminpldt`), which ZedDeck handles gracefully.
- **Disclaimer:** ZedDeck is an independent, unofficial open-source project. It is **not affiliated with, endorsed by, or sponsored by ZTE Corporation or PLDT**. All product names and trademarks belong to their respective owners.

---

## Contributing

Contributions are welcome! Please read [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request to review our cross-platform development setup, verification gate, and strict local-only security invariants.

---

## License

Licensed under the [MIT License](LICENSE).
