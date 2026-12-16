# ZEDDECK — Session Handoff

> Live project context snapshot for **`zeddeck` v1.0.0** after completing **Phase 6 (UI/UX Redesign, Dark/Light Mode, Privacy & CSP Hardening, Final Dead-Code/Dependency Cleanup, Refreshed Screenshots & Full Documentation Sync)**.
>
> **Updated:** 2026-12-16  
> **Version:** `1.0.0` (`package.json`, `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock`, `src-tauri/tauri.conf.json`)  
> **Project Path:** `C:\Users\NOMER ISRAEL\OneDrive\Desktop\Projects\zeddeck`  
> **Git State:** `main` (`https://github.com/nmrisrl11/zeddeck.git`, private until `v1.0.0` public launch)  
> **Target Router (v1.0):** PLDT ZTE F670L (`https://192.168.1.1`, ZTE copyright `2008–2023`)

---

## 1. Environment & Verified Toolchains

- **Desktop & Frontend:** Tauri v2 (`2.13.x`, `tray-icon` enabled, `tauri-plugin-opener` strictly Rust-side via allowlisted `open_project_link`, identifier `com.zeddeck.app`, productName `ZedDeck`, default window `1100×740`, `core:default` capability only — zero WebView `opener:default` surface), React `19.3.1`, Vite `8.4.3`, TypeScript `6.0.3`, Zustand 5, `qrcode` `1.5.4`, Tailwind CSS `4.3.5`, `shadcn/ui` (`new-york` / Radix UI `radix-ui`), `lucide-react` (strict `Icon` suffix).
- **Local Toolchains:** Node `v24.14.0`, pnpm `12.18.0`, Rust `rustc 1.100.1` / `cargo 1.100.1` (`%USERPROFILE%\.cargo\bin`), Visual Studio Build Tools 2026 (`18.13.1`).
- **Quality, Tests & CI:** OXC (`oxlint`, `oxfmt` with `sortTailwindcss`), `tailwind-lint`, **Vitest** (`5.1.2` + `@vitest/coverage-v8`), **Playwright** (`1.66.0` Chromium E2E), **Lefthook** (`2.3.3` parallel `pre-commit`/`pre-push` hooks via `lefthook.yml`, bypassable with `LEFTHOOK=0`), `cargo fmt --check`, `cargo clippy --all-targets -- -D warnings`, and 5-job parallel cached `.github/workflows/ci.yml` (`frontend-quality`, `frontend-unit`, `frontend-build`, `frontend-e2e`, 3-OS `rust-core` matrix + `ci-pass` gate).
- **Installed Agent Skills (`.agents/skills/`):** `load-project-context`, `sync-and-push`, `audit-privacy`, `tauri-v2`, `shadcn`, `vercel-react-best-practices`, `emil-design-eng`, `break-ui`, `frontend-a11y`.

---

## 2. Locked-In Preferences & Conventions

1. **Brand & Positioning:** **ZedDeck** (`com.zeddeck.app`) — open-source, 100% local cross-platform desktop control center for ZTE F670L routers (keep PLDT/ZTE out of brand name; include non-affiliated notice).
2. **Design & Code Style:**
   - Neutral Carbon/Zinc Dark (default) + crisp Paper/Zinc Light themes (`docs/design-system.md`), high-contrast monochrome CTAs, neutral focus rings, strictly reserved semantic status/warning/destructive colors, zero hardcoded `border-white/*` or `bg-zinc-*`, `font-mono tabular-nums` for IPs/MACs/counts, zero `transition-all`.
   - Lucide icons imported with `Icon` suffix (`RouterIcon`, `WifiIcon`, `ShieldBanIcon`, `MoonIcon`, `SunIcon`, etc.); real `@/components/ui/*` shadcn primitives only.
3. **Windows PowerShell Notes:**
   - PowerShell execution policy blocks `.ps1` shims (`npm.ps1`, `pnpm.ps1`), so always invoke **`pnpm.cmd`** / **`npx.cmd`** in Windows PowerShell.
   - If `cargo` isn't in `PATH`, prepend `"$env:USERPROFILE\.cargo\bin"`.
   - Before running `cargo clean` while the IDE is open, restart `rust-analyzer` (or `Stop-Process -Name rust-analyzer-proc-macro-srv -Force`) so Windows doesn't leave locked proc-macro `.dll`s causing `LNK1104` on the next build.

---

## 3. Completed Work & Remaining Launch Step

### Completed & Verified (Phases 0–6 — Ready for `v1.0.0` Public Launch)

- **Rust Core, System Tray & Verified ZTE F670L Protocol (`src-tauri/`):**
  - `ZteF670lAdapter` (`adapters/zte_f670l/{mod,auth,controls,crypto,xml}.rs`) with `menuView` priming, `SessionTimeout` auto-relogin, exact live-verified `getEncode` (AES-256-CBC `ZeroPadding`), `setEncode` (AES-256-CBC + RSA-2048 PKCS#1 v1.5 `encode` field), and `IntegCheck` (`Check` POST integrity header).
  - Full live control suite: **WLAN MAC Filtering**, **Scheduled Parental Controls**, **Wi-Fi Radio & Advanced Controls**, **Surrounding Wi-Fi Scanner**, **WAN & Ethernet Port Telemetry**, **Admin Account Password Change** (with OS keychain sync), **Cross-Platform System Tray** (`src-tauri/src/tray.rs`), allowlisted **`open_project_link`** external launcher (`github` / `support` only), **27 Tauri IPC commands** 1:1 with `src/lib/tauri-api.ts`, and **16 anonymized XML fixtures** (**71/71** Rust unit tests).
  - Cross-platform OS keychain (`windows-native`, `apple-native`, `sync-secret-service` + `crypto-rust`).
- **Redesigned Frontend & Dark/Light Mode (`src/`):**
  - Centralized app identity, compatibility metadata, connection defaults, and allowlisted project links in `src/config/app.ts` (`APP_CONFIG` + `src/config/__tests__/app.test.ts`).
  - Full Dark (default) + Light mode system (`index.html` anti-FOUC script, `src/hooks/use-theme.ts`, `src/components/theme-toggle.tsx`, `src/styles/tokens.css`) persisted in `localStorage["zeddeck.theme.v1"]`.
  - 2-column Login split layout with centered hardware-console LAN schematic (`ConnectHeroVisual`: `This PC` <-> `Gateway` silent GPU-only pulse + datasheet row), `Quick Connect` + `Sign in to Router`, grouped Sidebar (`Monitor`, `Network`, `System`) with unified gateway & sync dock (`src/components/layout/gateway-sync-dock.tsx` combining `StatusPill` `role="status"`, ticking `Updated …` timestamp, `Auto` polling switch, and `Refresh` button), redesigned `TopBar` header (`<h1>` title + top-right `ThemeToggle` anchored identically to the Login header), unified passive caution/lockout callouts (`<Alert variant="caution">` / `<Alert variant="caution-destructive">`, `role="note"`, borderless left-accented notice bar separated by a hairline divider from interactive controls), fixed `h-dvh` `AppShell` with bottom-pinned persistent footer (`Open Source` + `Buy me a coffee` links), balanced Overview with shadcn `Progress` CPU/Memory meters, collapsible secondary WAN interfaces + calm Router Power strip, quiet monochrome band badges & clear `destructive-outline` table actions in Devices, 3-tab Wi-Fi workspace (with 100% local offline QR Code), 2-tab Access Control workspace with tactile segmented MAC filter controls, shadcn Radix `Select` SSID/24-hour time pickers (zero raw native `<select>` / `<input type="time">` controls anywhere), comprehensive form auto-formatting & calm inline validation (`formatMacAddressInput`, UTF-8 byte counters, min/max & character checks across all forms), and System view with Appearance toggle, Admin Password, Hardware card project links, and Desktop Preferences.
- **Privacy, Security & Cleanup (`$audit-privacy` PASSED):**
  - Hardened local-only Tauri v2 CSP in `src-tauri/tauri.conf.json`, `.no_proxy()` LAN proxy guardrail in `src-tauri/src/security.rs`, redacted `Debug` on `ZteXmlDocument` and `AccountUserRaw`, and strict Rust-only allowlist (`open_project_link`) with zero `opener:default` WebView capability.
  - Pruned unused dependencies (`@tauri-apps/plugin-opener`, `@testing-library/user-event`), dead `WifiPasswordField` component (`src/features/wifi/wifi-card-controls.tsx`), duplicate UTF-8 byte helpers (`wifi-diff.ts`, `parental-schedule.ts`), and dead legacy CSS tokens (`--band-*`, `--chart-*` in `src/styles/tokens.css`), and fixed `src-tauri/Cargo.toml` package description to use an ASCII hyphen for WiX MSI compatibility.
  - Refreshed `docs/assets/screenshots/{overview,devices,wifi,access-control}.webp` as lossless `1280×800` captures of the redesigned UI, updated `docs/assets/cover-{dark,light}.webp` to Option 3 (Dual-Deck Depth), and synced `README.md`, `AGENTS.md`, `CONTRIBUTING.md`, and all `docs/*`.
- **Full Verification Gate & Release Prep:**
  - **71/71** Rust unit tests (`cargo test`), **78/78** Vitest frontend unit tests (**8 test files**, `pool: "vmThreads"`), **20/20** Playwright Chromium E2E tests (Dark + Light + `900×620` stress & a11y + MAC auto-formatting + Radix `Select` / 24h time pickers + allowlisted project links), `typecheck`, `oxlint`, `tailwind-lint`, `oxfmt`, `build`, `cargo fmt --check`, `cargo check --tests`, `cargo clippy --all-targets -- -D warnings`.
  - 5-job parallel cached CI (`.github/workflows/ci.yml`), cross-platform `.github/workflows/release.yml`, and verified local `v1.0.0` desktop packaging (`pnpm.cmd tauri build`).

### Remaining Final Launch Steps (User-Authorized)

1. **Verify CI & Optional Live-Router Smoke Pass:**
   - Confirm all 5 parallel GitHub Actions CI jobs (`ci-pass`) are green on `origin/main`.
   - Optionally run `pnpm.cmd tauri dev` against the live ZTE F670L (`https://192.168.1.1`) to visually verify the redesigned Dark/Light UI, hardware-console Login schematic, allowlisted GitHub/Support links, MAC auto-formatting, and Radix `Select` pickers on desktop.
2. **Switch Repo Public & Cut `v1.0.0` Release:**
   - Switch `nmrisrl11/zeddeck` visibility from Private to Public on GitHub and push the `v1.0.0` tag (`git tag v1.0.0 && git push origin v1.0.0`) to trigger `.github/workflows/release.yml` and publish the cross-platform GitHub Release bundles.
3. **Post-v1.0 Backlog (`docs/roadmap.md`):**
   - Native OS toast notifications (`tauri-plugin-notification`), privacy-first user-triggered / opt-in signed desktop auto-updates (`tauri-plugin-updater` + `tauri-plugin-process` + minisign `latest.json`), Port Forwarding / DMZ / Firewall editor, DHCP static leases, local diagnostics, and multi-router adapters (ZTE / Huawei / FiberHome via `RouterAdapter`).
