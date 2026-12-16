# ZEDDECK — Implementation Plan

> Phased build checklist for **ZedDeck v1.0** from project scaffold through cross-platform verification, desktop packaging, and open-source release.

---

## Phase 0 — Project Scaffold & Toolchain Setup (Complete)

- [x] Scaffold Tauri v2 + React 19 + Vite 8 + TypeScript 6 project at `C:\Users\NOMER ISRAEL\OneDrive\Desktop\Projects\zeddeck`.
- [x] Configure Tailwind CSS v4 (`@tailwindcss/vite`), path alias `@/*`, and `shadcn/ui` (`new-york` / Radix UI `radix-ui`, `lucide-react`) with core primitives (`button`, `card`, `input`, `label`, `badge`, `tabs`, `switch`, `dialog`).
- [x] Install Rust (`rustc 1.100.1` / `cargo 1.100.1`) and Visual Studio C++ Build Tools 2026 (`18.13.1`).
- [x] Verify clean builds: `pnpm build` (0 errors, 0 warnings) and `cargo check` in `src-tauri/`.
- [x] Create `AGENTS.md` and `docs/` blueprint documentation suite.

---

## Phase 1 — ZTE F670L Protocol Capture & Rust Client Core (Complete)

- [x] Capture anonymized XML response samples & form schemas from live `https://192.168.1.1`:
  - `accessdev_landevs_lua.lua` (wired LAN clients) & `status_lan_info_lua.lua` (Ethernet port stats)
  - `wlan_client_stat_lua.lua` (Wi-Fi clients) & `wlan_wlanstatus_lua.lua`
  - `wlan_wlansssidconf_lua.lua` (WLAN SSID/password config read & `IF_ACTION=Apply` form schema)
  - `devmgr_statusmgr_lua.lua` (router metadata/uptime) & `logout_entry` (`IF_LogOff=1`)
- [x] Add Rust crates to `src-tauri/Cargo.toml`: `reqwest` (`cookies`, `rustls-tls`, `json`), `quick-xml`, `sha2`, `hex`, `keyring`, `tokio`, `thiserror`, `url`, `base64`.
- [x] Implement `src-tauri/src/security.rs` (RFC1918 private-IP gateway validator, LAN-scoped HTTP client, `keyring` OS credential wrapper, Wi-Fi input validators).
- [x] Implement `src-tauri/src/models.rs` and `src-tauri/src/error.rs` (typed domain structs with redacted `Debug` & structured errors).
- [x] Implement `src-tauri/src/adapters/mod.rs` (`RouterAdapter` trait) and `src-tauri/src/adapters/zte_f670l/`:
  - `auth.rs` (`login_entry` bootstrap, `login_token`, `SHA256(password + token)`, `logout_entry`, `_sessionTOKEN` extraction, error classification)
  - `xml.rs` (DRY `quick-xml` parsers for LAN clients, Wi-Fi clients, Wi-Fi SSID configs, router status/metrics)
  - `mod.rs` (`ZteF670lAdapter` with `menuView` priming, auto-relogin retry on `SessionTimeout`, Wi-Fi apply resilience, graceful Reboot privilege handling)
- [x] Add Rust unit tests using anonymized XML fixtures under `adapters/zte_f670l/fixtures/`.

---

## Phase 2 — Tauri IPC Commands & Session Lifecycle (Complete)

- [x] Implement `src-tauri/src/state.rs` (`AppState` with redacted `Debug`, bounded `best_effort_logout`, and non-sensitive `profile.json` store).
- [x] Implement `src-tauri/src/commands.rs` (`connect_router`, `connect_saved_router`, `disconnect_router`, `get_saved_profile`, `clear_saved_profile`, `fetch_dashboard_state`, `update_wifi_network`, `reboot_router`).
- [x] Wire managed `AppState` and clean best-effort logout on app exit (`RunEvent::Exit`) in `src-tauri/src/lib.rs`.
- [x] Create typed frontend IPC client and validators in `src/types/router.ts`, `src/lib/tauri-api.ts`, and `src/lib/validators.ts`.
- [x] Verify end-to-end live login + device fetch via `pnpm.cmd tauri dev` against `https://192.168.1.1`.

---

## Phase 3 — Desktop App Shell & Connect Flow (Complete)

- [x] Apply dark-first Carbon/Slate design tokens from `docs/design-system.md` in `src/styles/tokens.css` (imported via `src/index.css`).
- [x] Add `zustand` and additional shadcn/ui primitives (`alert`, `checkbox`, `scroll-area`, `separator`, `table`, `tooltip`).
- [x] Build **Connect Screen** (`src/features/connect/`): gateway input, username/password fields with show/hide toggle, OS keychain checkbox, saved-profile quick-connect, and actionable error alerts (wrong password, unreachable, session locked in another tab).
- [x] Build **App Shell** (`src/components/layout/`) & session state (`src/stores/router-store.ts`, `src/hooks/use-router-polling.ts`): fixed left sidebar, live status pill (`192.168.1.1`), last-synced timestamp, and manual/auto refresh controls.

---

## Phase 4 — Overview & Connected Devices (Complete)

- [x] Add shared hooks (`src/hooks/use-debounced-value.ts`, `src/hooks/use-copy-to-clipboard.ts`), band display metadata (`src/lib/device-display.ts`), and local MAC-keyed device nickname store (`src/lib/device-labels.ts`).
- [x] Build **Overview** (`src/features/overview/`): 4 equal-height click-through metric cards (Total, 5 GHz, 2.4 GHz, LAN) + router summary + quick actions + reusable `RebootConfirmDialog`.
- [x] Build **Connected Devices** (`src/features/devices/`):
  - Debounced + `useDeferredValue` search bar (matches nickname, hostname, IP, MAC) + segmented band filter (`All`, `5G`, `2.4G`, `LAN`)
  - Memoized zero-CLS table rows with monospace IP & MAC columns, 1-click Copy buttons, and subtle copied feedback
  - Inline keyboard-accessible local device nickname editor (`src/lib/device-labels.ts`, persisted by MAC address)

---

## Phase 5 — Wi-Fi Controls & System Actions (Complete)

- [x] Add `updateWifiNetwork` store action (`src/stores/router-store.ts`) and DRY `WIFI_BAND_META` / `getWifiBandMeta` helpers (`src/lib/device-display.ts`).
- [x] Build **Wi-Fi Management** (`src/features/wifi/`):
  - 2.4 GHz and 5 GHz network cards with SSID, password (show/hide + copy), Enable toggle, Hide SSID toggle, Band Steering note, and collapsible secondary SSID slots
  - Client + Rust validation (`1–32` byte SSID, `8–63` ASCII passphrase) with zero-`useEffect` override tracking
  - Confirmation `Dialog` showing redacted pending diff and disconnect warning before applying
- [x] Build **System View** (`src/features/system/`): router hardware/firmware/uptime metadata (masked-by-default serial reveal/copy), **Reboot Router** reusing `RebootConfirmDialog`, **Forget Saved Credentials**, and **Disconnect**.
- [x] Wire `<WifiView />` and `<SystemView />` into `src/components/layout/app-shell.tsx` and remove all placeholder code.

---

## Phase 5.5 — Verified Wi-Fi Crypto, Parental Controls & Cross-Platform Support (Complete)

- [x] Implement exact live-verified ZTE F670L `getEncode` (AES-256-CBC `ZeroPadding`), `setEncode` (AES-256-CBC + RSA-2048 PKCS#1 v1.5 `encode` field), and `IntegCheck` (`Check` header) in `src-tauri/src/adapters/zte_f670l/{crypto,xml,mod}.rs` (`aes`, `cbc`, `rsa`, `rand`).
- [x] Implement Parental Controls / MAC Blocking end-to-end (`parentCtrl` / `firewall_parentctrl_lua.lua`):
  - Normalized `ParentalControlAction`, `ParentalControlRule`, `ParentalControlPayload`, and `DashboardState.parental_controls`
  - Client + Rust MAC & schedule validation (`validate_mac_address`, `validate_parental_control_payload`, `validateMacAddress`, `validateParentalControlPayload`)
  - 3 new Tauri IPC commands (`get_parental_controls`, `save_parental_control`, `delete_parental_control` — 11 commands total) + anonymized `fixtures/parent_control.xml` (53 Rust unit tests passing)
  - **Access Control** workspace (`src/features/parental/`) wired into `AppShell` navigation (`ShieldBanIcon` + active rule badge) plus quick **Block / Unblock** actions in `Devices` with self-lockout confirmation dialogs
- [x] Enable full cross-platform OS keychain support in `src-tauri/Cargo.toml` (`windows-native`, `apple-native`, `sync-secret-service` + `crypto-rust`) and OS-aware keychain UI labels via `src/lib/platform.ts`.
- [x] Add cross-platform GitHub Actions CI workflow (`.github/workflows/ci.yml`: frontend verification + `windows-latest`, `macos-latest`, `ubuntu-latest` Rust matrix).
- [x] Synchronize `README.md`, `CONTRIBUTING.md`, and `docs/*` with verified crypto, Parental Controls, cross-platform support, and Supported vs. Deferred Controls.

---

## Phase 5.6 — Full ZTE F670L Control Suite (#1–#7) (Complete)

- [x] **#1 WLAN MAC Filtering (`wlanAdvanced`):** Implemented `wlan_macfilteraclpolicy_lua.lua` & `wlan_macfilterrule_lua.lua` in `src-tauri/src/adapters/zte_f670l/controls.rs`, dual client/Rust validation, per-SSID `No Filter` / `Black List` / `White List` controls (with whitelist lockout confirmation), searchable rules table with dual-band (`2.4G + 5G`) creation, unified **Access Control** 2-tab workspace, updated **Access Control** sidebar badge (active WLAN MAC rules + enabled scheduled rules), and unified **Devices** quick Block/Unblock (`Wi-Fi Blacklist` or `Scheduled Blocking`).
- [x] **#2 Wi-Fi Radio & Advanced Controls:** Implemented `wlan_wlanbasiconoff_lua.lua` (2.4G/5G master radio power with disconnect confirmation), `wlan_BandSteering_lua.lua` (Band Steering / `SSIDSync`), `isolation_model.lua` (Isolate All SSID / AP Isolation), `wlan_wps_lua.lua` (WPS toggle), and `wlan_chanel_refresh_lua.lua` (Automatic Channel Scan) in the Wi-Fi **Radio & Advanced** tab.
- [x] **#3 Surrounding Wi-Fi Scanner:** Implemented on-demand `wlanStaScanAP` / `wlan_sta_wlan_profile_lua.lua` (`ScanAP` / `ScanAP5g`, 30s timeout) RF analyzer in the Wi-Fi **Nearby Scan** tab sorted by RSSI.
- [x] **#4 WAN & Ethernet Port Telemetry:** Implemented `ethWanStatus` / `wan_internetstatus_lua.lua` (`TypeUplink=2&pageType=1`) and `status_lan_info_lua.lua` (`OBJ_PON_PORT_BASIC_STATUS_ID`) rendered in Overview's **WAN / Internet Uplink & Ethernet Ports (`LAN1`–`LAN4`)** card.
- [x] **#5 Router Admin Password Change:** Implemented `accountMgr` / `devauth_accountmgr_lua.lua` with verified AES-256-CBC + RSA-2048 encryption for both `Password` & `NewPassword`, redacted `Debug`, confirmation dialog, in-memory session password sync, and automatic OS keychain credential update.
- [x] **#6 Local Offline Wi-Fi QR Code Share:** Added `qrcode` (`1.5.4`) for 100% local in-browser Wi-Fi QR modal (escaped `WIFI:` payload, reveal toggle, PNG download, zero network calls) on every Wi-Fi card.
- [x] **#7 Cross-Platform System Tray & Unknown-Device Alerts:** Added `src-tauri/src/tray.rs` (`tauri` `tray-icon` feature, `minimize_to_tray`, live connected-device tray label synced from `src/App.tsx`, clean `Quit ZedDeck` logout), `src/hooks/use-unknown-device-alerts.ts`, **Desktop Preferences** card in System, and dismissible inline amber alert banner in `src/components/layout/app-shell.tsx`.
- [x] Registered all 26 Tauri IPC commands with 1:1 Rust ↔ TypeScript parity, 16 anonymized XML fixtures, and 68 passing Rust unit tests.

---

## Phase 6 — Testing, CI Hardening, Release Polish, Brand Icon, Privacy Audit & Packaging

- [x] Add comprehensive `README.md`, `LICENSE` (MIT), `CONTRIBUTING.md`, cross-platform CI (`.github/workflows/ci.yml`), and synchronized `docs/*` for Features #1–#7.
- [x] Configure full automated testing, Git hooks, and parallel cached CI:
  - Vitest + V8 coverage (`pnpm test`, `pnpm test:coverage`) covering validators, formatters, device labels, Wi-Fi diff/QR, parental/MAC helpers, Zustand router store, and unknown-device alerts
  - Playwright Chromium E2E suite (`pnpm test:e2e`) with stateful mock Tauri IPC harness covering Connect, Overview, Devices, Access Control, Wi-Fi, and System flows
  - Lefthook parallel `pre-commit` (`oxlint`, `tailwind-lint`, `oxfmt`, `rustfmt`) and `pre-push` (`typecheck`, `pnpm test`, `cargo test`, `cargo clippy`) Git hooks (`lefthook.yml`, bypassable via `LEFTHOOK=0`)
  - 5-job parallel cached GitHub Actions CI (`frontend-quality`, `frontend-unit`, `frontend-build`, `frontend-e2e`, and 3-OS `rust-core` matrix) + `ci-pass` aggregate gate (`.github/workflows/ci.yml`) with pnpm store, Playwright Chromium, and `swatinem/rust-cache` caching
- [x] Perform final UI/UX visual & interaction polish pass across all 6 views (`emil-design-eng`, `break-ui` worst-case stress test + `e2e/stress-and-a11y.spec.ts`, `frontend-a11y` heading/keyboard/contrast fixes, zero `transition-all`, Vitest `pool: "vmThreads"`, 60 frontend unit tests, 14 Playwright E2E tests).
- [x] Design custom ZedDeck brand icon/logo (`#3F` Tactile Ceramic Pill), generate Tauri icon bundle (`pnpm.cmd tauri icon`), wire `<ZedDeckLogo />` into Connect & Sidebar, and replace starter `public/vite.svg` & `public/tauri.svg`.
- [x] Run `$audit-privacy` end-to-end check (zero-cloud, zero-plaintext-credential, zero-log-leak verification, strict local-only Tauri v2 CSP in `src-tauri/tauri.conf.json`, `.no_proxy()` LAN proxy guardrail in `src-tauri/src/security.rs`, redacted `Debug` on `ZteXmlDocument` & `AccountUserRaw`, 69 Rust unit tests).
- [x] Capture dark-mode app screenshots (`docs/assets/screenshots/{overview,devices,wifi,access-control}.webp`), add Screenshots gallery to `README.md`, create cross-platform `.github/workflows/release.yml`, and bump version to `1.0.0` across `package.json`, `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock`, and `src-tauri/tauri.conf.json`.
- [x] Verify local `v1.0.0` desktop packaging (`pnpm.cmd tauri build` — NSIS `.exe` + `.msi`), live `pnpm run tauri dev`, and post-build workspace cleanup.
- [ ] Switch repository visibility to Public and push `v1.0.0` tag to publish cross-platform GitHub Release bundles via `.github/workflows/release.yml`.
