# ZEDDECK — Session Handoff

> Live project context snapshot for **`zeddeck`** (`v1.0.0` publicly launched; `main` holds **`v1.1.0`** work — Full Group 2 ZTE F670L Suite, Global Search `Ctrl/Cmd+K`, Monochrome Notification Center Dropdown, Synthetic Web Audio Notification Sounds, Branded Windows WiX/NSIS Installers, macOS `--bundles dmg,app` Signed Updater, Arrow-Free Scrollbars, 4-Tab Dev Simulator, and Full Privacy/Security/History/Dead-Code Audit).
>
> **Updated:** 2026-12-19  
> **Version:** `1.0.0` (intentionally held at `1.0.0`; bumping to `1.1.0` in `package.json`, `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock`, `src-tauri/tauri.conf.json` & tagging `v1.1.0` deferred until ready)  
> **Git State:** `main` (`https://github.com/nmrisrl11/zeddeck.git`, public)  
> **Target Router (`v1.0` / `v1.1`):** PLDT ZTE F670L (`https://192.168.1.1`, ZTE copyright `2008–2023`)

---

## 1. Environment & Verified Toolchains

- **Desktop & Frontend:** Tauri v2 (`2.13.x`, `tray-icon` enabled, 4 Rust-only plugins: `opener`, `notification`, `autostart`, `updater`; identifier `com.zeddeck.desktop`, productName `ZedDeck`, default window `1100×740`, `capabilities/default.json` strictly `["core:default"]`), React `19.3.1`, Vite `8.4.3`, TypeScript `6.0.3`, Zustand 5, `cmdk`, `qrcode` `1.5.4`, Tailwind CSS `4.3.5`, `shadcn/ui` (`new-york` / Radix UI `radix-ui`, 18 primitives), `lucide-react` (strict `Icon` suffix).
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

## 3. Current Codebase Snapshot & Audit Status

- **Backend & Protocol Core (`src-tauri/`, canonical spec in [docs/architecture.md](architecture.md) & [docs/zte-protocol.md](zte-protocol.md)):**
  - `ZteF670lAdapter` implements all **46** `RouterAdapter` trait methods across `adapters/zte_f670l/{mod,auth,controls,controls_lan,controls_security,controls_system,crypto,xml}.rs` with **61** Tauri IPC commands 1:1 with `src/lib/tauri-api.ts` and **29** anonymized XML fixtures.
  - Covers full Group 1 + all **8** Group 2 ZTE F670L capabilities (`/PLDTadminLogin` superadmin flow, PON optical telemetry, DHCP pool/DNS & static leases, manual Wi-Fi RF channel/width/TX power, Firewall/Anti-DoS/DMZ/UPnP/DDNS, URL filtering, router-side Ping/Traceroute, and bounded sanitized router syslog), plus multi-router `profiles.json`, native OS keychain (`windows-native`, `apple-native`, `sync-secret-service`), system tray, Rust-gated native toasts, `--minimized` login autostart, minisign updater, WoL (`UDP :9`), and shell-free local host diagnostics.
  - `get_primed_menu_data_pair()` avoids redundant `menuView` GETs; **15/15** sensitive Rust structs implement custom redacted `Debug`; `0` `#[allow(`, `0` `let_chains`.
- **Frontend & Dev Simulator (`src/`):**
  - Responsibility-grouped feature folders (`connect/`, `overview/`, `devices/{dhcp,details,activity}`, `wifi/{networks,advanced,scanner}`, `parental/{mac-filter,scheduled-blocking,port-forwarding,security-upnp,url-filter,quick-block}`, `system/{general,diagnostics,logs,updates-backup}`), root-only feature `index.ts` boundaries, **0** circular imports, arrow-free scrollbars (`src/styles/scrollbars.css`), full Zustand in-flight deduplication/throttling, visibility-paused `LastSyncedText` tray timer, and Vite 8 Rolldown `codeSplitting.groups` + `React.lazy` splitting (every chunk `< 500 kB`; `index.js` `~27 kB`, lazy-loaded `app-shell` `~20 kB`, `global-search-dialog` `~22 kB` + `vendor-cmdk` `~11 kB`, and non-landing feature views; largest `feature-parental` `~275 kB`, 0 warnings).
  - **Global Search, Monochrome Notification Center & Synthetic Web Audio Sounds ([docs/global-search-and-notifications.md](global-search-and-notifications.md)):** In-app `CommandDialog` (`Ctrl/Cmd+K`, `/` local-first fallback) backed by pure zero-React `searchGlobalIndex` (`src/lib/global-search.ts`: live devices, live Wi-Fi SSIDs, 16 views/sub-tabs, 6 safe quick actions); banner-free `<main>` replacing stacked banners with a monochrome TopBar `NotificationCenter` popover (`src/lib/notifications.ts`, 9 types, 6 categories, max 50, scoped storage `zeddeck.notifications.v1` / `zeddeck.pref.notifications.v1`, backward-compatible v1 local backup support) + Sidebar `GatewaySyncDock` sync-error indicator; pure Web Audio API synthetic sound engine (`src/lib/notification-sound.ts`: `console`/`soft`/`crisp`, 350ms burst throttle, zero audio files, zero CSP changes) configured in **System → General → Notifications & Sound**.
  - Dev-only **Dev Simulator** (`src/dev/`, 4 tabs: `Session`, `Alerts`, `Telemetry`, `System`) mocks all **61** IPC commands, supports offline triggers for all 9 notification types, sound cue previews, and Global Search, isolates Demo state via `src/lib/storage-scope.ts`, stays disabled/hidden during real live sessions, and is stripped from production `dist/`.
  - Branded 24-bit Windows WiX/NSIS installer artwork (`src-tauri/icons/windows/*.bmp`), macOS `--bundles dmg,app` signed updater artifacts, refreshed 6-screenshot `1280×800` gallery (`docs/assets/screenshots/*.webp`), and GitHub Actions minisign secrets (`TAURI_SIGNING_PRIVATE_KEY`, `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`, `ZEDDECK_UPDATER_PUBKEY`) wired in `.github/workflows/release.yml`.
- **Completed Pre-Release Security, Privacy, History & Dead-Code Audit (`2026-12-18`):**
  - **Privacy & Git history clean:** Audited all tracked files, 29 XML fixtures, 8 WebP assets, workflows, and full Git commit history — **0** leaked passwords, keys, tokens, real MACs, real serials, or real public IPs. Deleted all 8 gitignored live router captures (`docs/zte-*.local.json`) from disk and stripped personal Windows paths from tracked docs.
  - **Dead-code & hygiene cleanup:** Removed unused standalone `get_parental_controls` IPC command (`62` → `61`; reads flow via batched `fetch_dashboard_state`), pruned dead `<main>` banner store state (`WanAlertBanner`, `wanAlert`, `recentUnknownDevices`, replaced with bounded private `notifiedUnknownMacs` `Set`) & unused frontend/dev helpers, added `vitest.config.ts` & `playwright.config.ts` to `tsconfig.node.json`, and synced all docs/counts.
  - **Verified Gate:** **139/139** Rust unit tests (`cargo test`, `cargo fmt --check`, `cargo clippy --all-targets -- -D warnings`), **180/180** Vitest unit tests (**23** test files), **40/40** Playwright Chromium E2E tests (**6** spec files), `typecheck`, `oxlint`, `tailwind-lint`, `oxfmt`, and `build` (0 errors, 0 warnings).

---

## 4. Immediate Next Steps (Deferred `v1.1.0` Release & Post-`v1.1` Roadmap)

1. **Deferred `v1.1.0` Release (Version Held at `1.0.0` Until Ready):**
   - **Refresh visual assets before releasing:** Re-capture and update `docs/assets/screenshots/*.webp` and `docs/assets/cover-*.webp` whenever cutting a new version (`v1.1.0` and future releases) so all README/release visuals match the real updated app UI and look (TopBar Global Search + monochrome Notification Center bell, banner-free layout, and **System → General → Notifications & Sound**).
   - Bump version `1.0.0` → `1.1.0` across `package.json`, `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock`, and `src-tauri/tauri.conf.json`, commit, and push to `origin/main` (confirm all 5 CI jobs / `ci-pass` green).
   - Tag and push `v1.1.0` (`git tag v1.1.0 && git push origin v1.1.0`) to trigger `.github/workflows/release.yml`, review the draft GitHub Release (Windows branded WiX `.msi` & NSIS `.exe`, macOS `.dmg` + signed `.app.tar.gz`, Linux `.deb`/`.AppImage`, signed `latest.json`, `SHA256SUMS.txt`, and optional VirusTotal links), and publish.
   - Live-test the in-app minisign-verified auto-updater from an installed `v1.0.0` desktop build (**System → Updates & Backup → Check for updates** → upgrade to `v1.1.0`).
2. **Post-`v1.1` Roadmap ([docs/roadmap.md](roadmap.md)):**
   - **Phase 2 — Multi-Router Adapters (`v1.2`):** ZTE family (`F660`/`F670`/`F680`/`F6600P`), Huawei (`HG8145V5`/EchoLife), and FiberHome (`AN5506`/`HG6245D`) behind `RouterAdapter` with auto-detection.
   - **Phase 3 — OS Code Signing & Notarization (`v2.0`):** Windows Authenticode + macOS Apple Developer notarization on top of the minisign-verified updater pipeline.
