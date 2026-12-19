# ZEDDECK — Session Handoff

> Live project context snapshot for **`zeddeck`** (**`v1.1.0` publicly launched**; **`v1.2.0` Multi-ISP ZTE Lua/XML `V9+` & Multi-Router Foundation implemented locally on working tree**, version still `1.1.0` pending user review, screenshot refresh, and release tagging).
>
> **Updated:** 2026-12-19  
> **Version:** `1.1.0` (latest published release `v1.1.0` on GitHub Releases; `v1.2.0` foundation implemented locally, not yet bumped/tagged)  
> **Git State:** `main` (`https://github.com/nmrisrl11/zeddeck.git`, public)  
> **Target Router (`v1.2` Foundation):** ZTE Lua/XML `V9+` (`F670L` across PLDT & multi-ISP builds, plus sibling `F670`, `F680`, `F6600P`, `F6605P`; HTTP/HTTPS RFC1918 gateways)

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
  - `RouterAdapter` (`adapters/mod.rs`, **49** methods with `UnsupportedFeature` defaults) is dispatched through `adapters/registry.rs` (`probe_gateway` non-destructive RFC1918 + `.no_proxy()` + `Policy::none()` fingerprinting sending zero credentials, `create_adapter`), with **61** Tauri IPC commands 1:1 with `src/lib/tauri-api.ts` and **29** anonymized XML fixtures.
  - `ZteF670lAdapter` (`zte_lua_v9` / `ZTE Lua/XML (V9+)`) implements 3-layer login portal resolution (explicit validated `loginPath` → data-driven ISP table with `404` fallback → `/` root), HTTP/HTTPS tolerance, shell `commConf`/RSA auto-detection (preserving PLDT encrypted defaults), graceful `_tag` `404` → `UnsupportedFeature` fallback, and normalized `RouterCapabilities` on `RouterInfo`.
  - Covers full Group 1 + all **8** Group 2 capabilities (PON optical telemetry, DHCP pool/DNS & static leases, manual Wi-Fi RF channel/width/TX power, Firewall/Anti-DoS/DMZ/UPnP/DDNS, URL filtering, router-side Ping/Traceroute, and bounded sanitized router syslog), plus multi-router `profiles.json` (with optional non-sensitive `loginPath` & `adapterId`), native OS keychain (`windows-native`, `apple-native`, `sync-secret-service`), system tray, Rust-gated native toasts, `--minimized` login autostart, minisign updater, WoL (`UDP :9`), and shell-free local host diagnostics.
  - `get_primed_menu_data_pair()` avoids redundant `menuView` GETs; all sensitive Rust structs implement custom redacted `Debug`; `0` `#[allow(`, `0` `let_chains`.
- **Frontend & Dev Simulator (`src/`):**
  - `src/lib/router-capabilities.ts` (`resolveRouterCapabilities`, `hasRouterCapability`, `getRouterModelLabel`), `src/components/unsupported-capability-alert.tsx` (`<UnsupportedCapabilityAlert>` using `<Alert variant="caution">` / `role="note"` + `SuperadminAccountPhrase`), runtime `unsupportedFeature` capability propagation in `router-store.ts`, collapsed Connect **Advanced → Login Portal Path** + System Saved Profile `loginPath` badges/editor, and capability gating + ISP-agnostic labels across Overview, Devices, Wi-Fi, Access Control, and System.
  - Responsibility-grouped feature folders (`connect/`, `overview/`, `devices/{dhcp,details,activity}`, `wifi/{networks,advanced,scanner}`, `parental/{mac-filter,scheduled-blocking,port-forwarding,security-upnp,url-filter,quick-block}`, `system/{general,diagnostics,logs,updates-backup}`), root-only feature `index.ts` boundaries, **0** circular imports, arrow-free scrollbars (`src/styles/scrollbars.css`), full Zustand in-flight deduplication/throttling, visibility-paused `LastSyncedText` tray timer, and Vite 8 Rolldown `codeSplitting.groups` + `React.lazy` splitting (every chunk `< 500 kB`, 0 warnings).
  - **Global Search, Monochrome Notification Center & Synthetic Web Audio Sounds ([docs/global-search-and-notifications.md](global-search-and-notifications.md)):** Capability-aware `CommandDialog` (`Ctrl/Cmd+K`, `/` local-first fallback) omitting unavailable sections via `requiredCapability` / `requiredAnyCapabilities` + dynamic `routerModel`; banner-free `<main>` with monochrome TopBar `NotificationCenter` popover (`9` types, `6` categories, `isNotificationCategorySupported`, nickname-aware live/reactive `resolveDeviceDisplayName` + `resolveNotificationDescription`, ISP-agnostic copy, max `50`, scoped storage) + Sidebar `GatewaySyncDock` sync-error indicator; pure Web Audio API synthetic sound engine (`console`/`soft`/`crisp`, 350ms burst throttle, zero audio files, zero CSP changes).
  - Dev-only **Dev Simulator** (`src/dev/`, 4 tabs: `Session`, `Alerts`, `Telemetry`, `System`) mocks all **61** IPC commands with `loginPath`/`adapterId`, capability enforcement (`unsupportedFeature`), `UnsupportedRouter` fault simulation, nickname-aware alert triggers, and 3 Router/ISP presets (`PLDT F670L`, `Generic F6600P`, `Restricted ISP`), isolated via `src/lib/storage-scope.ts`, hidden during live sessions, and stripped from production `dist/`.
  - Shared local export download helper (`src/lib/local-download.ts`), deleted dead `src/components/layout/index.ts`, bounded `knownMacs` (`MAX_KNOWN_MACS = 1000`), and responsive UI / timer hygiene fixes.
  - Branded 24-bit Windows WiX/NSIS installer artwork (`src-tauri/icons/windows/*.bmp`), macOS `--bundles dmg,app` signed updater artifacts, refreshed 6-screenshot `1280×800` gallery (`docs/assets/screenshots/*.webp`), and GitHub Actions minisign secrets (`TAURI_SIGNING_PRIVATE_KEY`, `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`, `ZEDDECK_UPDATER_PUBKEY`) wired in `.github/workflows/release.yml`.
- **Completed Pre-Release Security, Privacy, History & Dead-Code Audit (`2026-12-18` → `2026-12-19`):**
  - **Privacy & Git history clean:** Audited all tracked files, 29 XML fixtures, 8 WebP assets, workflows, and full Git commit history — **0** leaked passwords, keys, tokens, real MACs, real serials, or real public IPs. Deleted all 8 gitignored live router captures (`docs/zte-*.local.json`) from disk and stripped personal Windows paths from tracked docs.
  - **Dead-code & hygiene cleanup:** Removed unused standalone `get_parental_controls` IPC command (`62` → `61`; reads flow via batched `fetch_dashboard_state`), deleted dead `src/components/layout/index.ts`, deduplicated Blob downloads into `src/lib/local-download.ts`, pruned dead `<main>` banner store state (`WanAlertBanner`, `wanAlert`, `recentUnknownDevices`, replaced with bounded private `notifiedUnknownMacs` `Set`) & unused frontend/dev helpers, added `vitest.config.ts` & `playwright.config.ts` to `tsconfig.node.json`, and synced all docs/counts.
  - **Verified Gate:** **157/157** Rust unit tests (`cargo test`, `cargo fmt --check`, `cargo clippy --all-targets -- -D warnings`), **225/225** Vitest unit tests (**30** test files), **44/44** Playwright Chromium E2E tests (**7** spec files), `typecheck`, `oxlint`, `tailwind-lint`, `oxfmt`, and `build` (0 errors, 0 warnings).

---

## 4. Immediate Next Steps (`v1.2.0` Pre-Release & Future `v1.2.x` Adapters)

- **Implemented & Synced on `main` (Not Yet Bumped/Tagged):** Steps 1–3 of [docs/multi-router-v1.2.md](multi-router-v1.2.md) + Stage A polish are complete — `RouterCapabilities`, `validate_login_path`, `adapters/registry.rs` (`probe_gateway`), generalized multi-ISP ZTE Lua/XML (`V9+`) adapter, capability-aware frontend views/Global Search/notifications, nickname-aware live/reactive device notifications & OS toasts, Connect & System Saved Profile `loginPath`, shared `src/lib/local-download.ts`, and multi-ISP Dev Simulator presets (**157** Rust / **225** Vitest across **30** files / **44** Playwright E2E across **7** specs green).
- **Before Cutting `v1.2.0`:**
  1. Complete user review of the local `v1.2.0` foundation diff and live-verify against real hardware.
  2. Re-capture and refresh `docs/assets/screenshots/*.webp` and `docs/assets/cover-*.webp` so README and GitHub Release visuals match the updated UI.
  3. Bump version `1.1.0` → `1.2.0` across `package.json`, `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock`, and `src-tauri/tauri.conf.json`, run the full Rust + Frontend + E2E + `$audit-privacy` gate, and tag `v1.2.0`.
- **Capture-Gated `v1.2.x` Adapters (Hard 3-Family Cap):** Implement and fixture-test **Huawei `HG8145V5`/`EG8145V5`** and **FiberHome `HG6245D`/`AN5506`** only after verified anonymized captures are collected per [CONTRIBUTING.md](../CONTRIBUTING.md).
- **Later (`v2.0`):** Windows Authenticode + macOS Apple Developer notarization on top of the minisign-verified updater pipeline.
