# ZEDDECK — Agent Instructions (`AGENTS.md`)

> **ZedDeck** is a 100% local, open-source desktop control center for **ZTE F670L** (PLDT) routers built with **Tauri v2 (Rust)**, **React 19**, **Vite 8**, **TypeScript 6**, **Tailwind CSS v4**, and **shadcn/ui (Radix UI)**.
>
> **Tagline:** _Your router, without the 2008 web panel._

---

## 1. Documentation Map

Read the relevant blueprint before implementing any feature or changing protocol/security behavior:

| Document                                  | Purpose                                                                                                                                              |
| :---------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------- |
| `docs/brand.md`                           | Brand identity, naming rationale, voice, microcopy, open-source trademark notice, and icon direction                                                 |
| `docs/design-system.md`                   | Neutral Dark & Light console palette, semantic tokens, typography, window geometry, and UI craft rules                                               |
| `docs/architecture.md`                    | Tauri v2 + React/Vite stack, Rust `RouterAdapter` trait, IPC commands, feature-first folder tree, session model                                      |
| `docs/global-search-and-notifications.md` | Global Search (`Ctrl/Cmd+K`) searchable registry & extension checklist, monochrome Notification Center dropdown, and Web Audio sound engine          |
| `docs/zte-protocol.md`                    | ZTE F670L HTTP/XML protocol spec (`login_token`, SHA-256 auth, `_sessionTOKEN`, `menuView`/`menuData` endpoints)                                     |
| `docs/security.md`                        | Local-only privacy guarantees, hardened CSP, RFC1918 + `.no_proxy()` TLS scoping, OS keychain, mutation guards & minisign updater key setup/rotation |
| `docs/mvp.md`                             | v1.0 MVP scope, user flows, out-of-scope boundaries, and acceptance criteria                                                                         |
| `docs/implementation-plan.md`             | Phased build checklist from Phase 0 (scaffold) through Phase 7 (`v1.1.0` shipped) and Phase 8 (`v1.2.0` planned)                                     |
| `docs/multi-router-v1.2.md`               | `v1.2.x` multi-ISP & multi-router blueprint (3-family GPON cap, `RouterCapabilities`, `probe_gateway`, 3-layer login portal path, ZTE `V9+` plan)    |
| `docs/roadmap.md`                         | Post-v1.1 roadmap (`v1.1.0` shipped; `v1.2.x` 3-family ISP GPON adapters & `v2.0` OS code signing/notarization)                                      |
| `docs/references.md`                      | Open-source ZTE protocol references, Tauri v2 patterns, and desktop network utility UX inspirations                                                  |
| `docs/handoff.md`                         | Live session handoff snapshot (verified environment, completed work, preferences, and immediate next step)                                           |
| `docs/TODO.local.md`                      | Personal local checklist (gitignored via `*.local.md`)                                                                                               |

### Installed Project Skills (`.agents/skills/` & `skills-lock.json`)

- Start a new session or handoff with **`$load-project-context`**; use **`$sync-and-push`** when asked to sync docs, commit, and push.
- Use **`$audit-privacy`** before release to verify zero-cloud, zero-plaintext-credential, and zero-log-leak guarantees.
- Lean on **`tauri-v2`**, **`shadcn`**, **`vercel-react-best-practices`**, **`emil-design-eng`**, **`break-ui`**, and **`frontend-a11y`** only when relevant to the current task. Update vendored skills via the Skills CLI (`npx.cmd skills`)—never hand-copy from external repos.

---

## 2. Core Architectural & Security Invariants

1. **100% Local-First & Zero Telemetry:**
   - Zero cloud backends, zero user accounts, zero analytics/telemetry, and zero outbound internet requests from router control logic.
   - All router HTTP requests execute strictly from the **Rust backend** (`src-tauri/`) to the local LAN gateway (default `https://192.168.1.1`). Never call the router directly from WebView `fetch()`.

2. **Strict Separation Between App Shell & `RouterAdapter`:**
   - Isolate all model-specific HTTP endpoints, SHA-256 auth, `_sessionTOKEN` rotation, and XML parsing inside `src-tauri/src/adapters/zte_f670l/` implementing the shared `RouterAdapter` trait (`src-tauri/src/adapters/mod.rs`).
   - React components (`src/`) must only consume normalized, router-agnostic TypeScript interfaces (`RouterStatus`, `ConnectedDevice`, `WifiNetwork`, `WifiUpdatePayload`) via `src/lib/tauri-api.ts`—never raw ZTE XML tags or `_tag=...` names.

3. **Security & Credential Rules (Never Break These):**
   - **OS Keychain only:** Never store router passwords in `localStorage`, plaintext JSON, `.env`, or unencrypted files. Store saved passwords exclusively in the host OS native secret store (**Windows Credential Manager**, **macOS Keychain**, or **Linux Secret Service**) via the Rust `keyring` crate. Never return saved passwords back to the WebView.
   - **Zero secret logging:** Never log `Password`, `NewPassword`, `KeyPassphrase`, `login_token`, `_sessionTOKEN`, or `SID`/`Set-Cookie` headers in Rust logs, `Debug` output, panics, or UI errors.
   - **RFC1918 LAN-only TLS & proxy scoping:** Accept self-signed certificates **only** after verifying the gateway host is a private RFC1918 IPv4 address (`192.168.0.0/16`, `10.0.0.0/8`, `172.16.0.0/12`, or `127.0.0.1` for local mock testing). Disable system/env HTTP proxies (`.no_proxy()`) and off-LAN redirects, and preserve the strict local-only Tauri v2 CSP in `src-tauri/tauri.conf.json`.
   - **Safe mutation guardrails:** Validate SSID (`1–32` UTF-8 bytes) and WPA2/WPA3 passphrases (`8–63` printable ASCII chars) on both frontend and Rust; require explicit confirmation modals before applying Wi-Fi changes or rebooting; perform best-effort router logout on Disconnect/exit.

4. **Open-Source Trademark Hygiene:**
   - Keep **PLDT** and **ZTE** out of the brand name (`ZedDeck`) and app identifier (`com.zeddeck.desktop`). Reference ZTE F670L / PLDT strictly as descriptive compatibility metadata with an unofficial/non-affiliated notice.

---

## 3. Folder Structure & Responsibility Boundaries

Follow a clean **feature-first** frontend layout and layered Rust backend:

```text
src/
├── components/
│   ├── brand/            # ZedDeck ceramic pill logo mark
│   ├── project-links.tsx # Allowlisted Open Source (GitHub) & Buy me a coffee links
│   ├── sparkline.tsx     # Zero-dependency memoized SVG sparkline using semantic CSS tokens
│   ├── theme-toggle.tsx  # Dark / Light theme switcher (segmented, icon, button)
│   ├── time-select-field.tsx # Shared 24-hour HH:MM Radix Select picker (used by Wi-Fi & Access Control)
│   ├── unsupported-capability-alert.tsx # Shared passive `<Alert variant="caution">` capability notice + ISP-agnostic superadmin phrasing helper
│   ├── ui/               # 18 shadcn/ui (Radix) primitives ONLY (incl. popover & command) — no business logic
│   └── layout/           # Shared app chrome (AppShell, Sidebar, GatewaySyncDock, TopBar, NotificationCenter, GlobalSearchDialog, StatusPill)
├── config/               # Centralized APP_CONFIG identity, defaults, compatibility metadata & allowlisted links (app.ts)
├── dev/                  # Dev-only offline UI & stateful IPC sandbox (dev-simulator-mount.tsx, ipc/, scenarios/, actions/, ui/, __tests__/; Ctrl+Shift+D when disconnected or in Demo; hidden during real live sessions; stripped from prod builds)
├── features/             # Domain modules grouped by responsibility
│   ├── connect/          # Flat (8 files): 2-column split login, multi-router Saved Profiles Quick Connect, collapsed Advanced loginPath, keychain toggle
│   ├── overview/         # Flat: metric cards, Router Info + CPU/Mem sparklines, Fiber / PON Optical Signal card, WAN/LAN + local RX/TX sparklines, Router Power
│   ├── devices/          # Devices table, band filter, search, export, nicknames + dhcp/ (Pool/DNS & Static Leases), details/ (Inspect + WoL + Reserve IP) & activity/ (Recent Activity)
│   ├── wifi/             # networks/ (2.4G/5G SSID + VAP isolation/max-clients + QR), advanced/ (Radio/RF Channel & Power/Schedule/Band Steering), scanner/ (Nearby Scan)
│   ├── parental/         # Access Control: mac-filter/, scheduled-blocking/, port-forwarding/, security-upnp/ (Firewall/Anti-DoS, DMZ, UPnP, DDNS), url-filter/, quick-block/
│   └── system/           # general/ (Hardware, Profiles/Admin Password, Preferences, Notifications & Sound, Power), diagnostics/ (This PC + Router), logs/ (Syslog), updates-backup/
├── hooks/                # Reusable React hooks (useTheme, useDebouncedValue, useCopyToClipboard, useRouterPolling, useUnknownDeviceAlerts, useKeyboardShortcuts)
├── lib/                  # Pure TS helpers & Tauri IPC bridge (tauri-api.ts, router-capabilities.ts, storage-scope.ts, global-search.ts, notifications.ts, notification-sound.ts, validators.ts, formatters.ts, platform.ts, device-display.ts, device-labels.ts, device-events.ts, local-download.ts, unknown-device-alerts.ts, telemetry-history.ts, utils.ts)
├── stores/               # Lightweight Zustand state (only for cross-feature app/session state)
├── styles/               # Modular CSS grouped by responsibility (tokens.css, base.css, scrollbars.css)
└── types/                # Shared TypeScript interfaces mirroring src-tauri/src/models.rs
```

- Keep feature-specific components, helpers, and sub-types inside `src/features/<feature>/`. Group large features into focused responsibility subfolders (`devices/{dhcp,details,activity}`, `wifi/{networks,advanced,scanner}`, `parental/{mac-filter,scheduled-blocking,port-forwarding,security-upnp,url-filter,quick-block}`, `system/{general,diagnostics,logs,updates-backup}`), while keeping small focused features (`connect/`, `overview/`) flat—never over-nest small folders. Promote to `src/components/`, `src/hooks/`, or `src/lib/` only when shared across 2+ features.
- **Smart Barrel Policy:** Place `index.ts` **only** at genuine feature root public boundaries (`src/features/<feature>/index.ts` exporting strictly the components/helpers consumed outside that feature). Do **not** add `index.ts` barrels inside every leaf subfolder when direct `@/` file imports are clearer and better for tree-shaking, and maintain **zero** dead re-exports and **zero** circular imports.
- **Live vs. Demo Storage Isolation:** All router-data `localStorage` persistence (`notifications.ts`, `device-events.ts`, `device-labels.ts`, `unknown-device-alerts.ts`, and `router-store.ts` `PREF_*`) must flow through `src/lib/storage-scope.ts` (`"live"` → `window.localStorage`, `"demo"` → ephemeral in-memory `Map`) so the dev-only Demo Sandbox can never read, overwrite, or leak into real user data.
- Delete unused template files, dead code, and obsolete CSS immediately—never leave orphaned files in the repo.

---

## 4. Code Quality: DRY, SRP & Anti-Spaghetti Rules

1. **Single Responsibility Principle (SRP):**
   - Each module, hook, and component should do **one job cleanly**. Separate data fetching/IPC orchestration (custom hooks / `src/lib/tauri-api.ts`) from pure formatting/validation (`src/lib/`) and presentational UI (`src/features/`).
   - If a component exceeds ~200–250 lines or mixes state management, validation, and complex JSX, extract focused sub-components or hooks.
2. **DRY Without Over-Abstraction:**
   - Maintain a single source of truth for app metadata & defaults (`src/config/app.ts` / `APP_CONFIG`), router types (`src/types/router.ts`), validation rules (`src/lib/validators.ts`), IPC calls (`src/lib/tauri-api.ts`), and band/status display metadata.
   - Avoid copy-pasting form validation, error-mapping, or copy-to-clipboard logic across views—extract small, composable utilities instead.
3. **Strict TypeScript & Clean Control Flow:**
   - Never use `any` or suppress errors with `@ts-ignore` / `@ts-expect-error` (`oxlint` enforces `no-explicit-any` and `ban-ts-comment`).
   - Model async/connection states with explicit discriminated unions (`"idle" | "connecting" | "connected" | "error"`) rather than tangled boolean flags.
   - Always use non-relative `@/` path aliases for cross-folder imports.

---

## 5. Modern React 19 Patterns & Performance Optimization

1. **Modern React 19 & Hook Hygiene:**
   - **Derive during render, don't mirror in `useEffect`:** Compute filtered device lists, band counts, and dirty form flags directly during render (with `useMemo` when filtering/sorting larger lists)—never sync derived state with `useEffect` + `setState`.
   - **Use modern React primitives:** Use `useDeferredValue` or `useTransition` to keep typing snappy during live search/filtering, `useId` for accessible form control IDs, and custom hooks for reusable side effects.
   - **Clean async lifecycles:** Guard polling intervals and async IPC calls against unmount/reconnect races (cancel timers, ignore stale request IDs).
2. **Deliberate Optimization & Memoization:**
   - **Debounce rapid inputs:** Debounce search inputs and local nickname persistence (`150–250ms` via `useDebouncedValue`).
   - **Targeted memoization:** Use `useMemo`, `useCallback`, and `React.memo` where they prevent real re-render churn (e.g., device table rows during periodic router polling, stable callbacks passed to memoized rows)—avoid Cargo-cult memoization on trivial primitives.
   - **Batch IPC & keep Rust non-blocking:** Fetch overview, devices, and Wi-Fi summaries in batched async Tokio commands (`fetch_dashboard_state`) reusing a single `reqwest::Client` session—never block the main thread or fire chatty per-row IPC calls.
   - **Zero-CLS live updates:** Keep existing rows mounted while refreshing (`RefreshCwIcon` spins in place; numbers use `font-mono tabular-nums`).

---

## 6. Modular CSS, Icons, UI & Accessibility Conventions

1. **Modular `src/styles/` Architecture (No Monolithic CSS):**
   - Keep `src/index.css` strictly as an ordered import entry (`tailwindcss`, `tw-animate-css`, `shadcn/tailwind.css`, `./styles/tokens.css`, `./styles/base.css`, `./styles/scrollbars.css`).
   - Group styles by responsibility under `src/styles/` (`tokens.css` for `@theme inline` & CSS variables, `base.css` for element defaults & `prefers-reduced-motion`, `scrollbars.css` for desktop scrollbars). Add a new stylesheet only when a distinct responsibility emerges.
   - Use semantic Dark + Light tokens (`bg-background`, `bg-card`, `bg-muted`, `border-border`, `text-muted-foreground`, `text-status-online`, `text-status-warning`, `text-destructive-text`) and canonical Tailwind v4 utilities (`tailwind-lint` clean). Never hardcode dark-only utilities like `border-white/*` or `bg-zinc-*`.
2. **Lucide `Icon` Suffix Rule (Strict):**
   - Always import Lucide icons directly from `lucide-react` with the **`Icon` suffix** (e.g., `RouterIcon`, `WifiIcon`, `LaptopIcon`, `ShieldCheckIcon`, `RefreshCwIcon`, `CopyIcon`, `CheckIcon`, `PowerIcon`, `XIcon`), including inside generated shadcn/ui components.
   - Use `LucideIcon` from `lucide-react` when typing reusable icon props.
3. **shadcn/ui (Radix UI) & Anti-AI-Slop Craft:**
   - Always compose installed `@/components/ui/*` primitives before building custom controls. After running `shadcn add`, verify `cn` imports point to `@/lib/utils` and Lucide imports use the `Icon` suffix.
   - Keep active states flat and crisp (`border-sidebar-border bg-sidebar-accent` in sidebar; `border-border bg-card shadow-2xs` in segmented controls), use neutral focus rings (never colored focus glows), use concentric border radii (`rounded-xl` + `p-1.5` → `rounded-lg`), and avoid rainbow metadata pills, decorative eyebrow pills, or drop-shadow clutter.
   - Use `<Alert variant="caution">` / `<Alert variant="caution-destructive">` (`role="note"`, borderless left-accented notice bar separated by a hairline divider from interactive controls) for passive caution and lockout callouts, reserving `variant="warning"` / `variant="destructive"` (`role="alert"`) for active inline runtime errors.
4. **WCAG AA Accessibility & Motion:**
   - Maintain WCAG AA contrast (full `text-muted-foreground` or stronger—never sub-AA opacity modifiers on readable text).
   - Provide `aria-label` on icon-only buttons, pair status colors with text/badges, preserve keyboard navigation and visible focus rings, keep transitions crisp (`150–200ms` on explicit properties—never `transition-all`), and respect `prefers-reduced-motion`.

---

## 7. DX, Tooling & Verification Gate

- **Package Manager:** `pnpm` (in Windows PowerShell where `.ps1` execution policy is restricted, invoke `pnpm.cmd` / `npx.cmd`).
- **Linting & Formatting:** OXC (`oxlint`, `oxfmt` with `sortTailwindcss`) + `tailwind-lint`, paired with `.vscode/settings.json` (`oxc.oxc-vscode` format-on-save).
- **Mandatory Verification Gate** before wrapping up any milestone (mirrors `CONTRIBUTING.md`, `lefthook.yml`, and `.github/workflows/ci.yml`):
  - Frontend: `pnpm.cmd typecheck`, `pnpm.cmd lint:all`, `pnpm.cmd format:check`, `pnpm.cmd test`, `pnpm.cmd test:e2e`, `pnpm.cmd build` — **0 errors, 0 warnings**.
  - Backend: `cargo fmt --check`, `cargo check`, `cargo test`, `cargo clippy --all-targets -- -D warnings` in `src-tauri/` — **0 warnings/failures**.
