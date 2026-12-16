# ZEDDECK — Session Handoff

> Live project context snapshot for **`zeddeck` v1.0.0** after completing **Phase 6 (UI/UX Polish, Privacy Audit, CSP Hardening, Dark-Mode Screenshots & Release Workflow Prep)**.
>
> **Updated:** 2026-12-16  
> **Version:** `1.0.0` (`package.json`, `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock`, `src-tauri/tauri.conf.json`)  
> **Project Path:** `C:\Users\NOMER ISRAEL\OneDrive\Desktop\Projects\zeddeck`  
> **Git State:** `main` (`https://github.com/nmrisrl11/zeddeck.git`, private until `v1.0.0` public launch)  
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
   - Before running `cargo clean` while the IDE is open, restart `rust-analyzer` (or `Stop-Process -Name rust-analyzer-proc-macro-srv -Force`) so Windows doesn't leave locked proc-macro `.dll`s causing `LNK1104` on the next build.

---

## 3. Completed Work & Remaining Phase 6 Tasks

### Completed & Verified (Phases 0–5.6 — Full Control Suite #1–#7)

- **Rust Core, System Tray & Verified ZTE F670L Protocol (`src-tauri/`):**
  - `ZteF670lAdapter` (`adapters/zte_f670l/{mod,auth,controls,crypto,xml}.rs`) with `menuView` priming, `SessionTimeout` auto-relogin, exact live-verified `getEncode` (AES-256-CBC `ZeroPadding`), `setEncode` (AES-256-CBC + RSA-2048 PKCS#1 v1.5 `encode` field), and `IntegCheck` (`Check` POST integrity header).
  - Full live control suite: **#1 WLAN MAC Filtering** (`wlan_macfilteraclpolicy_lua.lua`, `wlan_macfilterrule_lua.lua`), **#2 Wi-Fi Radio & Advanced** (`wlan_wlanbasiconoff_lua.lua`, `wlan_BandSteering_lua.lua`, `isolation_model.lua`, `wlan_wps_lua.lua`, `wlan_chanel_refresh_lua.lua`), **#3 Surrounding Wi-Fi Scanner** (`wlan_sta_wlan_profile_lua.lua`), **#4 WAN & LAN Port Telemetry** (`wan_internetstatus_lua.lua`, `status_lan_info_lua.lua`), **#5 Admin Account Password Change** (`devauth_accountmgr_lua.lua` with AES/RSA encoding & OS keychain sync), plus **Parental Controls** (`firewall_parentctrl_lua.lua`) and **16 anonymized XML fixtures** (69 passing Rust unit tests).
  - **#7 Cross-Platform System Tray** (`src-tauri/src/tray.rs`): live status tooltip/menu label, `minimize_to_tray` close interception, and clean `Quit ZedDeck` invoking `RunEvent::Exit` best-effort logout.
  - **26 Tauri IPC commands** registered 1:1 with `src/lib/tauri-api.ts` + cross-platform OS keychain (`windows-native`, `apple-native`, `sync-secret-service` + `crypto-rust`).
- **Frontend & Desktop UX (`src/`):**
  - **Connect** (`src/features/connect/`), **Overview** (`src/features/overview/` including **WAN / Internet Uplink & Ethernet Ports `LAN1`–`LAN4`** telemetry), **Devices** (`src/features/devices/` with local MAC nicknames & unified **Wi-Fi Blacklist / Scheduled Block** controls), **Wi-Fi** (`src/features/wifi/` 3-tab layout: **Networks** + 100% local **#6 Offline Wi-Fi QR Code**, **Radio & Advanced**, and **Nearby Scan**), **Access Control** (`src/features/parental/` 2-tab layout: **Wi-Fi MAC Filter** + **Scheduled Blocking**), and **System** (`src/features/system/` including **Change Admin Password** and **Desktop Preferences**).
  - **App Shell Integration (`src/App.tsx`, `src/components/layout/{app-shell,sidebar}.tsx`):** Live `useUnknownDeviceAlerts()` hook, persisted `minimizeToTray` sync on mount, live tray status label (`ZedDeck — Connected (N devices)`), dismissible inline amber unknown-device alert banner with **View Devices**, and updated **Access Control** badge counting active WLAN MAC filter rules + enabled scheduled rules.
- **Brand Identity, Native Icons & README Covers:**
  - Finalized `#3F` Tactile Ceramic Pill brand mark extracted with supersampled Apple superellipse transparency; generated desktop `src-tauri/icons/*` bundle (`icon.ico`, `icon.icns`, `32x32`–`128x128@2x`, `icon.png`, Windows Store logos, and automatic system tray icon), wired `<ZedDeckLogo />` (`src/assets/zeddeck-logo.webp`) into Connect & Sidebar, replaced starter `public/vite.svg` & `public/tauri.svg` with `public/favicon.png` & `public/zeddeck-icon.png`, and added paired Dark/Light `docs/assets/cover-{dark,light}.webp` covers in `README.md`.
- **Testing, Git Hooks, CI & Release Prep:**
  - **69/69** Rust unit tests (`cargo test`), **60/60** frontend unit tests (`vitest` with `pool: "vmThreads"`), **14/14** parallel Playwright Chromium E2E specs (`pnpm.cmd test:e2e`, including `e2e/stress-and-a11y.spec.ts` at `900×620` worst-case & empty states), and Lefthook parallel `pre-commit`/`pre-push` Git hooks (`lefthook.yml`, `LEFTHOOK=0` escape hatch).
  - **UI/UX Craft & Accessibility Polish (`emil-design-eng`, `break-ui`, `frontend-a11y`):** Zero `transition-all` in `src/`, dark-first contrast fixes across primitives, fixed Radix `ScrollArea` horizontal blowout in Devices, strict `h1 -> h2 -> h3` hierarchy, arrow-key radiogroup nav, and 4 dark-mode screenshots (`docs/assets/screenshots/{overview,devices,wifi,access-control}.webp`) showcased in `README.md`.
  - **Pre-Release Privacy & Security Audit (`$audit-privacy` — PASSED):** Hardened strict local-only Tauri v2 CSP in `src-tauri/tauri.conf.json`, added `.no_proxy()` to `build_lan_http_client()` in `src-tauri/src/security.rs`, redacted `Debug` on `ZteXmlDocument` and `AccountUserRaw`, and verified zero-cloud, zero-plaintext-credential, and zero-secret-logging guarantees.
  - **CI & Cross-Platform Release Workflows:** 5-job parallel cached CI (`.github/workflows/ci.yml`) plus tag-driven/manual cross-platform release workflow (`.github/workflows/release.yml`) building Windows (`.exe` NSIS / `.msi`), macOS (`aarch64` & `x86_64` `.dmg`), and Linux (`.deb` & `.AppImage`) draft releases via `tauri-apps/tauri-action@v1`.
  - **Local `v1.0.0` Build & Live Dev Verified:** Verified full production `pnpm.cmd tauri build` (`ZedDeck_1.0.0_x64-setup.exe` `2.65 MiB` + `ZedDeck_1.0.0_x64_en-US.msi` `3.62 MiB`), live `pnpm run tauri dev` with hardened CSP & `#3F` icon, and workspace/dev-cache disk cleanup.

### Remaining Final Launch Steps (User-Authorized)

1. **Optional Final Visual Check / README Cover Refresh:** Inspect GitHub Actions CI run on `main` (`.github/workflows/ci.yml`), optionally refresh `docs/assets/cover-{dark,light}.webp` or `README.md` copy before public launch.
2. **Switch Repo Public & Cut `v1.0.0` Release:** Switch `nmrisrl11/zeddeck` visibility from Private to Public on GitHub, then tag and push `v1.0.0` (`git tag v1.0.0 && git push origin v1.0.0`) to trigger `.github/workflows/release.yml`, verify all 3 OS draft release bundles, and publish the GitHub Release.
3. **Post-v1.0 Backlog (`docs/roadmap.md`):** Optional pruning of unused `tauri-plugin-opener` / `@tauri-apps/plugin-opener` / `@testing-library/user-event`, Port Forwarding / DMZ / Firewall editor, and multi-router adapters.
