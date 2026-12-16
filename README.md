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
- **Cross-platform native OS security** — optional saved passwords live exclusively in **Windows Credential Manager**, **macOS Keychain**, or **Linux Secret Service** via Cargo target-specific `keyring` features and are never exposed to the WebView.
- **Adapter-ready Rust core** — ZTE F670L protocol details are strictly isolated behind a shared `RouterAdapter` trait so future ZTE / ISP models can plug in cleanly.

---

## Features

- **Fast Local Connection & Session Management**
  - Direct Rust HTTPS client with SHA-256 challenge-response authentication (`login_token` + `_sessionTOKEN` rotation).
  - Strict **RFC1918 private-LAN validation** (`192.168.0.0/16`, `10.0.0.0/8`, `172.16.0.0/12`, `127.0.0.1`) before accepting the router's self-signed TLS certificate, with off-LAN redirects disabled.
  - Optional 1-click **Saved Profile Quick-Connect** backed by your native OS keychain.
  - Actionable error guidance for wrong credentials, unreachable gateway, or ZTE's single-admin-session lock.
  - Automatic session re-authentication on idle `SessionTimeout` and bounded best-effort logout on Disconnect or app close.
- **Overview Dashboard**
  - Four click-through metric cards (**Total Connected**, **5 GHz**, **2.4 GHz**, **Wired LAN**) with `font-mono tabular-nums` counters.
  - Router hardware summary (model, gateway, uptime, firmware/hardware versions, CPU/memory telemetry, and active wireless SSIDs).
  - Visibility-aware background auto-refresh (`15s` interval) plus zero-CLS manual refresh.
- **Connected Devices**
  - Real-time table merging wireless (`2.4G` / `5G`) and wired (`LAN`) clients with semantic band badges, SSID / LAN port info, and Wi-Fi signal strength (`RSSI`).
  - Instant debounced search across custom nickname, router hostname, IP address, and MAC address, plus segmented band filters (`All`, `5G`, `2.4G`, `LAN`).
  - 1-click **Copy IP**, **Copy MAC**, **Local Device Nicknames** (persisted locally by MAC), and quick **Block / Unblock** internet access controls.
- **Wi-Fi Controls**
  - Dedicated **2.4 GHz** and **5 GHz** network cards (with collapsible secondary SSID slots and Band Steering hint when primary bands share an SSID).
  - Edit SSID (`1–32` UTF-8 bytes), WPA2/WPA3 passphrase (`8–63` printable ASCII chars with Show/Hide + 1-click Copy), **Enable Network**, and **Hide SSID**.
  - Verified live-firmware `KeyPassphrase` cryptography (`getEncode` AES-256-CBC decryption, `setEncode` AES-256-CBC + RSA-2048 encryption, and `Check` POST integrity header).
  - Client + Rust dual validation and an explicit **Confirmation Dialog** showing a redacted before/after diff and wireless disconnect warning before applying changes.
- **Access Control (Parental Controls / MAC Blocking)**
  - Create, edit, toggle, and delete MAC-based internet blocking rules (`firewall_parentctrl_lua.lua`) either 24/7 or on custom days and 24-hour schedules.
  - Connected-device quick-picker auto-fills normalized MAC addresses and UTF-8-safe rule names; strict client + Rust MAC and schedule validation plus self-lockout confirmation guardrails.
- **System Controls**
  - Router hardware/firmware details with masked-by-default serial number reveal & copy.
  - OS-aware keychain controls (**Forget Saved Credentials** in Windows Credential Manager, macOS Keychain, or Linux Keyring) and clean **Disconnect**.
  - **Reboot Router** with explicit confirmation dialog and graceful handling when ISP-managed standard `admin` accounts restrict remote reboot.

---

## Supported vs. Deferred Controls

### Supported Now

- **Connected Devices:** Live Wi-Fi (`2.4G` / `5G`) and wired (`LAN`) clients, search, band filters, Copy IP/MAC, local nicknames, and quick block/unblock
- **Wi-Fi Controls:** SSID, WPA2/WPA3 password (with verified `getEncode`/`setEncode` crypto), Enable Network, Hide SSID, and confirmation diff
- **Parental Controls / MAC Blocking:** Block or unblock internet access by MAC address (24/7 or scheduled days & hours)
- **Router Telemetry & Clean Logout:** Hardware/firmware versions, uptime, CPU/memory usage, auto-relogin on timeout, and best-effort logout on exit
- **Router Reboot:** Explicit confirmation modal (supported on superadmin accounts such as `adminpldt`; handled gracefully on standard `admin`)
- **Cross-Platform OS Keychain:** Native credential storage on Windows, macOS, and Linux

### Deferred — Intentionally Excluded for Safety (v1.x)

- **ISP WAN / PON / TR-069 / VoIP Configuration:** Excluded to prevent accidental loss of ISP fiber provisioning or telephone service.

### Deferred — Planned for Later Releases

- **Admin Account Password Change** (`accountMgr`)
- **Port Forwarding, DMZ & Firewall Rule Editor**
- **System Tray Mode & Unknown-Device Alerts**
- **Multi-Router Adapters** (additional ZTE, Huawei, and FiberHome models)

---

## Tech Stack & Tools

| Layer            | Technology / Tool                                                                                                                                        |
| :--------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Desktop Core** | [Tauri v2](https://v2.tauri.app/) (`2.13.x`), Rust (`edition = "2024"`)                                                                                  |
| **Rust Crates**  | `reqwest` (`rustls-tls`, `cookies`), `quick-xml`, `sha2`, `hex`, `aes`, `cbc`, `rsa`, `rand`, `base64`, `keyring`, `tokio`, `thiserror`, `url`           |
| **Frontend**     | [React 19](https://react.dev/), [Vite 8](https://vite.dev/), [TypeScript 6](https://www.typescriptlang.org/), [Zustand 5](https://zustand.docs.pmnd.rs/) |
| **UI & Styling** | [Tailwind CSS v4](https://tailwindcss.com/), [shadcn/ui](https://ui.shadcn.com/) (Radix UI), [Lucide Icons](https://lucide.dev/)                         |
| **DX & CI**      | [pnpm](https://pnpm.io/), [OXC](https://oxc.rs/) (`oxlint`, `oxfmt`), `tailwind-lint`, `cargo clippy`, GitHub Actions (`windows`/`macos`/`ubuntu`)       |

---

## Architecture Overview

```text
React 19 + shadcn/ui Frontend (WebView)
  └── Typed IPC Bridge (src/lib/tauri-api.ts)
        │  Tauri invoke() JSON
Rust Backend (src-tauri/)
  ├── AppState + Non-Sensitive Profile Store (state.rs)
  ├── 11 Tauri IPC Commands & Exit Logout Hook (commands.rs, lib.rs)
  ├── RFC1918 TLS Guard, Validators & OS Keychain Wrapper (security.rs)
  └── RouterAdapter Trait (adapters/mod.rs)
        └── ZteF670lAdapter (adapters/zte_f670l/{mod,auth,crypto,xml}.rs)
              │  Direct LAN HTTPS (192.168.1.1)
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

### Verification Commands

```bash
# Frontend checks
pnpm typecheck
pnpm lint:all
pnpm format:check
pnpm build

# Rust backend checks (inside src-tauri/)
cd src-tauri
cargo check
cargo test
cargo clippy --all-targets -- -D warnings
```

---

## Documentation

Full architecture, protocol, design, and security blueprints live in [`docs/`](docs/):

| Document                                                   | Description                                                                                         |
| :--------------------------------------------------------- | :-------------------------------------------------------------------------------------------------- |
| [docs/brand.md](docs/brand.md)                             | Brand identity, product voice, microcopy, and open-source trademark guidelines                      |
| [docs/design-system.md](docs/design-system.md)             | Dark-first Carbon/Slate console palette, band tokens, typography, and desktop craft rules           |
| [docs/architecture.md](docs/architecture.md)               | Tauri v2 two-layer architecture, `RouterAdapter` trait, 11 IPC commands, and folder structure       |
| [docs/zte-protocol.md](docs/zte-protocol.md)               | Live-verified ZTE F670L HTTP/XML protocol, `getEncode`/`setEncode` crypto, and `parentCtrl` schemas |
| [docs/security.md](docs/security.md)                       | Zero-cloud privacy guarantees, RFC1918 TLS scoping, cross-platform OS keychain, and mutation guards |
| [docs/mvp.md](docs/mvp.md)                                 | v1.0 MVP user flows, supported vs. deferred scope boundaries, and acceptance criteria               |
| [docs/implementation-plan.md](docs/implementation-plan.md) | Phased engineering checklist (Phases 0–6)                                                           |
| [docs/roadmap.md](docs/roadmap.md)                         | Post-MVP roadmap (system tray, alerts, admin password, firewall/DMZ, multi-router adapters)         |
| [docs/references.md](docs/references.md)                   | Open-source ZTE protocol references, Tauri v2 patterns, and desktop UX inspirations                 |

---

## Compatibility & Trademark Notice

- **Supported Router (v1.0):** ZTE F670L (tested on PLDT Fibr firmware, `https://192.168.1.1`).
- **Account Privileges:** Standard PLDT `admin` accounts support live device monitoring, Wi-Fi management, Parental Controls / MAC blocking, and router telemetry; PLDT restricts remote **Device Reboot** to superadmin accounts (`adminpldt`), which ZedDeck handles gracefully.
- **Disclaimer:** ZedDeck is an independent, unofficial open-source project. It is **not affiliated with, endorsed by, or sponsored by ZTE Corporation or PLDT**. All product names and trademarks belong to their respective owners.

---

## Contributing

Contributions are welcome! Please read [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request to review our cross-platform development setup, verification gate, and strict local-only security invariants.

---

## License

Licensed under the [MIT License](LICENSE).
