# ZEDDECK — Session Handoff

> Live project context snapshot for **`zeddeck`** entering final **Phase 6 (Icon, Privacy Audit & Release Packaging)**.
>
> **Updated:** 2026-12-16  
> **Project Path:** `C:\Users\NOMER ISRAEL\OneDrive\Desktop\Projects\zeddeck`  
> **Target Router (v1.0):** PLDT ZTE F670L (`https://192.168.1.1`, ZTE copyright `2008–2023`)

---

## 1. Environment & Verified Toolchains

- **Desktop & Frontend:** Tauri v2 (`2.13.x`, identifier `com.zeddeck.app`, productName `ZedDeck`, default window `1100×740`), React `19.3.1`, Vite `8.4.3`, TypeScript `6.0.3`, Zustand 5, Tailwind CSS `4.3.5`, `shadcn/ui` (`new-york` / Radix UI `radix-ui`), `lucide-react` (strict `Icon` suffix).
- **Local Toolchains:** Node `v24.14.0`, pnpm `12.18.0`, Rust `rustc 1.100.1` / `cargo 1.100.1` (`%USERPROFILE%\.cargo\bin`), Visual Studio Build Tools 2026 (`18.13.1`).
- **Quality & CI:** OXC (`oxlint`, `oxfmt` with `sortTailwindcss`), `tailwind-lint`, `cargo clippy --all-targets -- -D warnings`, and `.github/workflows/ci.yml` (frontend checks on Ubuntu + Rust matrix across `windows-latest`, `macos-latest`, and `ubuntu-latest`).
- **Installed Agent Skills (`.agents/skills/`):** `load-project-context`, `sync-and-push`, `audit-privacy`, `tauri-v2`, `shadcn`, `vercel-react-best-practices`, `emil-design-eng`, `break-ui`, `frontend-a11y`.

---

## 2. Locked-In Preferences & Conventions

1. **Brand & Positioning:** **ZedDeck** (`com.zeddeck.app`) — open-source, 100% local cross-platform desktop control center for ZTE F670L routers (keep PLDT/ZTE out of brand name; include non-affiliated notice).
2. **Design & Code Style:**
   - Dark-first hardware console aesthetic (`docs/design-system.md`), anti-AI-slop (flat elevated active states, concentric radii, `font-mono tabular-nums` for IPs/MACs/counts, zero `transition-all`).
   - Lucide icons imported with `Icon` suffix (`RouterIcon`, `WifiIcon`, `ShieldBanIcon`, etc.); real `@/components/ui/*` shadcn primitives only.
3. **Windows PowerShell Notes:**
   - PowerShell execution policy blocks `.ps1` shims (`npm.ps1`, `pnpm.ps1`), so always invoke **`pnpm.cmd`** / **`npx.cmd`** in Windows PowerShell.
   - If `cargo` isn't in `PATH`, prepend `"$env:USERPROFILE\.cargo\bin"`.

---

## 3. Completed Work & Remaining Phase 6 Tasks

### Completed & Verified (Phases 0–5.5)

- **Rust Core & Verified ZTE F670L Protocol (`src-tauri/`):**
  - `ZteF670lAdapter` (`adapters/zte_f670l/{mod,auth,crypto,xml}.rs`) with `menuView` priming, `SessionTimeout` auto-relogin, exact live-verified `KeyPassphrase` `getEncode` (AES-256-CBC `ZeroPadding`), `setEncode` (AES-256-CBC + RSA-2048 PKCS#1 v1.5 `encode` field), and `IntegCheck` (`Check` POST integrity header).
  - Parental Controls / MAC Blocking (`parentCtrl` / `firewall_parentctrl_lua.lua`) with MAC/schedule validation and anonymized `fixtures/parent_control.xml` (53 passing Rust unit tests).
  - 11 Tauri IPC commands (`connect_router`, `connect_saved_router`, `disconnect_router`, `get_saved_profile`, `clear_saved_profile`, `fetch_dashboard_state`, `update_wifi_network`, `get_parental_controls`, `save_parental_control`, `delete_parental_control`, `reboot_router`) + `RunEvent::Exit` best-effort logout.
  - Cross-platform OS keychain via Cargo target-specific `keyring` features (`windows-native`, `apple-native`, `sync-secret-service` + `crypto-rust`).
- **Frontend & Cross-Platform UX (`src/`):**
  - **Connect** (`src/features/connect/`), **Overview** (`src/features/overview/`), **Devices** (`src/features/devices/` with local MAC nicknames & quick Block/Unblock), **Wi-Fi** (`src/features/wifi/` with redacted confirmation diff), **Access Control** (`src/features/parental/` wired into `AppShell` with active rule badge & self-lockout dialogs), and **System** (`src/features/system/`).
  - OS-aware keychain labels via `src/lib/platform.ts` (`Windows Credential Manager` / `macOS Keychain` / `Linux Keyring`).
- **CI & Docs:**
  - Cross-platform GitHub Actions CI (`.github/workflows/ci.yml`), `README.md` (with Supported vs. Deferred Controls), `LICENSE` (MIT), `CONTRIBUTING.md`, and fully synchronized `docs/*`.

### Remaining Phase 6 Tasks (Immediate Next Steps)

1. Design custom ZedDeck app icon and generate Tauri icon bundle (`pnpm.cmd tauri icon`).
2. Run `$audit-privacy` end-to-end check (zero-cloud, zero-plaintext-credential, zero-log-leak verification).
3. Capture app screenshots for `README.md`, run final verification + release packaging (`pnpm.cmd tauri build`), and publish `v1.0.0` on GitHub.
