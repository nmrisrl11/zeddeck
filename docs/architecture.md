# ZEDDECK — System Architecture

> Technical architecture, Tauri v2 IPC boundary, Rust `RouterAdapter` abstraction, folder structure, and session lifecycle for **ZedDeck**. For the Global Search registry, Notification Center dropdown, and synthetic Web Audio sound engine, see [docs/global-search-and-notifications.md](global-search-and-notifications.md).

---

## 1. Tech Stack

- **Desktop Runtime & Backend:** Tauri v2 (`2.13.x`, `tray-icon` feature, Rust-only `tauri-plugin-opener`, `tauri-plugin-notification`, `tauri-plugin-autostart`, and `tauri-plugin-updater`, while keeping `capabilities/default.json` strictly `["core:default"]` so the WebView has zero direct plugin surface), Rust (`edition = "2024"`, `rustc 1.100+`), cross-platform (**Windows**, **macOS**, **Linux**)
- **Frontend:** React 19 (`19.3.x`), Vite 8 (`8.4.x`), TypeScript 6 (`6.0.x`), Zustand 5, `cmdk` (in-app Global Search palette), `qrcode` (offline Wi-Fi QR rendering), Web Audio API synthetic notification cues (zero external audio files), `pnpm`
- **Styling & UI:** Tailwind CSS v4 (`@tailwindcss/vite`), `shadcn/ui` (`new-york` / Radix UI `radix-ui`), `lucide-react` (strict `Icon` suffix), Dark (default) + Light themes (`zeddeck.theme.v1`)
- **Rust Crates (`src-tauri/Cargo.toml`):**
  - `tauri-plugin-opener`, `tauri-plugin-notification`, `tauri-plugin-autostart`, `tauri-plugin-updater` — Rust-gated OS launcher (allowlisted links only), native OS toast notifications, login autostart (`--minimized`), and privacy-first minisign-verified app updates (restarting via core `app.request_restart()`)
  - `reqwest` (`cookies`, `rustls-tls`, `json`) — local HTTPS client with cookie jar, `.no_proxy()`, and RFC1918 self-signed TLS support
  - `quick-xml` — zero-bloat XML parsing for ZTE `menuData` responses
  - `sha2` + `hex` — SHA-256 challenge-response login hashing & `Check` POST integrity digest
  - `aes` + `cbc` + `rsa` + `rand` + `base64` — pure-Rust ZTE F670L `getEncode`/`setEncode`/`IntegCheck` field encryption
  - `keyring` (target-specific features) — native OS credential storage: Windows Credential Manager (`windows-native`), macOS Keychain (`apple-native`), Linux Secret Service (`sync-secret-service`, `crypto-rust`)
  - `tokio` (`sync`, `time`, `macros`, `rt`, `net`, `process`) — async runtime for non-blocking Tauri commands, DNS lookup, and shell-free local host diagnostics
  - `thiserror` — structured, typed Rust errors serialized cleanly to the frontend
  - `url` — strict RFC1918 private-LAN URL parsing & normalization

---

## 2. High-Level Architecture

ZedDeck uses a strict **local two-layer architecture** with zero external servers (and strictly user-triggered / explicit opt-in GitHub Releases manifest checks for signed app updates) under a hardened local-only WebView CSP (`src-tauri/tauri.conf.json`):

```text
┌────────────────────────────────────────────────────────────────┐
│  React 19 + shadcn/ui Frontend (WebView — Dark & Light Modes)  │
│  - Connect (2-col), Overview, Devices, Wi-Fi, Access, System   │
│  - Calls 61 typed Tauri IPC commands via invoke()              │
│  - Holds UI state + non-sensitive local prefs, events & labels │
└────────────────────────────┬───────────────────────────────────┘
                             │  Tauri IPC (JSON over invoke)
┌────────────────────────────▼───────────────────────────────────┐
│  Rust Core (src-tauri/)                                        │
│  - Managed AppState, TrayState, NotificationState & profiles   │
│  - Native OS Keychain (Windows / macOS / Linux via keyring)    │
│  - Local Utilities: WoL UDP (:9), Shell-Free Diagnostics,      │
│    Rust-Gated Notifications, Autostart & Minisign Updater      │
│  - RouterAdapter Trait (adapters/mod.rs — 49 methods)          │
│  - Adapter Registry (adapters/registry.rs: probe_gateway,      │
│    create_adapter -> AdapterId / UnsupportedRouter)            │
│      └── ZteF670lAdapter (adapters/zte_f670l/ — zte_lua_v9)    │
│           - LAN-scoped reqwest client (.no_proxy(), cookie jar)│
│           - 3-layer login portal resolution (explicit loginPath│
│             -> data-driven ISP table w/ 404 fallback -> /)     │
│           - login_token + SHA-256 + _sessionTOKEN              │
│           - Auto-detected AES-256-CBC/RSA-2048 crypto & Check  │
│           - XML parser -> normalized structs + RouterCapabilities │
└────────────────────────────┬───────────────────────────────────┘
                             │  Local LAN HTTP/HTTPS (RFC1918, default https://192.168.1.1)
┌────────────────────────────▼───────────────────────────────────┐
│  Local ISP GPON ONT / ZTE Lua/XML V9+ Gateway                  │
└────────────────────────────────────────────────────────────────┘
```

---

## 3. `RouterAdapter` Trait, Registry & Capability Contract

All router operations flow through the object-safe `RouterAdapter` trait (`src-tauri/src/adapters/mod.rs`, **49** methods) instantiated via the adapter registry (`src-tauri/src/adapters/registry.rs`):

- **Adapter Registry (`adapters/registry.rs`):** Exposes `registered_adapters()`, `probe_gateway(gateway, login_path)` (non-destructive RFC1918 + `.no_proxy()` + `redirect::Policy::none()` fingerprinting sending zero credentials to return a canonical `adapter_id` such as `"zte_lua_v9"` or `RouterError::UnsupportedRouter`), and `create_adapter(adapter_id, gateway)`.
- **Adapter metadata & capabilities (`RouterCapabilities`):** Every adapter implements `adapter_id()`, `adapter_label()`, and `capabilities() -> RouterCapabilities` (16 boolean flags + `adapterId`/`adapterLabel`, attached to `RouterInfo` on connect and `fetch_dashboard_state`). Extended trait methods provide default `RouterError::UnsupportedFeature` implementations so new model adapters can start lean while distinguishing firmware/model unavailability (`UnsupportedFeature`) from account-role restrictions (`UnsupportedPrivilege`).
- **Core session & telemetry:** `adapter_id`, `adapter_label`, `capabilities`, `login` (accepting optional validated `login_path`), `logout`, `get_status`, `get_connected_devices`, `get_wifi_networks`, `update_wifi_network`, `reboot`
- **DHCP & LAN:** `get_dhcp_state`, `save_dhcp_static_lease`, `delete_dhcp_static_lease`
- **Access Control, URL Filtering, Security & DDNS:** `get_parental_controls`, `save_parental_control`, `delete_parental_control`, `get_wlan_mac_filter_state`, `set_wlan_mac_filter_policy`, `save_wlan_mac_filter_rule`, `delete_wlan_mac_filter_rule`, `get_port_forwarding_rules`, `save_port_forwarding_rule`, `delete_port_forwarding_rule`, `get_router_security_state`, `update_dmz_config`, `update_firewall_config`, `update_upnp_config`, `get_url_filter_state`, `set_url_filter_policy`, `save_url_filter_rule`, `delete_url_filter_rule`, `get_ddns_config`, `update_ddns_config`
- **Wi-Fi Radio, Manual RF, Schedule, Band Steering & RF Scan:** `get_wifi_advanced_settings`, `set_wifi_radio_enabled`, `set_wifi_radio_schedule`, `set_band_steering_enabled`, `update_band_steering_config`, `set_isolate_all_ssid`, `set_wps_enabled`, `trigger_channel_refresh`, `scan_surrounding_wifi`, `get_wifi_rf_configs`, `update_wifi_rf_config`
- **WAN/LAN/PON Telemetry, Router Diagnostics, Logs & Admin:** `get_network_telemetry`, `get_pon_optical_info`, `run_router_diagnostic`, `get_router_logs`, `change_admin_password`

### Normalized Domain Models (`src-tauri/src/models.rs` + platform modules ↔ `src/types/router.ts`)

- `RouterCapabilities`, `RouterInfo` (with optional `capabilities`), `RouterStatus`, `DeviceInterface`, `WifiBand`, `ConnectedDevice` (including optional `currentMode`, `channelWidth`, `snr`, `noise`, `mcs`, `connectTime`, `linkTimeSeconds`, `rxBytes`, `txBytes`, `rxPackets`, `txPackets`), `WifiNetwork` & `WifiUpdatePayload` (including optional `vapIsolationEnabled`, `maxClients`)
- `DhcpPoolConfig`, `DhcpStaticLease`, `DhcpStaticLeasePayload`, `DhcpState`
- `ParentalControlAction`, `ParentalControlRule`, `ParentalControlPayload`
- `WlanMacFilterMode`, `WlanMacFilterPolicy`, `WlanMacFilterRule`, `WlanMacFilterRulePayload`, `WlanMacFilterState`
- `PortForwardingProtocol`, `PortForwardingRule`, `PortForwardingPayload`
- `FirewallLevel`, `DmzConfig`, `DmzPayload`, `FirewallConfig`, `FirewallConfigPayload`, `UpnpConfig`, `UpnpConfigPayload`, `RouterSecurityState`
- `UrlFilterMode`, `UrlFilterRule`, `UrlFilterState`, `UrlFilterPolicyPayload`, `UrlFilterRulePayload`
- `DdnsConfig` (never returns password; exposes `hasPassword`), `DdnsUpdatePayload` (redacted `Debug`)
- `RouterDiagnosticKind`, `RouterDiagnosticRequest`, `RouterDiagnosticResult`, `RouterLogState`
- `WifiRadioState`, `WifiRadioSchedule`, `BandSteeringConfig`, `WifiAdvancedSettings`, `WifiRadioRfConfig`, `WifiRadioRfPayload`, `NearbyWifiNetwork`
- `WanConnectionStatus`, `LanPortStatus`, `NetworkTelemetry`, `PonOpticalInfo`
- `ConnectRouterPayload`, `AdminPasswordPayload`, `SavedProfile`, `SavedRouterProfile`, `SavedProfilesStore`, `SaveRouterProfilePayload` (all profile & connect contracts support optional non-sensitive `loginPath` and `adapterId`), `DashboardState` (`info`, `status`, `devices`, `wifi`, `parentalControls`)
- `RouterError` / `RouterErrorCode` (12 variants, including `unsupportedRouter` for non-matching gateways and `unsupportedFeature` for model/ISP-omitted capabilities, distinct from `unsupportedPrivilege`)
- `NotificationStatus`, `AppUpdateStatus`, `WakeOnLanResult`, `DiagnosticKind`, `DiagnosticRequest`, `DiagnosticResult`

---

## 4. Tauri IPC Command Surface (`src-tauri/src/commands.rs` — 61 Commands)

| Group                                                     | Commands                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Notes                                                                                                                                                                                                                                                                |
| :-------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Connection, Profiles & Keychain (9)**                   | `connect_router`, `connect_saved_router`, `connect_saved_profile`, `disconnect_router`, `get_saved_profile`, `get_saved_profiles`, `save_router_profile`, `delete_router_profile`, `clear_saved_profile`                                                                                                                                                                                                                                                                                                         | RFC1918 + `.no_proxy()` validation, `probe_gateway` auto-detection, optional validated `loginPath` & `adapterId` in `profiles.json`, 3-layer login portal resolution, OS keychain passwords, logout                                                                  |
| **Dashboard & Telemetry (3)**                             | `fetch_dashboard_state`, `get_network_telemetry`, `get_pon_optical_info`                                                                                                                                                                                                                                                                                                                                                                                                                                         | Batched core refresh (`info`, `status`, `devices`, `wifi`, `parentalControls`); `wlanMacFilter`, `wifiAdvanced`, `wifiRfConfigs`, `dhcpState`, `portForwarding`, `securityState`, `urlFilter`, `ddns`, `routerLogs`, `ponOpticalInfo` & `telemetry` fetch separately |
| **DHCP Pool & Static Leases (3)**                         | `get_dhcp_state`, `save_dhcp_static_lease`, `delete_dhcp_static_lease`                                                                                                                                                                                                                                                                                                                                                                                                                                           | Read-only DHCP pool/DNS summary + static MAC-to-IP lease CRUD with RFC1918 LAN IP & MAC validation (`adminpldt`-gated)                                                                                                                                               |
| **Wi-Fi Networks, Radio, Manual RF & Band Steering (12)** | `update_wifi_network`, `get_wifi_advanced_settings`, `set_wifi_radio_enabled`, `set_wifi_radio_schedule`, `set_band_steering_enabled`, `update_band_steering_config`, `set_isolate_all_ssid`, `set_wps_enabled`, `trigger_channel_refresh`, `scan_surrounding_wifi`, `get_wifi_rf_configs`, `update_wifi_rf_config`                                                                                                                                                                                              | Dual client/Rust validation, verified AES/RSA encryption, per-SSID isolation & max-clients (`1..=64`), manual channel/width/TX power (+ 5G Skip DFS), sleep schedule, RSSI tuning, RF scan                                                                           |
| **Access Control, URL Filter, Security & DDNS (19)**      | `save_parental_control`, `delete_parental_control`, `get_wlan_mac_filter_state`, `set_wlan_mac_filter_policy`, `save_wlan_mac_filter_rule`, `delete_wlan_mac_filter_rule`, `get_port_forwarding_rules`, `save_port_forwarding_rule`, `delete_port_forwarding_rule`, `get_router_security_state`, `update_dmz_config`, `update_firewall_config`, `update_upnp_config`, `get_url_filter_state`, `set_url_filter_policy`, `save_url_filter_rule`, `delete_url_filter_rule`, `get_ddns_config`, `update_ddns_config` | Per-SSID WLAN MAC filtering, scheduled MAC blocking (read via batched `fetch_dashboard_state`), `adminpldt`-only Port Forwarding, Firewall Level/Anti-DoS, DMZ Host, UPnP IGD, URL Filtering & encrypted write-only DDNS with strict validation                      |
| **Local & Router Diagnostics + Logs (4)**                 | `send_wake_on_lan`, `run_local_diagnostic`, `run_router_diagnostic`, `get_router_logs`                                                                                                                                                                                                                                                                                                                                                                                                                           | Pure-Rust WoL UDP (`:9`); shell-free local host Ping/DNS/Traceroute/GatewayLatency; router-side Ping/Traceroute (`networkDiag`, bounded 15s poll / 16 KB cap) & sanitized Syslog (`logMgr`, 500 lines / 64 KB cap)                                                   |
| **System, Tray, Alerts, Autostart, Updates & Links (11)** | `change_admin_password`, `set_minimize_to_tray`, `update_tray_status`, `get_native_notification_status`, `send_native_notification`, `get_autostart_enabled`, `set_autostart_enabled`, `check_for_app_update`, `install_app_update`, `open_project_link`, `reboot_router`                                                                                                                                                                                                                                        | Encrypted admin password + keychain sync, tray, Rust-gated native toasts, OS login `--minimized`, opt-in minisign updater, allowlisted links                                                                                                                         |

### Session Expiry & Auto-Relogin

ZTE F670L web sessions time out after ~5 minutes of inactivity. Whenever a `menuData` call detects `<IF_ERRORSTR>SessionTimeout</IF_ERRORSTR>`, the Rust adapter transparently re-authenticates once using the active in-memory session credentials and retries the request before surfacing an error to the UI.

---

## 5. Project Structure

```text
zeddeck/
├── .github/workflows/
│   ├── ci.yml                      # 5-job parallel cached CI (frontend + 3-OS Rust matrix)
│   └── release.yml                 # Tag/manual cross-platform release workflow (+ conditional minisign signing & latest.json)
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
│   ├── main.tsx                    # React entry; lazily mounts dev-only DevSimulator behind import.meta.env.DEV (stripped from dist/)
│   ├── index.css                   # Ordered CSS entry importing src/styles/*
│   ├── App.tsx                     # Root router state, keyboard shortcuts, Web Audio gesture unlock, tray sync, opt-in update check & alerts
│   ├── styles/
│   │   ├── tokens.css              # @theme inline + Dark & Light neutral console tokens
│   │   ├── base.css                # Base reset, color-scheme, selection, reduced-motion
│   │   └── scrollbars.css          # Theme-aware desktop scrollbars
│   ├── config/
│   │   └── app.ts                  # Centralized APP_CONFIG identity, defaults, compatibility metadata & allowlisted links
│   ├── dev/                        # Dev-only offline UI & stateful IPC sandbox (dev-simulator-mount.tsx, ipc/, scenarios/, actions/, ui/, __tests__/; mocks all 61 IPC commands; hidden during real live sessions, isolated via storage-scope.ts, hidden under WebDriver, stripped from dist/)
│   ├── types/
│   │   └── router.ts               # Mirror of Rust IPC structs
│   ├── hooks/
│   │   ├── use-theme.ts            # Dark/Light external store + localStorage persistence
│   │   ├── use-router-polling.ts   # Visibility-aware configurable polling lifecycle (10s/15s/30s/60s)
│   │   ├── use-unknown-device-alerts.ts # Seen-MAC baseline & Rust native toast / browser fallback dispatch
│   │   ├── use-keyboard-shortcuts.ts    # Global `Ctrl/Cmd+K` (Global Search), `/` (local-first fallback), `Ctrl/Cmd+R`, `1`–`5` shortcuts (input/dialog-safe)
│   │   ├── use-debounced-value.ts
│   │   └── use-copy-to-clipboard.ts
│   ├── lib/
│   │   ├── utils.ts                # shadcn cn() helper
│   │   ├── tauri-api.ts            # 61 typed wrappers around invoke()
│   │   ├── router-capabilities.ts  # `resolveRouterCapabilities`, `hasRouterCapability`, `getRouterModelLabel` & ZTE Lua V9+ defaults
│   │   ├── storage-scope.ts        # Live vs. Demo storage isolation ("live" -> localStorage, "demo" -> ephemeral in-memory Map)
│   │   ├── global-search.ts        # Pure zero-React capability-aware searchable registry (16 sections, 6 safe actions), NavigationTarget types & ranked index
│   │   ├── notifications.ts        # Unified ISP-agnostic Notification Center model (9 types, 6 categories), `isNotificationCategorySupported`, nickname-aware `resolveNotificationDescription`, preferences & scoped persistence (max 50)
│   │   ├── notification-sound.ts   # Pure Web Audio API synthetic sound engine (console/soft/crisp, 350ms burst throttle, jsdom no-op)
│   │   ├── validators.ts           # MAC auto-format, gateway normalization, `validateLoginPath`/`normalizeLoginPath`, UTF-8 byte/ASCII, schedule/RSSI/port/target & password guards
│   │   ├── formatters.ts           # Uptime, counts, gateway host & actionable error guidance (incl. `unsupportedRouter` & `unsupportedFeature`)
│   │   ├── platform.ts             # Cross-platform OS & keychain label detection
│   │   ├── device-display.ts       # Quiet monochrome interface metadata, RSSI formatter & shared `resolveDeviceDisplayName` (nickname -> hostname -> fallback)
│   │   ├── device-labels.ts        # Local custom device nicknames (MAC -> label)
│   │   ├── device-events.ts        # Bounded local device activity log, RFC-4180 CSV/JSON export & validated local backup
│   │   ├── local-download.ts       # Shared local Blob text/JSON/CSV download & `YYYY-MM-DD` filename date stamp helper
│   │   ├── unknown-device-alerts.ts # Pure scoped known-MAC persistence & desktop notification helpers
│   │   └── telemetry-history.ts    # Immutable 40-sample ring buffer for CPU/Mem & LAN/Wi-Fi RX/TX byte-rate sparklines
│   ├── stores/
│   │   └── router-store.ts         # Cross-feature Zustand session, multi-profile, deep-link tab, Global Search, Notification Center, telemetry & dashboard state
│   ├── components/
│   │   ├── project-links.tsx       # Allowlisted Open Source (GitHub) & Buy me a coffee links
│   │   ├── sparkline.tsx           # Lightweight memoized SVG sparkline using semantic CSS tokens
│   │   ├── theme-toggle.tsx        # Dark / Light segmented, icon & button theme switcher
│   │   ├── time-select-field.tsx   # Shared 24-hour HH:MM Radix Select picker (used by Wi-Fi & Access Control)
│   │   ├── unsupported-capability-alert.tsx # Shared passive `<Alert variant="caution">` (`role="note"`) capability notice + ISP-agnostic superadmin phrasing helper
│   │   ├── brand/zeddeck-logo.tsx  # Custom ZedDeck ceramic pill brand mark
│   │   ├── ui/                     # 18 shadcn/ui (Radix) primitives ONLY (alert, badge, button, card, checkbox, command, dialog, input, label, popover, progress, scroll-area, select, separator, switch, table, tabs, tooltip)
│   │   └── layout/                 # Fixed h-dvh banner-free AppShell, Sidebar (+ GatewaySyncDock w/ sync-error indicator), TopBar (+ Global Search trigger, NotificationCenter popover, ThemeToggle), GlobalSearchDialog, pinned Footer
│   └── features/
│       ├── connect/                # Flat (8 files + __tests__/): 2-column split Login, hardware-console LAN schematic hero, multi-router Quick Connect (w/ loginPath badges), manual form + collapsed Advanced loginPath toggle
│       ├── overview/               # Metric cards, Router Info + CPU/Mem sparklines, capability-gated Fiber / PON Optical Signal card, WAN/LAN + local RX/TX throughput strip, capability-gated Router Power
│       ├── devices/                # Core table/view + index.ts, capability-gated dhcp/ (Pool/DNS & Static Leases), details/ (Inspect + WoL + Reserve IP), activity/ (Recent Activity log)
│       ├── wifi/                   # wifi-view.tsx + index.ts, capability-gated networks/ (SSID + VAP isolation/max-clients + offline QR), advanced/ (Radio/RF Channel & Power/Schedule/Band Steering), scanner/ (Nearby Scan)
│       ├── parental/               # parental-view.tsx + index.ts, capability-gated mac-filter/, scheduled-blocking/, port-forwarding/, security-upnp/ (Firewall/Anti-DoS, DMZ, UPnP, DDNS), url-filter/, quick-block/
│       └── system/                 # system-view.tsx + index.ts, general/ (Hardware + Adapter, Profiles w/ loginPath & Admin Password, Preferences, Notifications & Sound, Power), diagnostics/ (This PC + dynamic Router model), logs/ (Syslog), updates-backup/
└── src-tauri/
    ├── Cargo.toml                  # Tauri v2 (tray-icon + 4 Rust-only plugins), target-specific keyring, pure-Rust ZTE crypto
    ├── tauri.conf.json             # Window geometry, strict local-only CSP & updater endpoint config
    ├── capabilities/default.json   # Minimal core:default capability (zero direct WebView plugin surface)
    └── src/
        ├── main.rs
        ├── lib.rs                  # Tauri Builder, 4 plugin registrations, 61 commands, tray/--minimized setup & exit logout hook
        ├── state.rs                # Managed AppState & multi-profile profiles.json store (auto-migrating legacy profile.json; optional loginPath & adapterId)
        ├── tray.rs                 # Native system tray menu, status label & minimize-to-tray state
        ├── notifications.rs        # Rust-gated native OS toast notifications (sanitization + 2s burst throttle)
        ├── updater.rs              # Privacy-first minisign-verified GitHub Releases updater (never auto-checks in Rust)
        ├── wol.rs                  # Pure-Rust 102-byte Wake-on-LAN UDP magic packet sender (RFC1918/broadcast scoped)
        ├── diagnostics.rs          # Shell-free local host Ping/DNS/Traceroute/GatewayLatency with validation & cooldown throttle
        ├── error.rs                # Typed RouterError enum (12 variants, incl. UnsupportedRouter & UnsupportedFeature)
        ├── models.rs               # Normalized serde structs (incl. RouterCapabilities; redacted Debug)
        ├── security.rs             # RFC1918 + .no_proxy() HTTP client, OS keyring, input & validate_login_path validators
        ├── commands.rs             # 61 #[tauri::command] handlers (dispatched through adapters/registry.rs)
        └── adapters/
            ├── mod.rs              # RouterAdapter trait (49 methods; UnsupportedFeature defaults)
            ├── registry.rs         # Registered adapter descriptors, non-destructive probe_gateway() & create_adapter()
            └── zte_f670l/
                ├── mod.rs          # ZteF670lAdapter (zte_lua_v9: menuView priming, retry, graceful _tag 404 -> UnsupportedFeature, core flows)
                ├── auth.rs         # login_token, SHA-256, _sessionTOKEN, 3-layer login portal resolution (explicit -> ISP table w/ 404 fallback -> /), logout
                ├── controls.rs     # WLAN MAC filter, Port Forwarding, PON Optical telemetry, Wi-Fi radio/schedule/band steering/advanced, RF scan, admin password
                ├── controls_lan.rs # DHCP pool/LAN DNS, DHCP static leases, manual Wi-Fi RF channel/width/TX power
                ├── controls_security.rs # Firewall level, Anti-DoS, DMZ Host, UPnP IGD & URL Filtering
                ├── controls_system.rs   # Router-side Ping/Traceroute, Router System Logs & Dynamic DNS (DDNS)
                ├── crypto.rs       # Shell commConf/RSA auto-detection (preserving PLDT encrypted defaults), AES-256-CBC, RSA-2048 PKCS#1 v1.5, Check header
                ├── xml.rs          # quick-xml parsers + unit tests (redacted Debug)
                └── fixtures/       # 29 anonymized XML test fixtures
```
