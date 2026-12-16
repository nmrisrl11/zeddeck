# ZEDDECK — System Architecture

> Technical architecture, Tauri v2 IPC boundary, Rust `RouterAdapter` abstraction, folder structure, and session lifecycle for **ZedDeck**.

---

## 1. Tech Stack

- **Desktop Runtime & Backend:** Tauri v2 (`2.13.x`, `tray-icon` feature, `tauri-plugin-opener` Rust-only via allowlisted `open_project_link` with zero WebView `opener:default` capability), Rust (`edition = "2024"`, `rustc 1.100+`), cross-platform (**Windows**, **macOS**, **Linux**)
- **Frontend:** React 19 (`19.3.x`), Vite 8 (`8.4.x`), TypeScript 6 (`6.0.x`), Zustand 5, `qrcode` (offline Wi-Fi QR rendering), `pnpm`
- **Styling & UI:** Tailwind CSS v4 (`@tailwindcss/vite`), `shadcn/ui` (`new-york` / Radix UI `radix-ui`), `lucide-react` (strict `Icon` suffix), Dark (default) + Light themes (`zeddeck.theme.v1`)
- **Rust Crates (`src-tauri/Cargo.toml`):**
  - `reqwest` (`cookies`, `rustls-tls`, `json`) — local HTTPS client with cookie jar, `.no_proxy()`, and RFC1918 self-signed TLS support
  - `quick-xml` — zero-bloat XML parsing for ZTE `menuData` responses
  - `sha2` + `hex` — SHA-256 challenge-response login hashing & `Check` POST integrity digest
  - `aes` + `cbc` + `rsa` + `rand` + `base64` — pure-Rust ZTE F670L `getEncode`/`setEncode`/`IntegCheck` field encryption
  - `keyring` (target-specific features) — native OS credential storage: Windows Credential Manager (`windows-native`), macOS Keychain (`apple-native`), Linux Secret Service (`sync-secret-service`, `crypto-rust`)
  - `tokio` — async runtime for non-blocking Tauri commands
  - `thiserror` — structured, typed Rust errors serialized cleanly to the frontend
  - `url` — strict RFC1918 private-LAN URL parsing & normalization

---

## 2. High-Level Architecture

ZedDeck uses a strict **local two-layer architecture** with zero external servers and a hardened local-only WebView CSP (`src-tauri/tauri.conf.json`):

```text
┌────────────────────────────────────────────────────────────────┐
│  React 19 + shadcn/ui Frontend (WebView — Dark & Light Modes)  │
│  - Connect (2-col), Overview, Devices, Wi-Fi, Access, System   │
│  - Calls 27 typed Tauri IPC commands via invoke()              │
│  - Holds UI state + non-sensitive local prefs (theme, labels)  │
└────────────────────────────┬───────────────────────────────────┘
                             │  Tauri IPC (JSON over invoke)
┌────────────────────────────▼───────────────────────────────────┐
│  Rust Core (src-tauri/)                                        │
│  - Managed AppState (Arc<Mutex<SessionState>>) & TrayState     │
│  - Native OS Keychain (Windows / macOS / Linux via keyring)    │
│  - RouterAdapter Trait (adapters/mod.rs)                       │
│      └── ZteF670lAdapter (adapters/zte_f670l/)                 │
│           - LAN-scoped reqwest client (.no_proxy(), cookie jar)│
│           - login_token + SHA-256 + _sessionTOKEN auth         │
│           - AES-256-CBC / RSA-2048 field crypto & Check header │
│           - XML parser -> normalized domain structs            │
└────────────────────────────┬───────────────────────────────────┘
                             │  Local LAN HTTPS (RFC1918, default 192.168.1.1)
┌────────────────────────────▼───────────────────────────────────┐
│  PLDT ZTE F670L Router (Local Gateway)                         │
└────────────────────────────────────────────────────────────────┘
```

---

## 3. `RouterAdapter` Trait Contract

All router operations flow through the object-safe `RouterAdapter` trait (`src-tauri/src/adapters/mod.rs`). Core methods (`login`, `logout`, `get_status`, `get_connected_devices`, `get_wifi_networks`, `update_wifi_network`, `reboot`) are required; extended capabilities provide default `UnsupportedPrivilege` implementations so new model adapters can start lean:

- **Core session & telemetry:** `login`, `logout`, `get_status`, `get_connected_devices`, `get_wifi_networks`, `update_wifi_network`, `reboot`
- **Access Control:** `get_parental_controls`, `save_parental_control`, `delete_parental_control`, `get_wlan_mac_filter_state`, `set_wlan_mac_filter_policy`, `save_wlan_mac_filter_rule`, `delete_wlan_mac_filter_rule`
- **Wi-Fi Radio, Advanced & RF Scan:** `get_wifi_advanced_settings`, `set_wifi_radio_enabled`, `set_band_steering_enabled`, `set_isolate_all_ssid`, `set_wps_enabled`, `trigger_channel_refresh`, `scan_surrounding_wifi`
- **WAN/LAN Telemetry & Admin:** `get_network_telemetry`, `change_admin_password`

### Normalized Domain Models (`src-tauri/src/models.rs` ↔ `src/types/router.ts`)

- `RouterInfo`, `RouterStatus`, `ConnectedDevice`, `WifiNetwork`, `WifiUpdatePayload`
- `ParentalControlAction`, `ParentalControlRule`, `ParentalControlPayload`
- `WlanMacFilterMode`, `WlanMacFilterPolicy`, `WlanMacFilterRule`, `WlanMacFilterRulePayload`, `WlanMacFilterState`
- `WifiRadioStatus`, `WifiAdvancedSettings`, `NearbyWifiNetwork`
- `WanConnectionTelemetry`, `LanPortTelemetry`, `NetworkTelemetry`
- `AdminPasswordPayload`, `SavedProfile`, `DashboardState` (`info`, `status`, `devices`, `wifi`, `parentalControls`, `wlanMacFilter`, `wifiAdvanced`, `telemetry`)

---

## 4. Tauri IPC Command Surface (`src-tauri/src/commands.rs` — 27 Commands)

| Group                                | Commands                                                                                                                                                                                                  | Notes                                                                                                                   |
| :----------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------- |
| **Connection & Keychain (5)**        | `connect_router`, `connect_saved_router`, `disconnect_router`, `get_saved_profile`, `clear_saved_profile`                                                                                                 | RFC1918 + `.no_proxy()` validation, OS keychain password storage (never returned to WebView), bounded logout            |
| **Dashboard & Telemetry (2)**        | `fetch_dashboard_state`, `get_network_telemetry`                                                                                                                                                          | Batched refresh (`info`, `status`, `devices`, `wifi`, access control, Wi-Fi advanced, WAN/LAN telemetry)                |
| **Wi-Fi Networks, Radio & Scan (8)** | `update_wifi_network`, `get_wifi_advanced_settings`, `set_wifi_radio_enabled`, `set_band_steering_enabled`, `set_isolate_all_ssid`, `set_wps_enabled`, `trigger_channel_refresh`, `scan_surrounding_wifi` | Dual client/Rust validation, verified AES/RSA encryption, on-demand RF scan                                             |
| **Access Control (7)**               | `get_parental_controls`, `save_parental_control`, `delete_parental_control`, `get_wlan_mac_filter_state`, `set_wlan_mac_filter_policy`, `save_wlan_mac_filter_rule`, `delete_wlan_mac_filter_rule`        | Per-SSID WLAN MAC filtering + scheduled MAC blocking with strict MAC/ID validation                                      |
| **System, Tray & Project Links (5)** | `change_admin_password`, `set_minimize_to_tray`, `update_tray_status`, `reboot_router`, `open_project_link`                                                                                               | Encrypted admin password update + keychain sync, native tray state/tooltip, safe reboot, allowlisted GitHub/Support URL |

### Session Expiry & Auto-Relogin

ZTE F670L web sessions time out after ~5 minutes of inactivity. Whenever a `menuData` call detects `<IF_ERRORSTR>SessionTimeout</IF_ERRORSTR>`, the Rust adapter transparently re-authenticates once using the active in-memory session credentials and retries the request before surfacing an error to the UI.

---

## 5. Project Structure

```text
zeddeck/
├── .github/workflows/
│   ├── ci.yml                      # 5-job parallel cached CI (frontend + 3-OS Rust matrix)
│   └── release.yml                 # Tag/manual cross-platform release workflow
├── AGENTS.md
├── README.md
├── CONTRIBUTING.md
├── lefthook.yml                    # Parallel pre-commit & pre-push Git hooks
├── index.html                      # Anti-FOUC Dark/Light theme bootstrap script
├── package.json
├── vite.config.ts
├── vitest.config.ts
├── playwright.config.ts
├── tsconfig.json
├── components.json
├── docs/                           # Architecture, protocol, design, security, MVP & roadmap specs
├── e2e/                            # Playwright E2E specs + stateful mock Tauri IPC fixture
├── src/
│   ├── main.tsx
│   ├── index.css                   # Ordered CSS entry importing src/styles/*
│   ├── App.tsx                     # Root router state, tray sync & unknown-device alerts
│   ├── styles/
│   │   ├── tokens.css              # @theme inline + Dark & Light neutral console tokens
│   │   ├── base.css                # Base reset, color-scheme, selection, reduced-motion
│   │   └── scrollbars.css          # Theme-aware desktop scrollbars
│   ├── config/
│   │   └── app.ts                  # Centralized APP_CONFIG identity, defaults, compatibility metadata & allowlisted links
│   ├── types/
│   │   └── router.ts               # Mirror of Rust IPC structs
│   ├── hooks/
│   │   ├── use-theme.ts            # Dark/Light external store + localStorage persistence
│   │   ├── use-router-polling.ts   # Visibility-aware 15s polling lifecycle
│   │   ├── use-unknown-device-alerts.ts # Seen-MAC baseline & alert dispatch
│   │   ├── use-debounced-value.ts
│   │   └── use-copy-to-clipboard.ts
│   ├── lib/
│   │   ├── utils.ts                # shadcn cn() helper
│   │   ├── tauri-api.ts            # 27 typed wrappers around invoke()
│   │   ├── validators.ts           # MAC auto-format, gateway normalization, UTF-8 byte/ASCII & password guards
│   │   ├── formatters.ts           # Uptime, counts, gateway host & actionable error guidance
│   │   ├── platform.ts             # Cross-platform OS & keychain label detection
│   │   ├── device-display.ts       # Quiet monochrome interface metadata & RSSI formatter
│   │   └── device-labels.ts        # Local custom device nicknames (MAC -> label)
│   ├── stores/
│   │   └── router-store.ts         # Cross-feature Zustand session & dashboard state
│   ├── components/
│   │   ├── project-links.tsx       # Allowlisted Open Source (GitHub) & Buy me a coffee links
│   │   ├── theme-toggle.tsx        # Dark / Light segmented, icon & button theme switcher
│   │   ├── brand/zeddeck-logo.tsx  # Custom ZedDeck ceramic pill brand mark
│   │   ├── ui/                     # shadcn/ui (Radix) primitives ONLY (alert, badge, button, card, checkbox, dialog, input, label, progress, scroll-area, select, separator, switch, table, tabs, tooltip)
│   │   └── layout/                 # Fixed h-dvh AppShell, grouped Sidebar (+ GatewaySyncDock), TopBar (+ ThemeToggle), pinned Footer
│   └── features/
│       ├── connect/                # 2-column split Login, hardware-console LAN schematic hero, Quick Connect, manual form
│       ├── overview/               # Metric cards, Router Info/CPU/Mem, WAN/LAN telemetry, Router Power
│       ├── devices/                # Device table, recessed band filter, nicknames & quick Block/Unblock
│       ├── wifi/                   # 3-tab Wi-Fi workspace (Networks + offline QR, Radio/Advanced, Nearby Scan)
│       ├── parental/               # 2-tab Access Control workspace (WLAN MAC Filter & Scheduled Blocking)
│       └── system/                 # Hardware info, session/keychain, Admin Password, Appearance/Tray prefs, Reboot
└── src-tauri/
    ├── Cargo.toml                  # Tauri v2 (tray-icon, Rust-only opener), target-specific keyring, pure-Rust ZTE crypto
    ├── tauri.conf.json             # Window geometry & strict local-only CSP
    ├── capabilities/default.json   # Minimal core:default capability (zero opener:default surface)
    └── src/
        ├── main.rs
        ├── lib.rs                  # Tauri Builder, 27 command registrations, tray setup & exit logout hook
        ├── state.rs                # Managed AppState & non-sensitive profile.json store
        ├── tray.rs                 # Native system tray menu, status label & minimize-to-tray state
        ├── error.rs                # Typed RouterError enum
        ├── models.rs               # Normalized serde structs (redacted Debug)
        ├── security.rs             # RFC1918 + .no_proxy() HTTP client, OS keyring, input validators
        ├── commands.rs             # 27 #[tauri::command] handlers (incl. allowlisted open_project_link)
        └── adapters/
            ├── mod.rs              # RouterAdapter trait
            └── zte_f670l/
                ├── mod.rs          # ZteF670lAdapter (menuView priming, retry, core flows)
                ├── auth.rs         # login_token, SHA-256, _sessionTOKEN, logout
                ├── controls.rs     # WLAN MAC filter, Wi-Fi radio/advanced, RF scan, admin password
                ├── crypto.rs       # AES-256-CBC, RSA-2048 PKCS#1 v1.5, Check header
                ├── xml.rs          # quick-xml parsers + unit tests (redacted Debug)
                └── fixtures/       # 16 anonymized XML test fixtures
```
