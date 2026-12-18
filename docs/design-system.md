# ZEDDECK — Design System Specification

> Defines the **Desktop Application UI** — a calm, high-craft precision hardware/network console built with **Tailwind CSS v4** and **shadcn/ui (Radix UI)**, shipping **Dark Mode by default** with full **Light Mode** parity.

---

## 1. Theme System & Persistence

- **Default Mode:** Dark (`#09090b` Carbon/Zinc console), with 1-click switching to Light (`#f8f8fa` Paper/Zinc console).
- **Anti-FOUC Initialization (`index.html`):** An inline `<head>` script resolves `localStorage["zeddeck.theme.v1"]` before first paint and sets `html.dark` / `html.light`, `data-theme`, `color-scheme`, and `<meta name="color-scheme">`.
- **Reactive State (`src/hooks/use-theme.ts`):** `useTheme()` uses `useSyncExternalStore` + `storage` events so Login, TopBar, and System Appearance stay synchronized instantaneously.
- **Theme Switcher (`src/components/theme-toggle.tsx`):** `<ThemeToggle variant="segmented" | "icon" | "button" />` — rendered as a crisp `Dark` / `Light` segmented control (`role="group"`, `aria-label="Theme"`, `aria-pressed`) anchored in the top-right `h-14` header on both Login and dashboard `TopBar`, and in the System **Appearance** row.

---

## 2. Color Palette (Semantic Dark + Light Tokens)

All colors live in `src/styles/tokens.css` via `@theme inline`, `:root` / `:root.dark`, and `:root.light`. Components **must** use semantic utilities (`bg-background`, `bg-card`, `bg-muted`, `border-border`, `text-foreground`, `text-muted-foreground`) and **never** hardcode dark-only utilities like `border-white/*` or `bg-zinc-*`.

| Token                  | Dark (Default)              | Light                  | Role                                                                 |
| :--------------------- | :-------------------------- | :--------------------- | :------------------------------------------------------------------- |
| `--background`         | `#09090b`                   | `#f8f8fa`              | Main window canvas                                                   |
| `--card`               | `#111114`                   | `#ffffff`              | Cards, device table container, modals, elevated active segments      |
| `--popover`            | `#141418`                   | `#ffffff`              | Floating surfaces and tooltips                                       |
| `--muted`              | `#18181c`                   | `#f1f1f4`              | Recessed segmented tracks, subtle fills, hover rows                  |
| `--accent`             | `#222228`                   | `#ececf0`              | Quiet interactive hover backgrounds                                  |
| `--foreground`         | `#fafafa`                   | `#09090b`              | Primary headings, hostnames, active nav items                        |
| `--muted-foreground`   | `#a1a1aa`                   | `#52525b`              | Secondary labels, helper copy, table headers, monochrome icons       |
| `--primary`            | `#fafafa`                   | `#18181b`              | High-contrast monochrome primary CTA (`Save Changes`, `Sign in`)     |
| `--primary-foreground` | `#09090b`                   | `#fafafa`              | Text/icons inside primary CTAs                                       |
| `--border`             | `rgba(255, 255, 255, 0.09)` | `rgba(9, 9, 11, 0.1)`  | `1px` structural dividers and card borders                           |
| `--input`              | `rgba(255, 255, 255, 0.14)` | `rgba(9, 9, 11, 0.16)` | Form control borders                                                 |
| `--ring`               | `#a1a1aa`                   | `#52525b`              | Neutral focus ring (zero green/colored focus rings)                  |
| `--sidebar`            | `#0c0c0f`                   | `#f3f3f6`              | Fixed left navigation sidebar surface                                |
| `--sidebar-accent`     | `#18181c`                   | `#e7e7ec`              | Active sidebar item fill                                             |
| `--sidebar-border`     | `rgba(255, 255, 255, 0.08)` | `rgba(9, 9, 11, 0.09)` | Sidebar structural dividers and active item border                   |
| `--status-online`      | `#34d399`                   | `#059669`              | **Reserved:** live connected/online LEDs, copied checkmarks, Good RF |
| `--status-warning`     | `#f59e0b`                   | `#d97706`              | **Reserved:** genuine warnings, syncing state, caution callouts      |
| `--destructive`        | `#e11d48`                   | `#dc2626`              | **Reserved:** destructive confirm buttons, error borders, Black List |
| `--destructive-text`   | `#fb7185`                   | `#be123c`              | **Reserved:** WCAG AA-safe destructive text in both dark and light   |

### Quiet Interface Metadata (`src/lib/device-display.ts`)

Read-only network band labels (`5G`, `2.4G`, `LAN`) use restrained monochrome neutral badges so metadata never competes with interactive buttons or status LEDs:

- **`5G`:** `border-border bg-muted/75 text-foreground/85`
- **`2.4G`:** `border-border bg-muted/50 text-muted-foreground`
- **`LAN`:** `border-border bg-transparent text-muted-foreground`

---

## 3. Typography

| Role               | Font Family             | Weights     | Usage                                                               |
| :----------------- | :---------------------- | :---------- | :------------------------------------------------------------------ |
| **UI Sans**        | System / geometric sans | `400`–`600` | Sidebar nav, headings, form labels, buttons, dialogs                |
| **Technical Mono** | Monospace (`font-mono`) | `400`–`500` | Gateway IP, client IPs (`192.168.1.x`), MACs, SSIDs, uptime, counts |

Always apply `tabular-nums` to numeric counters, IPs, signal strength, and timestamps so live refreshes never cause horizontal layout jitter.

---

## 4. Desktop Window & Layout Geometry

- **Default Window Size:** `1100 × 740 px` (`minWidth: 900`, `minHeight: 620` in `src-tauri/tauri.conf.json`).
- **Connect Screen (`src/features/connect/`):**
  - 2-column desktop split (`h-dvh overflow-hidden flex-col`) with a persistent bottom-pinned `<footer>`.
  - Left column: centered (`max-w-110 mx-auto`) hardware-console brand panel with `<ZedDeckLogo />`, tagline, silent hardware-console LAN schematic (`ConnectHeroVisual`: `This PC` <-> `Gateway` with GPU-only CSS bus pulse disabled under `prefers-reduced-motion` + `HTTPS · LAN` / `RFC1918` / `Keychain` / `0 Cloud` telemetry chips), and a 3-column hairline datasheet spec row (`Direct LAN` · `OS Keychain` · `Zero Cloud`).
  - Right column: independently scrollable auth workspace with top-right `<ThemeToggle variant="segmented" size="sm" />`, optional `SavedProfileBanner` (**Quick Connect** + `destructive-outline` **Forget**), and manual `ConnectForm` (**Sign in to Router**).
- **App Shell Structure (`src/components/layout/app-shell.tsx`):**
  - Fixed `h-dvh` desktop frame with zero window-level scroll jitter.
  - **Left Sidebar (`224px` fixed):** Brand mark (`ZedDeck`), grouped navigation (`Monitor`: Overview, Devices; `Network`: Wi-Fi, Access Control; `System`: System) with quiet right-aligned `font-mono tabular-nums` counters, and a bottom dock consolidating the unified `GatewaySyncDock` card (`src/components/layout/gateway-sync-dock.tsx` composing `StatusPill` with `role="status"`, semantic dot, gateway IP, and `Connected` / `Syncing…` / `Sync issue`; compact sync-error indicator with `AlertCircleIcon` & guidance tooltip when `refreshError` is active; ticking `Updated …` timestamp leaf refreshed every 10s; `Auto · <interval>s` polling switch with tooltip; and `Refresh` button) above `Disconnect`.
  - **Main Content Column (`flex-1 flex-col min-w-0`):**
    - `TopBar` (`h-14`, `shrink-0`): decluttered left side showing strictly the `<h1>` view title; right side anchored with a compact Global Search trigger button (`SearchIcon` + `Ctrl K` / `⌘K` `<kbd>`), monochrome `NotificationCenter` `BellIcon` popover (`src/components/layout/notification-center.tsx`), and `<ThemeToggle variant="segmented" size="sm" />` in the exact same top-right edge alignment as the Login header (`h-14`, `px-6`).
    - Scrollable, banner-free `<main>` inside Radix `ScrollArea` (`min-h-0 flex-1`, zero stacked alert banners so live notifications and sync errors never cause vertical CLS).
    - Persistent `<footer>` (`shrink-0 border-t`) pinned to the bottom edge on every screen (`Open-source local tool for ZTE F670L routers. Not affiliated with ZTE Corporation or PLDT.` + `100% Local` + `ProjectLinks`: `Open Source` GitHub link and understated `Buy me a coffee` CTA).
- **Concentric Border Radii:**
  - Outer cards / dialogs: `rounded-xl` (`12px`) with `p-0.5`–`p-1.5` recessed wells wrapping `rounded-lg` / `rounded-md` inner controls.
  - Buttons, inputs, badges: `rounded-md` (`6px`).

---

## 5. Component & Anti-AI-Slop Rules

1. **Restrained monochrome craft:** High-contrast monochrome primary CTAs, monochrome `text-muted-foreground` section icons, zero rainbow color-coding, zero decorative eyebrow pills, and zero heavy drop shadows.
2. **Clear visual hierarchy between buttons and badges:**
   - Read-only metadata uses flat `Badge` (`default`, `secondary`, `outline`, `status`, `warning`, `destructive`).
   - Interactive table/utility destructive actions (`Block`, `Forget`, `Disconnect`, Overview's `Reboot Router` strip trigger) use `Button variant="destructive-outline"` (calm bordered surface at rest, rose tint on hover); final destructive confirmations (and System's isolated **Power Control** card trigger) use solid `Button variant="destructive"`.
3. **Flat elevated active states:** Active sidebar items use `border-sidebar-border bg-sidebar-accent text-sidebar-accent-foreground`; segmented controls use recessed `bg-muted` tracks with `bg-card border-border shadow-2xs` active segments.
4. **Neutral focus rings:** Inputs and interactive controls use neutral `ring-ring/60` or `border-foreground/40 ring-2 ring-foreground/12` — never colored focus glows.
5. **Real `shadcn/ui` primitives:** Compose all 18 `@/components/ui/*` primitives (`Alert`, `Badge`, `Button`, `Card`, `Checkbox`, `Command`, `Dialog`, `Input`, `Label`, `Popover`, `Progress`, `ScrollArea`, `Select`, `Separator`, `Switch`, `Table`, `Tabs`, `Tooltip`) backed by Radix UI / `cmdk` for accessible keyboard focus, Escape-to-close, and ARIA roles (zero raw native `<select>` or `<input type="time">` controls).
6. **Lucide `Icon` suffix convention:** Import every Lucide icon with the `Icon` suffix (`RouterIcon`, `WifiIcon`, `LaptopIcon`, `CopyIcon`, `CheckIcon`, `RefreshCwIcon`, `PowerIcon`, `MoonIcon`, `SunIcon`).
7. **Crisp, purposeful motion:** `150–200ms` transitions using `--ease-out` (`cubic-bezier(0.23, 1, 0.32, 1)`) on explicit properties (`transition-[color,background-color,border-color,transform]`) — never `transition-all`. Include subtle press feedback (`active:scale-[0.97]`) with `motion-reduce:active:scale-100` and respect `prefers-reduced-motion`.
8. **Zero-CLS refresh feedback:** Refreshing router data spins `RefreshCwIcon` in place without shifting layout or unmounting existing rows.
9. **Calm, low-noise form validation & auto-formatting:** MAC inputs auto-format to uppercase `AA:BB:CC:DD:EE:FF` with subtle `font-mono tabular-nums` counters (`N/12 hex`, `N/32B`, `N / 63`), `aria-invalid`, and `role="alert"` inline feedback shown only once touched/dirty/submitted—never screaming red on initial dialog open.
10. **Unified passive caution & lockout callouts:** Passive guidance and lockout notices (Wi-Fi save/QR/radio disconnect notes, WLAN MAC whitelist/parental self-lockout warnings, System reboot impact note) use `<Alert variant="caution">` or `<Alert variant="caution-destructive">` (`role="note"` by default, borderless left-accented `rounded-r-md border-l-2` notice bar separated by a hairline divider from interactive controls). Reserve boxed `<Alert variant="warning">` and `<Alert variant="destructive">` (`role="alert"`) for active inline runtime errors.
11. **Monochrome Notification Center Dropdown (`src/components/layout/notification-center.tsx`):** Uses a TopBar `Popover` (`BellIcon` trigger + neutral monochrome unread badge, zero colorful badges). Every notification row pairs a monochrome Lucide `*Icon` inside a quiet `rounded-lg border border-border bg-muted/50 text-muted-foreground` well with a subtle monochrome unread dot (`bg-foreground`) and `bg-muted/35` unread tint, bounded scrollable body (`max-h-[min(60dvh,24rem)]`), relative `font-mono tabular-nums` timestamp, quick Sound Mute/Unmute, Mark All Read, Clear All, and a footer jump to **System → General → Notifications & Sound**. See [docs/global-search-and-notifications.md](global-search-and-notifications.md) for the complete icon and event registry.
12. **Recessed `CommandDialog` Global Search & Crisp Modal Scrims (`src/components/layout/global-search-dialog.tsx`, `src/components/ui/dialog.tsx`):** Global Search uses a `bg-popover` outer shell wrapping a recessed inner results container (`mx-2.5 mb-2.5 rounded-xl bg-background ring-1 ring-border`) and a quiet bottom keyboard hint footer (`↑↓ Navigate`, `↵ Open`, `Esc Close` in crisp `<kbd>` chips), built strictly with semantic Dark/Light tokens, monochrome group icons, quiet `Superadmin` metadata tags, and zero `transition-all`. Modal `DialogOverlay` uses a crisp solid-alpha scrim (`bg-black/55`) with **zero `backdrop-blur-*` filters** so dialogs render cleanly without background haze.
