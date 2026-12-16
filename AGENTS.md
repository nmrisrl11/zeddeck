# ZEDDECK — Agent Instructions (`AGENTS.md`)

> **ZedDeck** is a 100% local, open-source desktop control center for **ZTE F670L** (PLDT) routers built with **Tauri v2 (Rust)**, **React 19**, **Vite 8**, **TypeScript 6**, **Tailwind CSS v4**, and **shadcn/ui (Radix UI)**.
>
> **Tagline:** _Your router, without the 2008 web panel._

---

## 1. Documentation Map

Read the relevant blueprint before implementing any feature or changing protocol/security behavior:

| Document                      | Purpose                                                                                                          |
| :---------------------------- | :--------------------------------------------------------------------------------------------------------------- |
| `docs/brand.md`               | Brand identity, naming rationale, voice, microcopy, open-source trademark notice, and icon direction             |
| `docs/design-system.md`       | Dark-first Carbon/Slate console palette, band tokens, typography, desktop window geometry, and UI craft rules    |
| `docs/architecture.md`        | Tauri v2 + React/Vite stack, Rust `RouterAdapter` trait, IPC commands, feature-first folder tree, session model  |
| `docs/zte-protocol.md`        | ZTE F670L HTTP/XML protocol spec (`login_token`, SHA-256 auth, `_sessionTOKEN`, `menuView`/`menuData` endpoints) |
| `docs/security.md`            | Local-only privacy guarantees, RFC1918 TLS scoping, OS keychain storage, and safe Wi-Fi/reboot guardrails        |
| `docs/mvp.md`                 | v1.0 MVP scope, user flows, out-of-scope boundaries, and acceptance criteria                                     |
| `docs/implementation-plan.md` | Phased build checklist from Phase 0 (scaffold) through Phase 6 (packaging & open-source release)                 |
| `docs/roadmap.md`             | Post-MVP roadmap (system tray, unknown-device alerts, MAC blocking, multi-router ZTE/Huawei/FiberHome adapters)  |
| `docs/references.md`          | Open-source ZTE protocol references, Tauri v2 patterns, and desktop network utility UX inspirations              |
| `docs/handoff.md`             | Live session handoff snapshot (verified environment, completed work, preferences, and immediate next step)       |
| `docs/TODO.local.md`          | Personal local checklist (gitignored via `*.local.md`)                                                           |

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
   - **OS Keychain only:** Never store router passwords in `localStorage`, plaintext JSON, `.env`, or unencrypted files. Store saved passwords exclusively in **Windows Credential Manager** via the Rust `keyring` crate. Never return saved passwords back to the WebView.
   - **Zero secret logging:** Never log `Password`, `login_token`, `_sessionTOKEN`, or `SID`/`Set-Cookie` headers in Rust logs, panics, or UI errors.
   - **RFC1918 LAN-only TLS scoping:** Accept self-signed certificates **only** after verifying the gateway host is a private RFC1918 IPv4 address (`192.168.0.0/16`, `10.0.0.0/8`, `172.16.0.0/12`, or `127.0.0.1` for local mock testing). Disable off-LAN redirects.
   - **Safe mutation guardrails:** Validate SSID (`1–32` UTF-8 bytes) and WPA2/WPA3 passphrases (`8–63` printable ASCII chars) on both frontend and Rust; require explicit confirmation modals before applying Wi-Fi changes or rebooting; perform best-effort router logout on Disconnect/exit.

4. **Open-Source Trademark Hygiene:**
   - Keep **PLDT** and **ZTE** out of the brand name (`ZedDeck`) and app identifier (`com.zeddeck.app`). Reference ZTE F670L / PLDT strictly as descriptive compatibility metadata with an unofficial/non-affiliated notice.

---

## 3. Folder Structure & Responsibility Boundaries

Follow a clean **feature-first** frontend layout and layered Rust backend:

```text
src/
├── components/
│   ├── ui/               # shadcn/ui (Radix) primitives ONLY — no business logic
│   └── layout/           # Shared app chrome (AppShell, Sidebar, TopBar, StatusPill)
├── features/             # Domain modules grouped by responsibility
│   ├── connect/          # Router login form, gateway input, keychain toggle
│   ├── overview/         # Summary metric cards, quick actions
│   ├── devices/          # Connected devices table, band filter, search, nickname editor
│   ├── wifi/             # 2.4G / 5G SSID & password cards + confirmation dialog
│   └── system/           # Router metadata, reboot modal, credential controls
├── hooks/                # Reusable React hooks (useDebouncedValue, useCopyToClipboard, useRouterPolling)
├── lib/                  # Pure TS helpers & Tauri IPC bridge (tauri-api.ts, validators.ts, device-labels.ts, utils.ts)
├── stores/               # Lightweight Zustand state (only for cross-feature app/session state)
├── styles/               # Modular CSS grouped by responsibility (tokens.css, base.css, scrollbars.css)
└── types/                # Shared TypeScript interfaces mirroring src-tauri/src/models.rs
```

- Keep feature-specific components, helpers, and sub-types inside `src/features/<feature>/`. Promote to `src/components/`, `src/hooks/`, or `src/lib/` only when shared across 2+ features.
- Delete unused template files, dead code, and obsolete CSS immediately—never leave orphaned files in the repo.

---

## 4. Code Quality: DRY, SRP & Anti-Spaghetti Rules

1. **Single Responsibility Principle (SRP):**
   - Each module, hook, and component should do **one job cleanly**. Separate data fetching/IPC orchestration (custom hooks / `src/lib/tauri-api.ts`) from pure formatting/validation (`src/lib/`) and presentational UI (`src/features/`).
   - If a component exceeds ~200–250 lines or mixes state management, validation, and complex JSX, extract focused sub-components or hooks.
2. **DRY Without Over-Abstraction:**
   - Maintain a single source of truth for router types (`src/types/router.ts`), validation rules (`src/lib/validators.ts`), IPC calls (`src/lib/tauri-api.ts`), and band/status display metadata.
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
   - Use semantic tokens (`bg-background`, `bg-card`, `text-muted-foreground`, `text-band-5g`) and canonical Tailwind v4 utilities (`tailwind-lint` clean).
2. **Lucide `Icon` Suffix Rule (Strict):**
   - Always import Lucide icons directly from `lucide-react` with the **`Icon` suffix** (e.g., `RouterIcon`, `WifiIcon`, `LaptopIcon`, `ShieldCheckIcon`, `RefreshCwIcon`, `CopyIcon`, `CheckIcon`, `PowerIcon`, `XIcon`), including inside generated shadcn/ui components.
   - Use `LucideIcon` from `lucide-react` when typing reusable icon props.
3. **shadcn/ui (Radix UI) & Anti-AI-Slop Craft:**
   - Always compose installed `@/components/ui/*` primitives before building custom controls. After running `shadcn add`, verify `cn` imports point to `@/lib/utils` and Lucide imports use the `Icon` suffix.
   - Keep active states flat and crisp (`bg-muted text-foreground border border-white/10`), use concentric border radii (`rounded-xl` + `p-1.5` → `rounded-lg`), and avoid decorative eyebrow pills or drop-shadow clutter.
4. **WCAG AA Accessibility & Motion:**
   - Maintain WCAG AA contrast (full `text-muted-foreground` or stronger—never sub-AA opacity modifiers on readable text).
   - Provide `aria-label` on icon-only buttons, pair status colors with text/badges, preserve keyboard navigation and visible focus rings, keep transitions crisp (`150–200ms` on explicit properties—never `transition-all`), and respect `prefers-reduced-motion`.

---

## 7. DX, Tooling & Verification Gate

- **Package Manager:** `pnpm` (in Windows PowerShell where `.ps1` execution policy is restricted, invoke `pnpm.cmd` / `npx.cmd`).
- **Linting & Formatting:** OXC (`oxlint`, `oxfmt` with `sortTailwindcss`) + `tailwind-lint`, paired with `.vscode/settings.json` (`oxc.oxc-vscode` format-on-save).
- **Mandatory Verification Gate** before wrapping up any milestone:
  - Frontend: `pnpm.cmd typecheck`, `pnpm.cmd lint:all`, `pnpm.cmd format:check`, `pnpm.cmd build` — **0 errors, 0 warnings**.
  - Backend: `cargo check` and `cargo test` in `src-tauri/` — **0 warnings/failures**.
