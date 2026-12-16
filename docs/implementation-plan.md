# ZEDDECK — Implementation Plan

> Phased build checklist for **ZedDeck v1.0 (MVP)** from project scaffold through Windows desktop packaging and open-source release.

---

## Phase 0 — Project Scaffold & Toolchain Setup (Complete)

- [x] Scaffold Tauri v2 + React 19 + Vite 8 + TypeScript 6 project at `C:\Users\NOMER ISRAEL\OneDrive\Desktop\Projects\zeddeck`.
- [x] Configure Tailwind CSS v4 (`@tailwindcss/vite`), path alias `@/*`, and `shadcn/ui` (`new-york` / Radix UI `radix-ui`, `lucide-react`) with core primitives (`button`, `card`, `input`, `label`, `badge`, `tabs`, `switch`, `dialog`).
- [x] Install Rust (`rustc 1.100.1` / `cargo 1.100.1`) and Visual Studio C++ Build Tools 2026 (`18.13.1`).
- [x] Verify clean builds: `pnpm build` (0 errors, 0 warnings) and `cargo check` in `src-tauri/`.
- [x] Create `AGENTS.md` and `docs/` blueprint documentation suite.

---

## Phase 1 — ZTE F670L Protocol Capture & Rust Client Core (Complete)

- [x] Capture anonymized XML response samples & form schemas from live `https://192.168.1.1`:
  - `accessdev_landevs_lua.lua` (wired LAN clients) & `status_lan_info_lua.lua` (Ethernet port stats)
  - `wlan_client_stat_lua.lua` (Wi-Fi clients) & `wlan_wlanstatus_lua.lua`
  - `wlan_wlansssidconf_lua.lua` (WLAN SSID/password config read & `IF_ACTION=Apply` form schema)
  - `devmgr_statusmgr_lua.lua` (router metadata/uptime) & `logout_entry` (`IF_LogOff=1`)
- [x] Add Rust crates to `src-tauri/Cargo.toml`: `reqwest` (`cookies`, `rustls-tls`, `json`), `quick-xml`, `sha2`, `hex`, `keyring`, `tokio`, `thiserror`, `url`, `base64`.
- [x] Implement `src-tauri/src/security.rs` (RFC1918 private-IP gateway validator, LAN-scoped HTTP client, `keyring` Windows Credential Manager wrapper, Wi-Fi input validators).
- [x] Implement `src-tauri/src/models.rs` and `src-tauri/src/error.rs` (typed domain structs with redacted `Debug` & structured errors).
- [x] Implement `src-tauri/src/adapters/mod.rs` (`RouterAdapter` trait) and `src-tauri/src/adapters/zte_f670l/`:
  - `auth.rs` (`login_entry` bootstrap, `login_token`, `SHA256(password + token)`, `logout_entry`, `_sessionTOKEN` extraction, error classification)
  - `xml.rs` (DRY `quick-xml` parsers for LAN clients, Wi-Fi clients, Wi-Fi SSID configs, router status/metrics)
  - `mod.rs` (`ZteF670lAdapter` with `menuView` priming, auto-relogin retry on `SessionTimeout`, Wi-Fi apply resilience, graceful Reboot privilege handling)
- [x] Add Rust unit tests (`cargo test` — 29 passed, 0 warnings, `clippy` clean) using anonymized XML fixtures under `adapters/zte_f670l/fixtures/`.

---

## Phase 2 — Tauri IPC Commands & Session Lifecycle (Complete)

- [x] Implement `src-tauri/src/state.rs` (`AppState` with redacted `Debug`, bounded `best_effort_logout`, and non-sensitive `profile.json` store).
- [x] Implement `src-tauri/src/commands.rs` (`connect_router`, `connect_saved_router`, `disconnect_router`, `get_saved_profile`, `clear_saved_profile`, `fetch_dashboard_state`, `update_wifi_network`, `reboot_router`).
- [x] Wire managed `AppState` and clean best-effort logout on app exit (`RunEvent::Exit`) in `src-tauri/src/lib.rs`.
- [x] Create typed frontend IPC client and validators in `src/types/router.ts`, `src/lib/tauri-api.ts`, and `src/lib/validators.ts`.
- [x] Verify end-to-end live login + device fetch via `pnpm.cmd tauri dev` against `https://192.168.1.1`.

---

## Phase 3 — Desktop App Shell & Connect Flow (Complete)

- [x] Apply dark-first Carbon/Slate design tokens from `docs/design-system.md` in `src/styles/tokens.css` (imported via `src/index.css`).
- [x] Add `zustand` and additional shadcn/ui primitives (`alert`, `checkbox`, `scroll-area`, `separator`, `table`, `tooltip`).
- [x] Build **Connect Screen** (`src/features/connect/`): gateway input, username/password fields with show/hide toggle, Windows Credential Manager checkbox, saved-profile quick-connect, and actionable error alerts (wrong password, unreachable, session locked in another tab).
- [x] Build **App Shell** (`src/components/layout/`) & session state (`src/stores/router-store.ts`, `src/hooks/use-router-polling.ts`): fixed left sidebar (`Overview`, `Devices`, `Wi-Fi`, `System`), live status pill (`192.168.1.1`), last-synced timestamp, and manual/auto refresh controls.

---

## Phase 4 — Overview & Connected Devices (Complete)

- [x] Add shared hooks (`src/hooks/use-debounced-value.ts`, `src/hooks/use-copy-to-clipboard.ts`), band display metadata (`src/lib/device-display.ts`), and local MAC-keyed device nickname store (`src/lib/device-labels.ts`).
- [x] Build **Overview** (`src/features/overview/`): 4 equal-height click-through metric cards (Total, 5 GHz, 2.4 GHz, LAN) + router summary + quick actions + reusable `RebootConfirmDialog`.
- [x] Build **Connected Devices** (`src/features/devices/`):
  - Debounced + `useDeferredValue` search bar (matches nickname, hostname, IP, MAC) + segmented band filter (`All`, `5G`, `2.4G`, `LAN`)
  - Memoized zero-CLS table rows with monospace IP & MAC columns, 1-click Copy buttons, and subtle copied feedback
  - Inline keyboard-accessible local device nickname editor (`src/lib/device-labels.ts`, persisted by MAC address)

---

## Phase 5 — Wi-Fi Controls & System Actions

- [ ] Build **Wi-Fi Management** (`src/features/wifi/`):
  - 2.4 GHz and 5 GHz network cards with SSID, password (show/hide + copy), Enable toggle, and Hide SSID toggle
  - Client + Rust validation (`1–32` byte SSID, `8–63` ASCII passphrase)
  - Confirmation `Dialog` showing pending diff and disconnect warning before applying
- [ ] Build **System View** (`src/features/system/`): router metadata, **Reboot Router** with confirmation dialog, **Forget Saved Credentials**, and **Disconnect**.

---

## Phase 6 — Polish, Packaging & Open-Source Release

- [ ] Design ZedDeck app icon and generate Tauri icon bundle (`pnpm tauri icon`).
- [ ] Add optional Windows System Tray quick-status & show/hide toggle (if desired for v1.0).
- [ ] Run full verification gate: `pnpm build`, `cargo clippy`, `cargo test`, and `pnpm tauri build` (NSIS `.exe` / `.msi` installer).
- [ ] Add `LICENSE` (MIT), `CONTRIBUTING.md`, GitHub Actions CI workflow (`.github/workflows/ci.yml`), and screenshots to `README.md`.
- [ ] Publish v1.0.0 release on GitHub.
