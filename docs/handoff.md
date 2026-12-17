# ZEDDECK — Session Handoff

> Live project context snapshot for **`zeddeck` v1.0.0** after completing **Phase 6 + Group 1 Feature Graduation + Port Forwarding & Automatic `adminpldt` (`/PLDTadminLogin`) Support (Multi-Router Profiles, Native OS Notifications, Login Autostart, Privacy-First Minisign Updater, Wake-on-LAN, Shell-Free Local Diagnostics, Live Sparklines, Activity Log/Exports & Full Documentation Sync)**.
>
> **Updated:** 2026-12-17  
> **Version:** `1.0.0` (`package.json`, `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock`, `src-tauri/tauri.conf.json`)  
> **Project Path:** `C:\Users\NOMER ISRAEL\OneDrive\Desktop\Projects\zeddeck`  
> **Git State:** `main` (`https://github.com/nmrisrl11/zeddeck.git`, private until `v1.0.0` public launch)  
> **Target Router (v1.0):** PLDT ZTE F670L (`https://192.168.1.1`, ZTE copyright `2008–2023`)

---

## 1. Environment & Verified Toolchains

- **Desktop & Frontend:** Tauri v2 (`2.13.x`, `tray-icon` enabled, 4 Rust-only plugins: `opener`, `notification`, `autostart`, `updater`; identifier `com.zeddeck.desktop`, productName `ZedDeck`, default window `1100×740`, `capabilities/default.json` strictly `["core:default"]` — zero direct WebView plugin surface), React `19.3.1`, Vite `8.4.3`, TypeScript `6.0.3`, Zustand 5, `qrcode` `1.5.4`, Tailwind CSS `4.3.5`, `shadcn/ui` (`new-york` / Radix UI `radix-ui`), `lucide-react` (strict `Icon` suffix).
- **Local Toolchains:** Node `v24.14.0`, pnpm `12.18.0`, Rust `rustc 1.100.1` / `cargo 1.100.1` (`%USERPROFILE%\.cargo\bin`), Visual Studio Build Tools 2026 (`18.13.1`).
- **Quality, Tests & CI:** OXC (`oxlint`, `oxfmt` with `sortTailwindcss`), `tailwind-lint`, **Vitest** (`5.1.2` + `@vitest/coverage-v8`), **Playwright** (`1.66.0` Chromium E2E), **Lefthook** (`2.3.3` parallel `pre-commit`/`pre-push` hooks via `lefthook.yml`, bypassable with `LEFTHOOK=0`), `cargo fmt --check`, `cargo clippy --all-targets -- -D warnings`, and 5-job parallel cached `.github/workflows/ci.yml` (`frontend-quality`, `frontend-unit`, `frontend-build`, `frontend-e2e`, 3-OS `rust-core` matrix + `ci-pass` gate).
- **Installed Agent Skills (`.agents/skills/`):** `load-project-context`, `sync-and-push`, `audit-privacy`, `tauri-v2`, `shadcn`, `vercel-react-best-practices`, `emil-design-eng`, `break-ui`, `frontend-a11y`.

---

## 2. Locked-In Preferences & Conventions

1. **Brand & Positioning:** **ZedDeck** (`com.zeddeck.desktop`) — open-source, 100% local cross-platform desktop control center for ZTE F670L routers (keep PLDT/ZTE out of brand name; include non-affiliated notice).
2. **Design & Code Style:**
   - Neutral Carbon/Zinc Dark (default) + crisp Paper/Zinc Light themes (`docs/design-system.md`), high-contrast monochrome CTAs, neutral focus rings, strictly reserved semantic status/warning/destructive colors, zero hardcoded `border-white/*` or `bg-zinc-*`, `font-mono tabular-nums` for IPs/MACs/counts, zero `transition-all`.
   - Lucide icons imported with `Icon` suffix (`RouterIcon`, `WifiIcon`, `ShieldBanIcon`, `MoonIcon`, `SunIcon`, etc.); real `@/components/ui/*` shadcn primitives only (zero raw native `<select>` or `<input type="time">`).
3. **Windows PowerShell Notes:**
   - PowerShell execution policy blocks `.ps1` shims (`npm.ps1`, `pnpm.ps1`), so always invoke **`pnpm.cmd`** / **`npx.cmd`** in Windows PowerShell.
   - If `cargo` isn't in `PATH`, prepend `"$env:USERPROFILE\.cargo\bin"`.
   - Before running `cargo clean` while the IDE is open, restart `rust-analyzer` (or `Stop-Process -Name rust-analyzer-proc-macro-srv -Force`) so Windows doesn't leave locked proc-macro `.dll`s causing `LNK1104` on the next build.

---

## 3. Completed Work & Remaining Launch Step

### Completed & Verified (Phases 0–6 + Group 1 — Ready for `v1.0.0` Public Launch)

- **Rust Core, Plugins, Local Networking & Verified ZTE F670L Protocol (`src-tauri/`):**
  - `ZteF670lAdapter` (`adapters/zte_f670l/{mod,auth,controls,crypto,xml}.rs`) implementing the 28-method `RouterAdapter` trait with automatic `/PLDTadminLogin` portal priming & `Referer` handling for superadmin `adminpldt`, `menuView` priming, `SessionTimeout` auto-relogin, exact live-verified `getEncode` (AES-256-CBC `ZeroPadding`), `setEncode` (AES-256-CBC + RSA-2048 PKCS#1 v1.5 `encode` field), and `IntegCheck` (`Check` POST integrity header).
  - Full live router control suite: **WLAN MAC Filtering**, **Scheduled Parental Controls**, **Port Forwarding** (`firewall_portforwarding_lua.lua`, `adminpldt`-only with clean `UnsupportedPrivilege` handling on standard `admin`), **Wi-Fi Networks (incl. per-SSID VAP Isolation & Max Clients `1..=64`)**, **Wi-Fi Radio Power, Sleep Schedule & Band Steering RSSI/Load-Balance Tuning**, **Surrounding Wi-Fi Scanner**, **Rich Wi-Fi Client Metrics** (mode, width, SNR, noise, MCS, link time, RX/TX bytes & packets), **WAN & Ethernet Port Telemetry**, and **Admin Account Password Change** (with OS keychain sync).
  - Desktop & local networking modules: **Multi-Router Saved Profiles** (`state.rs`, `profiles.json` auto-migrating legacy `profile.json`, zero passwords), **Cross-Platform System Tray** (`tray.rs`), **Rust-Gated Native OS Toast Notifications** (`notifications.rs`, 80/240-char sanitization + 2s burst throttle), **Launch at OS Login (`--minimized`)**, **Privacy-First Minisign-Verified Updater** (`updater.rs`, strictly user-triggered / explicit opt-in, graceful unconfigured-key fallback, best-effort logout before install), **Wake-on-LAN** (`wol.rs`, pure-Rust 102-byte UDP `:9` magic packet scoped to `255.255.255.255` / RFC1918), **Shell-Free Local Host Diagnostics** (`diagnostics.rs`, Ping/DNS/Traceroute/GatewayLatency with strict target validation, 15s timeout, 16 KB output cap & 1-concurrent/1s cooldown throttle), allowlisted **`open_project_link`** (`github` / `support` only), **44 Tauri IPC commands** 1:1 with `src/lib/tauri-api.ts`, and **17 anonymized XML fixtures** (**117/117** Rust unit tests).
  - Cross-platform OS keychain (`windows-native`, `apple-native`, `sync-secret-service` + `crypto-rust`).
- **Frontend Architecture, Dark/Light Mode & Group 1 UI (`src/`):**
  - Centralized `APP_CONFIG` (`src/config/app.ts`), full Dark (default) + Light mode (`zeddeck.theme.v1`), global keyboard shortcuts (`/` / `Ctrl+K`, `Ctrl+R`, `1`–`5` via `use-keyboard-shortcuts.ts`), configurable polling (`10s`/`15s`/`30s`/`60s` reflected in `GatewaySyncDock`), rolling local telemetry ring buffer (`telemetry-history.ts`) + memoized SVG `Sparkline`, and local device activity log / RFC-4180 CSV & JSON export / validated zero-secrets JSON backup (`device-events.ts`).
  - **Connect:** 2-column split Login with centered hardware-console LAN schematic, optional Profile Name when saving credentials, and single- or multi-profile Quick Connect / Forget backed by native OS keychain.
  - **Overview:** Summary cards, Router Info + CPU/Memory `Progress` meters & `Sparkline` trends, WAN/LAN telemetry + live local LAN/Wi-Fi RX/TX throughput sparklines, WAN Outage Alerts, and Router Power strip.
  - **Devices:** Searchable/filterable table (`/` shortcut), CSV/JSON export, **Device Details Dialog** (full metrics + Wake-on-LAN + Block/Unblock), quick WoL on wired LAN rows, inline local nicknames, and collapsible **Device Activity Log**.
  - **Wi-Fi (3 tabs):** Networks (SSID/password + per-SSID Client Isolation & Max Clients + offline QR Code), Radio & Advanced (Radio Power, **Wi-Fi Radio Sleep Schedule**, **Band Steering Load-Balance & RSSI Tuning**, AP Isolation, WPS, Auto Channel Scan), and Nearby Scan.
  - **Access Control (3 tabs):** Per-SSID WLAN MAC Filter, Scheduled Blocking (Radix `Select` 24h pickers + lockout guardrails), and **Port Forwarding** (`adminpldt` superadmin, connected-device LAN IP picker, external port conflict check, CGNAT `100.64.0.0/10` caution, calm `admin` unsupported notice).
  - **System (3 tabs):** **General** (stacked full-width layout: `RouterHardwareCard`, 2-column `SessionCredentialsCard` + `AdminPasswordCard`, full-width `DesktopPreferencesCard` with a 2-column preference grid for Appearance, Auto-Refresh Interval, Minimize to Tray, Launch at OS Login, WAN & Unknown-Device Alerts with native OS toast status, and compact full-width `PowerActionsCard`), **Diagnostics** (Gateway Latency, Ping, DNS Lookup, Traceroute), and **Updates & Backup** (Privacy-first GitHub Releases update check/install + Local JSON Backup Export/Import).
  - **Frontend Structure & Smart Barrel Policy:** Large feature domains are grouped cleanly by responsibility (`devices/{details,activity}`, `wifi/{networks,advanced,scanner}`, `parental/{mac-filter,scheduled-blocking,port-forwarding,quick-block}`, `system/{general,diagnostics,updates-backup}` with shared `src/components/time-select-field.tsx` and root-only feature `index.ts` boundaries; small `connect/` and `overview/` kept flat).
  - **Dev-Only Simulator (`src/dev/`) & Live-vs-Demo Isolation:** Organized into `ipc/`, `scenarios/`, `actions/`, `ui/`, and `__tests__/`; lazily mounted in `src/main.tsx` behind `import.meta.env.DEV` (stripped from `dist/`, hidden under WebDriver, and completely hidden/disabled during real live sessions). Uses `src/lib/storage-scope.ts` (`"live"` → `window.localStorage`, `"demo"` → ephemeral in-memory `Map`) + `rehydrateScopedState()` so Demo Session data (`deviceEvents`, `deviceLabels`, `knownMacs`, `PREF_*`) never touches or leaks into live storage, paired with an unmistakable `DEMO` pill and `"Demo Session — Sandbox"` header banner; `README.md` showcases a refreshed 6-screenshot gallery (`docs/assets/screenshots/{overview,devices,wifi,access-control,system,diagnostics}.webp`).
- **Privacy, Security & Verification:**
  - Hardened local-only Tauri v2 CSP in `src-tauri/tauri.conf.json`, `.no_proxy()` LAN proxy guardrail, minimal `capabilities/default.json` (`["core:default"]`), redacted `Debug` on all credential/XML structs, shell-free diagnostics, local-only WoL, and zero-secrets local backup validation.
  - **117/117** Rust unit tests (`cargo test`, `cargo fmt --check`, `cargo clippy --all-targets -- -D warnings`), **137/137** Vitest frontend unit tests (**17 test files**, including `src/lib/__tests__/storage-scope.test.ts` & `src/dev/__tests__/`), **27/27** Playwright Chromium E2E tests (**5 spec files**, covering Dark + Light + `900×620` + Group 1 + Port Forwarding CRUD/CGNAT/admin-privilege + Live-vs-Demo storage isolation flows), `typecheck`, `oxlint`, `tailwind-lint`, `oxfmt`, and `build`.
  - 5-job parallel cached CI (`.github/workflows/ci.yml`), cross-platform `.github/workflows/release.yml` with GitHub Actions minisign updater secrets (`TAURI_SIGNING_PRIVATE_KEY`, `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`, `ZEDDECK_UPDATER_PUBKEY`) **configured and ready for `v1.0.0`** (automatically enabling `createUpdaterArtifacts: true`, embedding `ZEDDECK_UPDATER_PUBKEY`, and publishing signed `latest.json` artifacts) plus `finalize-release` generating `SHA256SUMS.txt` and optional VirusTotal v3 scan links (`VIRUSTOTAL_API_KEY`), and verified `v1.0.0` desktop packaging (`com.zeddeck.desktop`).

### Remaining Final Launch Steps (User-Authorized)

1. **Verify CI & Optional Live-Router Smoke Pass:**
   - Confirm all 5 parallel GitHub Actions CI jobs (`ci-pass`) are green on `origin/main`.
   - Optionally run `pnpm.cmd tauri dev` against the live ZTE F670L (`https://192.168.1.1`) to smoke-test the full v1.0 feature set on desktop.
2. **Switch Repo Public & Cut `v1.0.0` Release:**
   - GitHub Actions minisign updater secrets (`TAURI_SIGNING_PRIVATE_KEY`, `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`, `ZEDDECK_UPDATER_PUBKEY`) are already configured; see [docs/security.md](security.md#51-minisign-updater-key-setup-backup--rotation) for backup and key rotation procedures.
   - Switch `nmrisrl11/zeddeck` visibility from Private to Public on GitHub and push the `v1.0.0` tag (`git tag v1.0.0 && git push origin v1.0.0`) to publish signed cross-platform GitHub Release bundles and `latest.json`.
3. **Post-v1.0 Backlog ([docs/roadmap.md](roadmap.md) & [docs/zte-protocol.md](zte-protocol.md#7-future-capture-targets-group-2-backlog--devtools-capture-guide)):**
   - **Group 2 ZTE F670L Capture Backlog (v1.1):** DHCP Static Leases (+ DHCP pool/DNS view), Read-Only Optical/PON Fiber Signal Telemetry, UPnP Status & Active Mappings, DMZ Host & Firewall Level/Anti-DoS, Manual Wi-Fi Channel/Width/TX Power, URL Filtering, Router-Side Diagnostics & System Logs (`logMgr`), Dynamic DNS (DDNS), and Exact WAN Interface Byte Counters.
   - **Phase 2 Multi-Router Adapters (v1.2):** ZTE family (F660/F670/F680/F6600P), Huawei (HG8145V5/EchoLife), and FiberHome (AN5506/HG6245D) via `RouterAdapter`.
