# ZEDDECK — Design System Specification

> Defines the **Desktop Application UI** (dark-first precision hardware/network console built with Tailwind CSS v4 + shadcn/ui Radix primitives).

---

## 1. Color Palette (Dark-First Console UI)

ZedDeck ships **dark-first** to feel like a native Windows hardware utility (light mode can be added post-v1.0 if requested, keeping all tokens semantic via CSS variables in `src/index.css`).

| Token                | Name            | Hex / Value                 | Role                                                        |
| :------------------- | :-------------- | :-------------------------- | :---------------------------------------------------------- |
| `--background`       | Carbon Black    | `#090B0E`                   | Main window canvas                                          |
| `--card`             | Console Slate   | `#11151B`                   | Sidebar, cards, device table container, modals              |
| `--muted`            | Panel Steel     | `#181E27`                   | Recessed tab wells, hover rows, secondary pills             |
| `--foreground`       | Crisp White     | `#F1F5F9`                   | Primary headings, device hostnames, active nav items        |
| `--muted-foreground` | Slate Gray      | `#94A3B8`                   | Secondary labels, helper copy, table column headers         |
| `--border`           | Hairline Steel  | `rgba(255, 255, 255, 0.09)` | `1px` structural dividers and card borders                  |
| `--primary`          | Signal Emerald  | `#10B981`                   | Primary CTAs (`Connect`, `Save Changes`), connected LED dot |
| `--accent-5g`        | Band 5G Cyan    | `#38BDF8`                   | 5 GHz Wi-Fi band badge & indicator                          |
| `--accent-24g`       | Band 2.4G Amber | `#F59E0B`                   | 2.4 GHz Wi-Fi band badge & caution callouts                 |
| `--accent-lan`       | Wired Violet    | `#A78BFA`                   | Ethernet / LAN port badge                                   |
| `--destructive`      | Alert Rose      | `#F43F5E`                   | `Reboot Router`, `Disconnect`, error states                 |

---

## 2. Typography

| Role               | Font Family                  | Weights     | Usage                                                               |
| :----------------- | :--------------------------- | :---------- | :------------------------------------------------------------------ |
| **UI Sans**        | `Plus Jakarta Sans` / system | `400`–`600` | Sidebar nav, headings, form labels, buttons, dialogs                |
| **Technical Mono** | `JetBrains Mono` / monospace | `400`–`500` | Gateway IP, client IPs (`192.168.1.x`), MACs, SSIDs, uptime, counts |

Always apply `tabular-nums` to numeric counters, IPs, and timestamps so live refreshes never cause horizontal layout jitter.

---

## 3. Desktop Window & Layout Geometry

- **Default Window Size:** `1100 × 740 px` (`minWidth: 900`, `minHeight: 620` in `src-tauri/tauri.conf.json`).
- **App Shell Structure:**
  - **Left Sidebar (`220px` fixed):** Brand mark (`ZedDeck`), connection status pill (`192.168.1.1`), primary navigation (`Overview`, `Devices`, `Wi-Fi`, `System`), and bottom `Disconnect` / `Settings` utility row.
  - **Main Content Area (`flex-1`, `overflow-y-auto`, `p-6`):**
    - Top header bar with page title, last-synced timestamp (`Updated 4s ago`), and `Refresh` button.
    - Structured `Card` grid (`gap-4`) with equal-height summary metric cards and spacious data tables.
- **Concentric Border Radii:**
  - Outer cards / dialogs: `rounded-xl` (`12px`) with `p-1.5`–`p-2` recessed wells wrapping `rounded-lg` (`8px`) inner controls.
  - Buttons, inputs, badges: `rounded-md` (`6px`).

---

## 4. Component & Anti-AI-Slop Rules

1. **No decorative clutter:** No gratuitous marketing hero banners inside a desktop utility, no rainbow gradient text, no decorative eyebrow pills above every heading, and no heavy drop shadows.
2. **Flat elevated active states:** Active sidebar items and segmented tabs use crisp flat elevation (`bg-muted text-foreground border border-white/10`), never glowing neon boxes.
3. **Real `shadcn/ui` primitives:** Always use `@/components/ui/*` (`Button`, `Card`, `Input`, `Label`, `Badge`, `Tabs`, `Switch`, `Dialog`, `Table`, `Tooltip`) backed by Radix UI for accessible keyboard focus, Escape-to-close, and ARIA roles.
4. **Lucide `Icon` suffix convention:** Import every Lucide icon with the `Icon` suffix (`RouterIcon`, `WifiIcon`, `LaptopIcon`, `CopyIcon`, `CheckIcon`, `RefreshCwIcon`, `PowerIcon`, `EyeIcon`, `EyeOffIcon`).
5. **Restrained motion:** `150–200ms` ease-out transitions on explicit properties (`transition-colors`, `transition-opacity`), never `transition-all`; respect `prefers-reduced-motion`.
6. **Zero-CLS refresh feedback:** Refreshing router data spins the `RefreshCwIcon` smoothly in place without shifting layout or blanking out the existing device table.
