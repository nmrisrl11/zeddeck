# ZEDDECK — Session Handoff

> Context snapshot for transitioning smoothly into the active **`zeddeck`** workspace and starting **Phase 1 (ZTE F670L Rust API Client)**.
>
> **Updated:** 2026-12-16  
> **Project Path:** `C:\Users\NOMER ISRAEL\OneDrive\Desktop\Projects\zeddeck`  
> **Target Router (v1.0):** PLDT ZTE F670L (`https://192.168.1.1`, ZTE copyright `2008–2023`)

---

## 1. Completed & Verified (Phase 0 — Scaffold & Environment)

All toolchains are installed and both frontend and Rust builds pass cleanly:

- **Project Scaffold (`C:\Users\NOMER ISRAEL\OneDrive\Desktop\Projects\zeddeck`):**
  - **Tauri v2:** `@tauri-apps/api 2.13.0`, `@tauri-apps/cli 2.13.1`, identifier `com.zeddeck.app`, productName `ZedDeck`, default window `1100×740` (`minWidth: 900`, `minHeight: 620`).
  - **Frontend:** React `19.3.1`, Vite `8.4.3`, TypeScript `6.0.3` (`tsconfig.json` uses `"paths"` without deprecated `baseUrl`; `vite.config.ts` uses `import.meta.dirname`).
  - **Styling & UI:** Tailwind CSS `4.3.5` (`@tailwindcss/vite`), modular `src/styles/` (`tokens.css`, `base.css`, `scrollbars.css`) imported from `src/index.css` (unused `App.css` & `src/assets/react.svg` removed), `shadcn/ui` (`4.24.1`, `new-york` style, Radix UI `radix-ui 1.8.4`, `lucide-react 1.91.0` with strict `Icon` suffix imports and `@/lib/utils` `cn` imports).
  - **Pre-installed shadcn/ui primitives (`src/components/ui/`):** `button`, `card`, `input`, `label`, `badge`, `tabs`, `switch`, `dialog`, plus `src/lib/utils.ts`.
  - **Starter UI:** Branded ZedDeck starter card in `src/App.tsx` and open-source `README.md`.
- **Installed Native Toolchains:**
  - Node `v24.14.0`, pnpm `12.18.0`
  - Rust `rustc 1.100.1` & `cargo 1.100.1` (`%USERPROFILE%\.cargo\bin`)
  - Visual Studio Build Tools 2026 (`18.13.1`) at `C:\Program Files (x86)\Microsoft Visual Studio\18\BuildTools`
- **Tooling, Quality & Agent Skills:**
  - **OXC & Tailwind Lint:** `oxlint 1.98.0` (`.oxlintrc.json`), `oxfmt 0.83.0` (`.oxfmtrc.json` with `sortTailwindcss`), and `tailwind-lint 0.17.3` wired to `pnpm lint`, `pnpm lint:tailwind`, `pnpm lint:all`, `pnpm format`, `pnpm format:check`, and `pnpm typecheck`.
  - **VS Code Config:** `.vscode/settings.json` (`oxc.oxc-vscode` default formatter, format-on-save, non-relative imports, Tailwind v4 `src/index.css`) & `.vscode/extensions.json` (OXC, Tailwind CSS, Tauri, `rust-analyzer`).
  - **Installed Agent Skills (9 skills in `.agents/skills/` + `skills-lock.json`):** `load-project-context`, `sync-and-push`, `audit-privacy`, `tauri-v2`, `shadcn`, `vercel-react-best-practices`, `emil-design-eng`, `break-ui`, `frontend-a11y`.
- **Verified Build Checks:**
  - `pnpm.cmd typecheck`, `pnpm.cmd lint:all`, `pnpm.cmd format:check`, `pnpm.cmd build` → **0 errors, 0 warnings**.
  - `cargo check` in `src-tauri/` → **0 errors, 0 warnings** (all 417 crates downloaded and compiled).
- **Protocol Discovery (Captured from Live PLDT ZTE F670L DevTools):**
  - Login token: `GET /?_type=loginData&_tag=login_token&_=<ts>` (`text/xml`)
  - Login POST: `POST /?_type=loginData&_tag=login_entry` (`action=login`, `Username`, `Password=SHA256(password + login_token)`, `_sessionTOKEN`) → `application/json`
  - Local network view prime: `GET /?_type=menuView&_tag=localNetStatus&_=<ts>`
  - LAN clients: `GET /?_type=menuData&_tag=status_lan_info_lua.lua&_=<ts>`
  - Wi-Fi clients: `GET /?_type=menuData&_tag=wlan_client_stat_lua.lua&_=<ts>`
  - Wi-Fi overview: `GET /?_type=menuData&_tag=wlan_homepage_lua.lua&InstNum=5&_=<ts>`
  - Full details documented in `docs/zte-protocol.md`.
- **Blueprint Documentation Suite Created:**
  - `AGENTS.md` + `docs/{brand,design-system,architecture,zte-protocol,security,mvp,implementation-plan,roadmap,references,handoff,TODO.local}.md`.

---

## 2. Locked-In Preferences & Conventions

1. **Brand & Positioning:** **ZedDeck** (`com.zeddeck.app`) — open-source, 100% local desktop control center for ZTE F670L routers (keep PLDT/ZTE out of brand name; include non-affiliated notice).
2. **Stack:** Tauri v2 (Rust) + React 19 + Vite 8 + TypeScript 6 + Tailwind CSS v4 + shadcn/ui (Radix UI) + `pnpm`. Zero external server.
3. **Design & Code Style:**
   - Dark-first hardware console aesthetic (`docs/design-system.md`), anti-AI-slop (flat elevated active states, concentric radii, `font-mono tabular-nums` for IPs/MACs/counts, no decorative clutter).
   - Lucide icons imported with `Icon` suffix (`RouterIcon`, `WifiIcon`, `LaptopIcon`, etc.).
   - Always use real `@/components/ui/*` shadcn primitives.
4. **Windows PowerShell Notes:**
   - PowerShell execution policy blocks `.ps1` shims (`npm.ps1`, `pnpm.ps1`), so always invoke **`pnpm.cmd`** / **`npx.cmd`** in Windows PowerShell.
   - If a terminal doesn't have `cargo` in `PATH` yet, prepend `"$env:USERPROFILE\.cargo\bin"` (or restart the terminal/IDE).

---

## 3. Immediate Next Step (Phase 4 — Overview & Connected Devices)

1. **Completed Phases 1–3 (Verified Live on `https://192.168.1.1`):**
   - Phase 1: ZTE F670L Rust client core (`error.rs`, `models.rs`, `security.rs`, `adapters/mod.rs`, `adapters/zte_f670l/{auth,xml,mod}.rs` + 6 anonymized XML fixtures).
   - Phase 2: Managed `AppState`, `profile.json` store, 8 Tauri IPC commands, `RunEvent::Exit` logout hook, typed TS IPC bridge & client validators.
   - Phase 3: Zustand session store, visibility-aware polling hook, `shadcn/ui` primitives, dark-console **Connect Screen** (`src/features/connect/`), and **AppShell** (`src/components/layout/`). Live login, dashboard fetch, saved-profile quick-connect, and clean logout verified against `https://192.168.1.1`.
2. **Build Phase 4 (Overview & Connected Devices):**
   - Add reusable hooks (`src/hooks/use-debounced-value.ts`, `src/hooks/use-copy-to-clipboard.ts`) and local MAC-keyed device nickname store (`src/lib/device-labels.ts`).
   - Build **Overview** (`src/features/overview/`): 4 equal-height metric cards (Total, 5 GHz, 2.4 GHz, LAN), router metadata/uptime summary, and quick actions (Refresh Now, Jump to Devices/Wi-Fi, Reboot Router with confirmation modal).
   - Build **Connected Devices** (`src/features/devices/`): searchable, band-filterable (`All`, `5G`, `2.4G`, `LAN`) table with semantic band badges, monospace IP/MAC + 1-click Copy feedback, and inline local device nickname editor persisted by MAC address.
3. **Next After Phase 4:** Phase 5 (**Wi-Fi Management** & **System View**).
