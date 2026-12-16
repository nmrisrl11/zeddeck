# ZEDDECK — Session Handoff

> Live project context snapshot for **`zeddeck`** entering final **Phase 6 (UI/UX Polishing, Custom Brand Icon/Logo, Privacy Audit & Release Packaging)**.
>
> **Updated:** 2026-12-16  
> **Project Path:** `C:\Users\NOMER ISRAEL\OneDrive\Desktop\Projects\zeddeck`  
> **Git State:** `main` synced to `origin/main` (`https://github.com/nmrisrl11/zeddeck.git`, private until `v1.0.0` release)  
> **Target Router (v1.0):** PLDT ZTE F670L (`https://192.168.1.1`, ZTE copyright `2008–2023`)

---

## 1. Environment & Verified Toolchains

- **Desktop & Frontend:** Tauri v2 (`2.13.x`, `tray-icon` enabled, identifier `com.zeddeck.app`, productName `ZedDeck`, default window `1100×740`), React `19.3.1`, Vite `8.4.3`, TypeScript `6.0.3`, Zustand 5, `qrcode` `1.5.4`, Tailwind CSS `4.3.5`, `shadcn/ui` (`new-york` / Radix UI `radix-ui`), `lucide-react` (strict `Icon` suffix).
- **Local Toolchains:** Node `v24.14.0`, pnpm `12.18.0`, Rust `rustc 1.100.1` / `cargo 1.100.1` (`%USERPROFILE%\.cargo\bin`), Visual Studio Build Tools 2026 (`18.13.1`).
- **Quality, Tests & CI:** OXC (`oxlint`, `oxfmt` with `sortTailwindcss`), `tailwind-lint`, **Vitest** (`5.1.2` + `@vitest/coverage-v8`), **Playwright** (`1.66.0` Chromium E2E), **Lefthook** (`2.3.3` parallel `pre-commit`/`pre-push` hooks via `lefthook.yml`, bypassable with `LEFTHOOK=0`), `cargo fmt --check`, `cargo clippy --all-targets -- -D warnings`, and 5-job parallel cached `.github/workflows/ci.yml` (`frontend-quality`, `frontend-unit`, `frontend-build`, `frontend-e2e`, 3-OS `rust-core` matrix + `ci-pass` gate).
- **Installed Agent Skills (`.agents/skills/`):** `load-project-context`, `sync-and-push`, `audit-privacy`, `tauri-v2`, `shadcn`, `vercel-react-best-practices`, `emil-design-eng`, `break-ui`, `frontend-a11y`.

---

## 2. Locked-In Preferences & Conventions

1. **Brand & Positioning:** **ZedDeck** (`com.zeddeck.app`) — open-source, 100% local cross-platform desktop control center for ZTE F670L routers (keep PLDT/ZTE out of brand name; include non-affiliated notice).
2. **Design & Code Style:**
   - Dark-first hardware console aesthetic (`docs/design-system.md`), anti-AI-slop (flat elevated active states, concentric radii, `font-mono tabular-nums` for IPs/MACs/counts, zero `transition-all`).
   - Lucide icons imported with `Icon` suffix (`RouterIcon`, `WifiIcon`, `ShieldBanIcon`, `BellRingIcon`, etc.); real `@/components/ui/*` shadcn primitives only.
3. **Windows PowerShell Notes:**
   - PowerShell execution policy blocks `.ps1` shims (`npm.ps1`, `pnpm.ps1`), so always invoke **`pnpm.cmd`** / **`npx.cmd`** in Windows PowerShell.
   - If `cargo` isn't in `PATH`, prepend `"$env:USERPROFILE\.cargo\bin"`.

---

## 3. Completed Work & Remaining Phase 6 Tasks

### Completed & Verified (Phases 0–5.6 — Full Control Suite #1–#7)

- **Rust Core, System Tray & Verified ZTE F670L Protocol (`src-tauri/`):**
  - `ZteF670lAdapter` (`adapters/zte_f670l/{mod,auth,controls,crypto,xml}.rs`) with `menuView` priming, `SessionTimeout` auto-relogin, exact live-verified `getEncode` (AES-256-CBC `ZeroPadding`), `setEncode` (AES-256-CBC + RSA-2048 PKCS#1 v1.5 `encode` field), and `IntegCheck` (`Check` POST integrity header).
  - Full live control suite: **#1 WLAN MAC Filtering** (`wlan_macfilteraclpolicy_lua.lua`, `wlan_macfilterrule_lua.lua`), **#2 Wi-Fi Radio & Advanced** (`wlan_wlanbasiconoff_lua.lua`, `wlan_BandSteering_lua.lua`, `isolation_model.lua`, `wlan_wps_lua.lua`, `wlan_chanel_refresh_lua.lua`), **#3 Surrounding Wi-Fi Scanner** (`wlan_sta_wlan_profile_lua.lua`), **#4 WAN & LAN Port Telemetry** (`wan_internetstatus_lua.lua`, `status_lan_info_lua.lua`), **#5 Admin Account Password Change** (`devauth_accountmgr_lua.lua` with AES/RSA encoding & OS keychain sync), plus **Parental Controls** (`firewall_parentctrl_lua.lua`) and **16 anonymized XML fixtures** (68 passing Rust unit tests).
  - **#7 Cross-Platform System Tray** (`src-tauri/src/tray.rs`): live status tooltip/menu label, `minimize_to_tray` close interception, and clean `Quit ZedDeck` invoking `RunEvent::Exit` best-effort logout.
  - **26 Tauri IPC commands** registered 1:1 with `src/lib/tauri-api.ts` + cross-platform OS keychain (`windows-native`, `apple-native`, `sync-secret-service` + `crypto-rust`).
- **Frontend & Desktop UX (`src/`):**
  - **Connect** (`src/features/connect/`), **Overview** (`src/features/overview/` including **WAN / Internet Uplink & Ethernet Ports `LAN1`–`LAN4`** telemetry), **Devices** (`src/features/devices/` with local MAC nicknames & unified **Wi-Fi Blacklist / Scheduled Block** controls), **Wi-Fi** (`src/features/wifi/` 3-tab layout: **Networks** + 100% local **#6 Offline Wi-Fi QR Code**, **Radio & Advanced**, and **Nearby Scan**), **Access Control** (`src/features/parental/` 2-tab layout: **Wi-Fi MAC Filter** + **Scheduled Blocking**), and **System** (`src/features/system/` including **Change Admin Password** and **Desktop Preferences**).
  - **App Shell Integration (`src/App.tsx`, `src/components/layout/{app-shell,sidebar}.tsx`):** Live `useUnknownDeviceAlerts()` hook, persisted `minimizeToTray` sync on mount, live tray status label (`ZedDeck — Connected (N devices)`), dismissible inline amber unknown-device alert banner with **View Devices**, and updated **Access Control** badge counting active WLAN MAC filter rules + enabled scheduled rules.
- **Brand Identity, Native Icons & README Covers:**
  - Finalized `#3F` Tactile Ceramic Pill brand mark extracted with supersampled Apple superellipse transparency; generated desktop `src-tauri/icons/*` bundle (`icon.ico`, `icon.icns`, `32x32`–`128x128@2x`, `icon.png`, Windows Store logos, and automatic system tray icon), wired `<ZedDeckLogo />` (`src/assets/zeddeck-logo.webp`) into Connect & Sidebar, replaced starter `public/vite.svg` & `public/tauri.svg` with `public/favicon.png` & `public/zeddeck-icon.png`, and added paired Dark/Light `docs/assets/cover-{dark,light}.webp` covers in `README.md`.
- **Testing, Git Hooks, CI & Docs:**
  - **68/68** Rust unit tests (`cargo test`), **59/59** frontend unit tests (`pnpm.cmd test:coverage`, 90–100% on core business logic), **12/12** parallel Playwright Chromium E2E specs (`pnpm.cmd test:e2e`, dedicated port `127.0.0.1:1422` with `--bypass-lock`), and Lefthook parallel `pre-commit`/`pre-push` Git hooks (`lefthook.yml`, installed in `.git/hooks/`, `LEFTHOOK=0` escape hatch).
  - Parallel cached GitHub Actions CI (`.github/workflows/ci.yml`: 5 parallel groups + `ci-pass` gate with pnpm store, Playwright Chromium, and `swatinem/rust-cache` caching), `README.md`, `LICENSE` (MIT), `CONTRIBUTING.md`, and synchronized `docs/*`.

### Remaining Final Release Phase Tasks (Immediate Next Steps)

1. **UI/UX Craft, Stress Test & Small DX Cleanups:** Run a polish pass across all 5 views + Connect using `emil-design-eng`, `break-ui`, and `frontend-a11y`; consider Vitest `pool: "vmThreads"` to speed up `pre-push` unit tests.
2. **Pre-Release Privacy & Security Audit:** Run `$audit-privacy` end-to-end check (zero-cloud, zero-plaintext-credential, zero-log-leak, RFC1918 LAN boundaries, and tighten `app.security.csp`).
3. **Release Packaging & v1.0.0 Launch:** Add `.github/workflows/release.yml` (cross-platform Windows `.exe`/`.msi`, macOS `.dmg`, Linux `.AppImage`/`.deb` builds on `v*` tags), verify local `pnpm.cmd tauri build`, capture dark-mode screenshots for `README.md`, switch repo to Public, and tag `v1.0.0`.
