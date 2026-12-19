# ZEDDECK — Implementation Plan

> Phased build checklist for **ZedDeck** from project scaffold through `v1.0.0`, `v1.1.0`, and `v1.2.0` multi-ISP/multi-router foundation.

---

## Phase 0 — Project Scaffold & Toolchain Setup (Complete)

- [x] Scaffold Tauri v2 + React 19 + Vite 8 + TypeScript 6 project at repository root.
- [x] Configure Tailwind CSS v4 (`@tailwindcss/vite`), path alias `@/*`, and `shadcn/ui` (`new-york` / Radix UI `radix-ui`, `lucide-react`) with core primitives (`button`, `card`, `input`, `label`, `badge`, `tabs`, `switch`, `dialog`).
- [x] Install Rust (`rustc 1.100.1` / `cargo 1.100.1`) and Visual Studio C++ Build Tools 2026 (`18.13.1`).
- [x] Verify clean builds: `pnpm build` (0 errors, 0 warnings) and `cargo check` in `src-tauri/`.
- [x] Create `AGENTS.md` and `docs/` blueprint documentation suite.

---

## Phase 1 — ZTE F670L Protocol Capture & Rust Client Core (Complete)

- [x] Capture anonymized XML response samples & form schemas from live `https://192.168.1.1`.
- [x] Add Rust crates to `src-tauri/Cargo.toml`: `reqwest` (`cookies`, `rustls-tls`, `json`), `quick-xml`, `sha2`, `hex`, `keyring`, `tokio`, `thiserror`, `url`, `base64`.
- [x] Implement `src-tauri/src/security.rs`, `models.rs`, `error.rs`, `adapters/mod.rs` (`RouterAdapter`), and `adapters/zte_f670l/{auth,xml,mod}.rs`.
- [x] Add Rust unit tests using anonymized XML fixtures under `adapters/zte_f670l/fixtures/`.

---

## Phase 2 — Tauri IPC Commands & Session Lifecycle (Complete)

- [x] Implement `src-tauri/src/state.rs`, `commands.rs`, exit logout hook (`RunEvent::Exit`) in `lib.rs`, and typed frontend IPC bridge (`src/types/router.ts`, `src/lib/tauri-api.ts`, `src/lib/validators.ts`).
- [x] Verify end-to-end live login + device fetch via `pnpm.cmd tauri dev` against `https://192.168.1.1`.

---

## Phase 3 — Desktop App Shell & Connect Flow (Complete)

- [x] Apply modular `src/styles/{tokens,base,scrollbars}.css` architecture (imported via `src/index.css`).
- [x] Add `zustand` and additional shadcn/ui primitives (`alert`, `checkbox`, `scroll-area`, `separator`, `table`, `tooltip`).
- [x] Build **Connect Screen** (`src/features/connect/`), **App Shell** (`src/components/layout/`), `src/stores/router-store.ts`, and `src/hooks/use-router-polling.ts`.

---

## Phase 4 — Overview & Connected Devices (Complete)

- [x] Add shared hooks (`use-debounced-value.ts`, `use-copy-to-clipboard.ts`), band display metadata (`src/lib/device-display.ts`), and MAC-keyed device nickname store (`src/lib/device-labels.ts`).
- [x] Build **Overview** (`src/features/overview/`) and **Connected Devices** (`src/features/devices/`) with debounced + `useDeferredValue` search, band filter, memoized zero-CLS rows, Copy IP/MAC, and inline nickname editing.

---

## Phase 5 — Wi-Fi Controls & System Actions (Complete)

- [x] Build **Wi-Fi Management** (`src/features/wifi/`) with 2.4 GHz / 5 GHz cards, client + Rust validation, and redacted diff confirmation modal.
- [x] Build **System View** (`src/features/system/`) with hardware metadata, masked-by-default serial reveal/copy, **Reboot Router**, **Forget Saved Credentials**, and **Disconnect**.

---

## Phase 5.5 — Verified Wi-Fi Crypto, Parental Controls & Cross-Platform Support (Complete)

- [x] Implement exact live-verified ZTE F670L `getEncode` (AES-256-CBC `ZeroPadding`), `setEncode` (AES-256-CBC + RSA-2048 PKCS#1 v1.5 `encode` field), and `IntegCheck` (`Check` header).
- [x] Implement Parental Controls / MAC Blocking (`firewall_parentctrl_lua.lua`) end-to-end with dual validation and self-lockout warnings.
- [x] Enable cross-platform OS keychain support (`windows-native`, `apple-native`, `sync-secret-service` + `crypto-rust`), OS-aware UI labels (`src/lib/platform.ts`), and cross-platform CI (`.github/workflows/ci.yml`).

---

## Phase 5.6 — Full ZTE F670L Control Suite (#1–#7) (Complete)

- [x] **#1 WLAN MAC Filtering (`wlanAdvanced`):** Per-SSID `No Filter` / `Black List` / `White List` policies, rules table, dual-band rule creation, and unified quick Block/Unblock from `Devices`.
- [x] **#2 Wi-Fi Radio & Advanced Controls:** Master 2.4G/5G radio power, Band Steering, AP Isolation, WPS toggle, and Automatic Channel Scan.
- [x] **#3 Surrounding Wi-Fi Scanner:** On-demand 2.4G/5G surrounding RF analyzer sorted by RSSI.
- [x] **#4 WAN & Ethernet Port Telemetry:** WAN IPv4/IPv6/Gateway/DNS/uptime + `LAN1`–`LAN4` link speed & RX/TX counters in Overview.
- [x] **#5 Router Admin Password Change (`accountMgr`):** Verified AES-256-CBC + RSA-2048 encryption + automatic OS keychain sync.
- [x] **#6 Local Offline Wi-Fi QR Code Share:** 100% local in-browser Wi-Fi QR modal with PNG download.
- [x] **#7 Cross-Platform System Tray & Unknown-Device Alerts:** Native system tray (`src-tauri/src/tray.rs`), `minimize_to_tray`, live connected-device count label, and `useUnknownDeviceAlerts()`.
- [x] Registered all 26 core router Tauri IPC commands (27 total with Phase 6 `open_project_link`) with 1:1 Rust ↔ TypeScript parity and 16 anonymized XML fixtures.

---

## Phase 6 — Testing, CI Hardening, UI/UX Redesign, Privacy Audit & `v1.0.0` Public Launch (Complete)

- [x] Configure full automated testing, Git hooks, and parallel cached CI (`vitest` + V8, Playwright Chromium E2E, `lefthook.yml`, 5-job parallel cached `.github/workflows/ci.yml`, cross-platform `.github/workflows/release.yml`).
- [x] Design custom ZedDeck brand icon/logo (`#3F` Tactile Ceramic Pill), generate Tauri icon bundle (`pnpm.cmd tauri icon`), wire `<ZedDeckLogo />`, and remove starter Vite/Tauri icons.
- [x] Run `$audit-privacy` end-to-end verification (strict local-only Tauri v2 CSP in `src-tauri/tauri.conf.json`, `.no_proxy()` LAN proxy guardrail in `src-tauri/src/security.rs`, redacted `Debug` on sensitive structs, zero-cloud & zero-plaintext-credential audit).
- [x] Complete full **UI/UX Redesign & Dark/Light Mode Overhaul**:
  - Neutral Carbon/Zinc Dark (default) + Paper/Zinc Light themes (`index.html` anti-FOUC script, `src/hooks/use-theme.ts`, `src/components/theme-toggle.tsx`, `src/styles/tokens.css`) with neutral focus rings, high-contrast monochrome CTAs, quiet monochrome interface badges, and strictly reserved status/warning/destructive tokens.
  - 2-column Login split layout (`ConnectHeroVisual` hardware-console LAN schematic + `Quick Connect` + `Sign in to Router`), grouped Sidebar (`Monitor`, `Network`, `System`) with unified `GatewaySyncDock` (`StatusPill`, ticking `Updated …`, `Auto` switch, `Refresh` button), redesigned `TopBar` (`<h1>` + top-right `ThemeToggle` aligned identically with Login), unified passive caution/lockout callouts (`<Alert variant="caution">` / `<Alert variant="caution-destructive">`, `role="note"`), fixed `h-dvh` `AppShell` with bottom-pinned persistent footer + allowlisted `open_project_link`, balanced Overview with shadcn `Progress` meters + collapsible secondary WAN interfaces + calm Router Power strip, unambiguous `destructive-outline` table actions, tactile Access Control segmented filter controls + shadcn Radix `Select` SSID/24-hour time pickers, MAC auto-formatting (`formatMacAddressInput`) & live inline validation, and System Appearance toggle.
- [x] Complete **v1.0.0 Code Cleanup, Metadata Centralization, Visual Assets & Group 1 + Port Forwarding Graduation**:
  - Centralized app identity, compatibility metadata, defaults, and allowlisted project links in `src/config/app.ts` (`APP_CONFIG` + `src/config/__tests__/app.test.ts`), pruned unused packages/capabilities/dead CSS, and fixed `src-tauri/Cargo.toml` WiX MSI ASCII description.
  - Shipped 4 Rust-only plugins (`opener`, `notification`, `autostart`, `updater`) with `capabilities/default.json` strictly `["core:default"]` and automatic `/PLDTadminLogin` superadmin login, Port Forwarding, Multi-Router Saved Profiles (`profiles.json`), Wi-Fi Radio Sleep Schedule, Band Steering RSSI/Load-Balance Tuning, Per-SSID VAP Isolation & Max Clients (`1..=64`), Device Details Dialog + Wake-on-LAN (`UDP :9`) + Local Device Activity Log + CSV/JSON export, Local CPU/Memory/LAN/Wi-Fi RX/TX Sparklines, Shell-Free Local Host Diagnostics, Native OS Toast Notifications, Launch at OS Login (`--minimized`), Configurable Auto-Refresh (`10s`/`15s`/`30s`/`60s`), Global Keyboard Shortcuts, Privacy-First Minisign-Verified Updates, and Schema-Validated Zero-Secrets Local JSON Backup.
  - Configured GitHub Actions minisign updater signing secrets (`TAURI_SIGNING_PRIVATE_KEY`, `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`, `ZEDDECK_UPDATER_PUBKEY`), `finalize-release` (`SHA256SUMS.txt` + optional VirusTotal v3 scans via `VIRUSTOTAL_API_KEY`), and bundle identifier `com.zeddeck.desktop`.
- [x] Bump version to `1.0.0` across `package.json`, `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock`, and `src-tauri/tauri.conf.json` and verify local desktop packaging (`pnpm.cmd tauri build`).
- [x] Switch repository visibility to Public and publish the `v1.0.0` tag (`44` IPC commands) with signed cross-platform GitHub Release bundles, `SHA256SUMS.txt`, and `latest.json` via `.github/workflows/release.yml`.

---

## Phase 7 — `v1.1.0` Release: Group 2 ZTE F670L Suite, Global Search & Notifications, Visual Refresh & Packaging

- [x] Complete all **8 implementable Group 2 ZTE F670L capabilities** (`61` Tauri IPC commands, `46` `RouterAdapter` methods, `29` anonymized XML fixtures):
  - Read-only **Fiber / PON Optical Signal Health** (`optical_info_lua.lua`), **DHCP Pool / LAN DNS & Static Leases** (`lanMgrIpv4`, incl. 1-click Reserve IP from Device Details), **Manual Wi-Fi RF Channel, Width (`Auto`/`20MHz`/`40MHz`/`80MHz`) & TX Power (`20%`–`100%`)** (`wlan_wlanbasicadconf_lua.lua` with Auto + 5 GHz Skip DFS), **Firewall Level (`Low`/`Medium`/`High`), Anti-DoS (`1..=65535`), DMZ Host, UPnP IGD & Dynamic DNS (`ddns` with `setEncode` password encryption, never echoed)**, **URL Filtering** (`filterCriteria` `Disabled`/`Black List`/`White List`), and **Router-Side Ping / Traceroute (`networkDiag`, 15s bounded poll / 16 KB cap) & Router System Logs (`logMgr`, sanitized 500 lines / 64 KB cap)** — all gracefully gated with calm privilege notices on standard `admin`.
- [x] Polish **System → General** stacked full-width layout, arrow-free rounded cross-platform scrollbars (`src/styles/scrollbars.css`), single-row 5-tab Access Control bar, responsibility-grouped feature folders (`devices/{dhcp,details,activity}`, `wifi/{networks,advanced,scanner}`, `parental/{mac-filter,scheduled-blocking,port-forwarding,security-upnp,url-filter,quick-block}`, `system/{general,diagnostics,logs,updates-backup}` with shared `src/components/time-select-field.tsx`), refreshed `1280×800` 6-screenshot gallery (`docs/assets/screenshots/*.webp`), and Vite 8 Rolldown `codeSplitting.groups` + `React.lazy` splitting (`vite.config.ts`, `AppShell`, non-landing views, and `GlobalSearchDialog` + `vendor-cmdk` lazy-loaded; `index.js` `~27 kB`, largest chunk `feature-parental` `~275 kB`, every chunk well under `500 kB`, 0 build warnings).
- [x] Ship **Global Search (`Ctrl/Cmd+K`)**, **Monochrome Notification Center Dropdown**, and **Synthetic Web Audio Notification Sounds** ([docs/global-search-and-notifications.md](global-search-and-notifications.md)): pure zero-React `searchGlobalIndex` (`16` sections, `6` safe quick actions, live devices & Wi-Fi SSIDs), banner-free `<main>` with TopBar `BellIcon` popover (`9` types, `6` categories, max `50`, scoped storage) + Sidebar `GatewaySyncDock` sync-error indicator, zero-asset Web Audio API cues (`console`/`soft`/`crisp`, 350ms throttle, zero CSP changes), dedicated **System → General → Notifications & Sound** card, and backward-compatible v1 Local Backup support.
- [x] Add branded 24-bit Windows WiX/NSIS installer artwork (`src-tauri/icons/windows/*.bmp`), enable macOS in-app updater bundles (`--bundles dmg,app`) in `.github/workflows/release.yml`, and consolidate the dev-only **Dev Simulator** (`src/dev/`, mocking all `61` IPC commands, isolated via `src/lib/storage-scope.ts`, hidden during real live sessions and stripped from production `dist/`) into 4 unified tabs (`Session`, `Alerts`, `Telemetry`, `System`).
- [x] Complete full pre-release **Performance, Privacy/Security, History, Dead-Code & Documentation Audit**:
  - Eliminated 10 redundant router HTTP GETs via `get_primed_menu_data_pair()`, added full Group 2 Zustand in-flight deduplication/throttling, broke sole circular import (`src/lib/unknown-device-alerts.ts`), pruned unused standalone `get_parental_controls` IPC command (`62` → `61`) & dead `<main>` banner store state (`notifiedUnknownMacs` bounded private `Set`), paused `LastSyncedText` 10s interval when hidden in tray, deleted gitignored live router captures (`docs/zte-*.local.json`), stripped personal local paths from tracked docs, verified zero leaked secrets across all commits/fixtures/assets, and synchronized all documentation.
  - Verified full suite: **139/139** Rust unit tests, **180/180** Vitest frontend unit tests (**23 test files**), **40/40** Playwright E2E tests (**6 spec files**), `typecheck`, `oxlint`, `tailwind-lint`, `oxfmt`, `build` (0 warnings), `cargo fmt --check`, `cargo check --tests`, and `cargo clippy --all-targets -- -D warnings`.
- [x] Refresh `docs/assets/screenshots/*.webp` (and verify/refresh `docs/assets/cover-*.webp`) for `v1.1.0` so README and release visuals match the latest app UI (TopBar Global Search + monochrome Notification Center bell, banner-free layout, and **System → General → Notifications & Sound**). _(Repeat this visual asset refresh before cutting every future version release.)_
- [x] Bump version from `1.0.0` to `1.1.0` across `package.json`, `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock`, and `src-tauri/tauri.conf.json`.
- [x] Tag and push `v1.1.0` (`git tag v1.1.0 && git push origin v1.1.0`) and publish signed cross-platform GitHub Release bundles (16 assets), public CDN `latest.json`, and `SHA256SUMS.txt`.
- [x] Live-test the in-app minisign-verified auto-updater upgrading an installed `v1.0.0` build to `v1.1.0` (verified end-to-end).

---

## Phase 8 — `v1.2.0` Release: Multi-ISP ZTE Lua/XML (`V9+`) & Multi-Router Foundation (Complete — `v1.2.x` Capture-Gated Vendor Adapters Planned)

> Detailed engineering blueprint: [docs/multi-router-v1.2.md](multi-router-v1.2.md). Hard cap for `v1.2.x`: max 3 ISP GPON router families (**ZTE Lua/XML `V9+`**, **Huawei `HG8145V5`/`EG8145V5`**, **FiberHome `HG6245D`/`AN5506`**), fixture-verified only.

- [x] **Core Contracts & Security Validation:**
  - Added normalized `RouterCapabilities` struct across Rust (`src-tauri/src/models.rs`) and TypeScript (`src/types/router.ts`, `src/lib/router-capabilities.ts`) plus `RouterError::UnsupportedRouter` and `RouterError::UnsupportedFeature`.
  - Added strict `validate_login_path` / `validateLoginPath` validation (`src-tauri/src/security.rs` & `src/lib/validators.ts`) and optional non-sensitive `loginPath` + `adapterId` persistence in `profiles.json` (`SavedRouterProfile`, backward-compatible).
  - Added `src-tauri/src/adapters/registry.rs` with non-destructive `probe_gateway()` auto-detection (RFC1918 + `.no_proxy()` + `Policy::none()`, zero credentials sent) and `create_adapter()` factory, and extended `RouterAdapter` to `49` methods with `UnsupportedFeature` defaults.
- [x] **Generalized ZTE Lua/XML (`V9+`) Multi-ISP Adapter:**
  - Replaced hardcoded PLDT portal checks in `auth.rs` with 3-layer login portal resolution (explicit `loginPath` override → data-driven ISP portal map with `404` fallback → `/` root default).
  - Supported HTTP/HTTPS RFC1918 gateways, shell `commConf`/RSA auto-detection (preserving PLDT encrypted defaults), and graceful `_tag` `404` → `UnsupportedFeature` fallback across non-PLDT `F670L` and sibling `V9+` models (`F670`, `F680`, `F6600P`, `F6605P`) while keeping all 29 PLDT fixtures passing.
- [x] **Frontend & Dev Simulator Capability Support:**
  - Added collapsed **Advanced → Login Portal Path** input on the Connect screen, `loginPath` badges/editor on System Saved Profiles, and detected adapter metadata in **System → General → Hardware & Firmware**.
  - Wired `RouterCapabilities` gating (`<UnsupportedCapabilityAlert>` using `<Alert variant="caution">` / `role="note"`), runtime `unsupportedFeature` capability propagation in `router-store.ts`, capability-aware Global Search filtering (`requiredCapability` / `requiredAnyCapabilities`), `isNotificationCategorySupported`, and ISP-agnostic router/privilege copy across all feature views and notifications.
  - Added multi-ISP (`PLDT F670L`, `Generic F6600P`, `Restricted ISP` 6/16 caps) and `UnsupportedRouter` fault presets to `src/dev/` and expanded Vitest & Playwright E2E coverage.
- [ ] **Capture-Gated Next Adapters (`v1.2.x`):**
  - Maintain the sanitized capture & fixture workflow in `CONTRIBUTING.md`.
  - Implement and fixture-test **Huawei `HG8145V5`/`EG8145V5`** and **FiberHome `HG6245D`/`AN5506`** adapters once anonymized captures are verified.
- [x] **Pre-Release Refresh, Version Bump & Verification (`v1.2.0`):**
  - Refreshed `docs/assets/screenshots/*.webp` for the `v1.2.0` UI, bumped version `1.1.0` → `1.2.0` across `package.json`, `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock`, and `src-tauri/tauri.conf.json`, synced release documentation, and verified full Rust (`157` tests) + Frontend (`225` Vitest tests) + E2E (`44` Playwright tests) gate for `v1.2.0`.
