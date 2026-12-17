# ZEDDECK — Implementation Plan

> Phased build checklist for **ZedDeck v1.0** from project scaffold through UI/UX redesign, cross-platform verification, desktop packaging, and open-source release.

---

## Phase 0 — Project Scaffold & Toolchain Setup (Complete)

- [x] Scaffold Tauri v2 + React 19 + Vite 8 + TypeScript 6 project at `C:\Users\NOMER ISRAEL\OneDrive\Desktop\Projects\zeddeck`.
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

## Phase 6 — Testing, CI Hardening, UI/UX Redesign, Privacy Audit, Cleanup & Release Packaging

- [x] Configure full automated testing, Git hooks, and parallel cached CI (`vitest` + V8, Playwright Chromium E2E, `lefthook.yml`, 5-job parallel cached `.github/workflows/ci.yml`, cross-platform `.github/workflows/release.yml`).
- [x] Design custom ZedDeck brand icon/logo (`#3F` Tactile Ceramic Pill), generate Tauri icon bundle (`pnpm.cmd tauri icon`), wire `<ZedDeckLogo />`, and remove starter Vite/Tauri icons.
- [x] Run `$audit-privacy` end-to-end verification (strict local-only Tauri v2 CSP in `src-tauri/tauri.conf.json`, `.no_proxy()` LAN proxy guardrail in `src-tauri/src/security.rs`, redacted `Debug` on `ZteXmlDocument` & `AccountUserRaw`, zero-cloud & zero-plaintext-credential audit).
- [x] Complete full **UI/UX Redesign & Dark/Light Mode Overhaul**:
  - Neutral Carbon/Zinc Dark (default) + Paper/Zinc Light themes (`index.html` anti-FOUC script, `src/hooks/use-theme.ts`, `src/components/theme-toggle.tsx`, `src/styles/tokens.css`) with neutral focus rings, high-contrast monochrome CTAs, quiet monochrome interface badges, and strictly reserved status/warning/destructive tokens.
  - 2-column Login split layout (`ConnectHeroVisual` hardware-console LAN schematic + `Quick Connect` + `Sign in to Router`), grouped Sidebar (`Monitor`, `Network`, `System`) with unified `GatewaySyncDock` (`StatusPill`, ticking `Updated …`, `Auto` switch, `Refresh` button), redesigned `TopBar` (`<h1>` + top-right `ThemeToggle` aligned identically with Login), unified passive caution/lockout callouts (`<Alert variant="caution">` / `<Alert variant="caution-destructive">`, `role="note"`, borderless left-accented notice bar separated by a hairline divider from interactive controls), fixed `h-dvh` `AppShell` with bottom-pinned persistent footer + allowlisted `open_project_link` (`Open Source` & `Buy me a coffee`), balanced Overview with shadcn `Progress` meters + collapsible secondary WAN interfaces + calm Router Power strip, unambiguous `destructive-outline` table actions, tactile Access Control segmented filter controls + shadcn Radix `Select` SSID/24-hour time pickers, MAC auto-formatting (`formatMacAddressInput`) & live inline validation, and System Appearance toggle.
- [x] Complete **Final Code Cleanup, Metadata Centralization, Visual Assets & Documentation Sync**:
  - Centralized app identity, compatibility metadata, defaults, and allowlisted project links in `src/config/app.ts` (`APP_CONFIG` + `src/config/__tests__/app.test.ts`).
  - Pruned unused `@tauri-apps/plugin-opener` JS package, `opener:default` WebView capability (keeping `tauri-plugin-opener` strictly Rust-side via allowlisted `open_project_link`), unused `@testing-library/user-event`, legacy unused password-field stub, duplicate UTF-8 byte helpers, and dead legacy CSS variables (`--band-*`, `--chart-*` in `src/styles/tokens.css`).
  - Fixed `src-tauri/Cargo.toml` package description to use an ASCII hyphen (`ZedDeck - Desktop Control Center for ZTE F670L Routers`) for WiX MSI compatibility.
  - Refreshed `docs/assets/screenshots/{overview,devices,wifi,access-control,system,diagnostics}.webp` as crisp lossless `1280×800` captures of the redesigned UI (6-screenshot gallery in `README.md`) and updated `docs/assets/cover-{dark,light}.webp` to Option 3 (Dual-Deck Depth).
- [x] Complete **Group 1 + Complete Group 2 ZTE F670L Suite Graduation, Port Forwarding & PON Optical Telemetry (`adminpldt`), System Layout Polish, Branded Windows Installers & Minisign Release Signing**:
  - Shipped 4 Rust-only plugins (`opener`, `notification`, `autostart`, `updater`) with `capabilities/default.json` strictly `["core:default"]` and **62 Tauri IPC commands** (`46` `RouterAdapter` methods, `29` anonymized XML fixtures): automatic `/PLDTadminLogin` superadmin login for `adminpldt`, **DHCP Pool / LAN DNS & Static Leases** (`lanMgrIpv4`, incl. 1-click Reserve IP from Device Details and calm `admin` unsupported notice), **Manual Wi-Fi RF Channel, Width (`Auto`/`20MHz`/`40MHz`/`80MHz`) & TX Power (`20%`–`100%`)** (`wlan_wlanbasicadconf_lua.lua` with Auto + 5 GHz Skip DFS and reconnect confirmation), **Firewall Level (`Low`/`Medium`/`High`), Anti-DoS (`1..=65535`), DMZ Host, UPnP IGD (`4..=1440` min / `1..=255` hops) & Dynamic DNS (`ddns` with `setEncode` password encryption, never echoed)**, **URL Filtering** (`filterCriteria` `Disabled`/`Black List`/`White List` + searchable rules preserving `MacFilterEnable`/`MacFilterTarget`), **Router-Side Ping / Traceroute (`networkDiag`, 15s bounded poll / 16 KB cap) & Router System Logs (`logMgr`, sanitized 500 lines / 64 KB cap)**, **Port Forwarding** (`firewall_portforwarding_lua.lua` with RFC1918 LAN IP validation, external port conflict checks, connected-device IP picker, CGNAT `100.64.0.0/10` caution, and calm `admin` unsupported notice), read-only **Fiber / PON Optical Signal Health** (`optical_info_lua.lua` with Optimal/Marginal/Weak/LOS classification, GPON `O1`–`O7` registration state, session-level `admin` unsupported caching, and restrained privilege notice), Multi-Router Saved Profiles (`profiles.json`), Wi-Fi Radio Sleep Schedule, Band Steering RSSI/Load-Balance Tuning, Per-SSID VAP Isolation & Max Clients (`1..=64`), Device Details Dialog + Wake-on-LAN (`UDP :9`) + Local Device Activity Log + CSV/JSON export, Local CPU/Memory/LAN/Wi-Fi RX/TX Sparklines, Shell-Free Local Host Diagnostics, Native OS Toast Notifications, Launch at OS Login (`--minimized`), Configurable Auto-Refresh (`10s`/`15s`/`30s`/`60s`), Global Keyboard Shortcuts, Privacy-First Minisign-Verified Updates, and Schema-Validated Zero-Secrets Local JSON Backup.
  - Polished **System → General** into a balanced stacked full-width layout (`RouterHardwareCard`, 2-column `SessionCredentialsCard` + `AdminPasswordCard`, full-width `DesktopPreferencesCard` with a 2-column preference grid, and compact full-width `PowerActionsCard`), and tuned Vite 8 Rolldown `codeSplitting.groups` (`vite.config.ts`) so every production chunk stays well under `500 kB` (`index.js` `36.65 kB`, 0 build warnings).
  - Configured GitHub Actions minisign updater signing secrets (`TAURI_SIGNING_PRIVATE_KEY`, `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`, `ZEDDECK_UPDATER_PUBKEY`), enabled macOS in-app updater bundles (`--bundles dmg,app`) in `.github/workflows/release.yml` alongside an idempotent `finalize-release` job (`SHA256SUMS.txt` + optional rate-limited VirusTotal v3 scans via `VIRUSTOTAL_API_KEY` + job summary & draft release verification notes), switched bundle identifier to `com.zeddeck.desktop` with full Windows/macOS/Linux bundle metadata and branded 24-bit Windows WiX/NSIS installer artwork (`src-tauri/icons/windows/*.bmp`), and documented setup, download verification, backup, and key rotation in `README.md`, `docs/security.md`, and `CONTRIBUTING.md`.
  - Added dev-only **Dev Simulator** (`src/dev/` organized into `ipc/`, `scenarios/`, `actions/`, `ui/`, and `__tests__/`; lazily mounted in `src/main.tsx` under `import.meta.env.DEV`, stripped from production `dist/`, hidden under WebDriver and completely disabled/hidden during real live sessions) organized into 4 unified tabs (`Session`, `Alerts`, `Telemetry`, `System`) mocking all 62 IPC commands (including `adminpldt` vs. `admin` privilege switching, quick sub-tab jumps, Break-UI stress seed, and all Group 2 controls), isolated from live `window.localStorage` via `src/lib/storage-scope.ts` (`"live"` vs. ephemeral `"demo"` in-memory `Map`) with an unmistakable `DEMO` badge & sandbox banner.
  - Organized large frontend feature folders cleanly by responsibility (`devices/{dhcp,details,activity}`, `wifi/{networks,advanced,scanner}`, `parental/{mac-filter,scheduled-blocking,port-forwarding,security-upnp,url-filter,quick-block}`, `system/{general,diagnostics,logs,updates-backup}` with shared `src/components/time-select-field.tsx` and root-only feature `index.ts` boundaries; small `connect/` and `overview/` kept flat).
  - Synchronized `README.md`, `AGENTS.md`, `CONTRIBUTING.md`, and all `docs/*` blueprints (`design-system.md`, `mvp.md`, `roadmap.md`, `security.md`, `architecture.md`, `brand.md`, `implementation-plan.md`, `handoff.md`, `references.md`, `zte-protocol.md`).
  - Verified full suite: **139/139** Rust unit tests, **154/154** Vitest frontend unit tests (**18 test files**), **37/37** Playwright E2E tests (**5 spec files**, covering Dark + Light + `900×620`/`1100×740` single-row tablist containment, arrow-free scrollbar guard & worst-case layout guards + Group 1 + complete Group 2 DHCP/Wi-Fi RF/Security & UPnP/DDNS/URL Filter/Router Diagnostics/Syslog + Port Forwarding + PON Optical + Live-vs-Demo storage isolation flows), `typecheck`, `oxlint`, `tailwind-lint`, `oxfmt`, `build` (0 warnings), `cargo fmt --check`, `cargo check --tests`, and `cargo clippy --all-targets -- -D warnings`.
- [x] Bump version to `1.0.0` across `package.json`, `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock`, and `src-tauri/tauri.conf.json` and verify local desktop packaging (`pnpm.cmd tauri build`).
- [ ] Switch repository visibility to Public and push `v1.0.0` tag (`git tag v1.0.0 && git push origin v1.0.0`) to publish signed cross-platform GitHub Release bundles and `latest.json` via `.github/workflows/release.yml`.
