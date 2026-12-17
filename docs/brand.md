# ZEDDECK — Brand Foundation

> Founding identity, naming rationale, product voice, and visual direction for **ZedDeck**.

---

## The Idea

Checking who is connected to your home Wi-Fi or changing your Wi-Fi password shouldn't mean opening a browser, clicking past a scary `Not secure` HTTPS warning on `https://192.168.1.1`, re-typing an admin password every time, and digging through a cramped 2008-era ISP router admin panel.

Not a cloud-tethered router app.
Not an Electron RAM hog.
Not a shady third-party service asking for your network credentials.

Just a fast, open-source, 100% local desktop control deck that talks directly to your **ZTE F670L** router over your own LAN—showing connected devices, Wi-Fi settings, access controls, and router telemetry in a calm, native cross-platform interface.

**Your router, without the 2008 web panel.**

---

## The Name

**ZedDeck** — `/ˈzɛd.dɛk/`

A sharp compound word pairing **Zed** (a subtle nod to ZTE GPON routers without infringing on trademarks) with **Deck** (a tactile, always-ready desktop control deck).

**Why ZedDeck works:**

- **Instant utility vibe:** Sounds like a serious, clean local desktop tool developers and power users actually want pinned to their taskbar or system tray.
- **Short & memorable:** 7 letters, clean GitHub repo slug (`zeddeck`), clean app identifier (`com.zeddeck.desktop`).
- **Trademark-safe for open source:** Avoids using "PLDT" or "ZTE" in the brand name itself, keeping the project safe to distribute and open to supporting additional ZTE/ISP router models in the future.

---

## Product Positioning

| Attribute             | Value                                                                                                                                                                                                                                        |
| :-------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **App Name**          | ZedDeck                                                                                                                                                                                                                                      |
| **Window Title**      | `ZedDeck`                                                                                                                                                                                                                                    |
| **Tagline / Slogan**  | `Your router, without the 2008 web panel.`                                                                                                                                                                                                   |
| **Secondary Slogan**  | `Local-first desktop control for ZTE F670L routers.`                                                                                                                                                                                         |
| **Short Description** | An open-source, 100% local desktop control center for ZTE F670L (PLDT) routers. Inspect connected devices, manage Wi-Fi & access controls, and monitor WAN/LAN telemetry—all without leaving your desktop.                                   |
| **Audience**          | PLDT Fibr / ZTE F670L home users, developers, and power users who want a clean, private, browser-free desktop UI for their router.                                                                                                           |
| **Privacy Model**     | 100% local LAN-only for router operations. Zero cloud servers, zero telemetry, zero background phoning home. Credentials stored exclusively in the native OS keychain (Windows Credential Manager, macOS Keychain, or Linux Secret Service). |

---

## Brand Personality

ZedDeck should feel:

- **Precise** — hardware console clarity (think UniFi Network / Linear / Raycast): crisp tables, monospaced IPs & MACs, zero visual noise.
- **Fast & Native** — lightweight Tauri v2 desktop binary that launches instantly and responds cleanly on Windows, macOS, and Linux.
- **Trustworthy** — transparent local-only indicators (`192.168.1.1 · LAN`), explicit confirmation before disconnecting Wi-Fi or blocking devices, open-source MIT code.
- **Calm** — restrained neutral Dark (default) and Light console surfaces with strictly reserved semantic status colors (Online, Warning, Destructive) instead of rainbow badges or flashy gradients.

---

## Brand Voice & Microcopy

| Context                     | Copy                                                                                                       |
| :-------------------------- | :--------------------------------------------------------------------------------------------------------- |
| Connect Screen Title        | `Connect to your router`                                                                                   |
| Connect Screen Subtitle     | `ZedDeck talks directly to your local gateway. Credentials never leave this PC.`                           |
| Saved Profile CTA           | `Quick Connect`                                                                                            |
| Manual Connect CTA          | `Sign in to Router`                                                                                        |
| Remember Credentials Toggle | `Save credentials in Windows Credential Manager` (OS-aware on macOS / Linux)                               |
| Status Pill (Connected)     | `Connected · 192.168.1.1`                                                                                  |
| Status Pill (Offline/Error) | `Router unreachable`                                                                                       |
| Devices Empty Search        | `No connected devices match your filter.`                                                                  |
| Wi-Fi Save Confirmation     | `Saving Wi-Fi changes will briefly disconnect wireless devices while the router applies the new settings.` |
| Reboot Confirmation         | `Restart router now? Internet and Wi-Fi will be unavailable for about 1–2 minutes.`                        |
| Unofficial Notice (Footer)  | `Open-source local tool for ZTE F670L routers. Not affiliated with ZTE Corporation or PLDT.`               |

---

## Visual Identity Summary

- **Color Philosophy:** Neutral Carbon/Zinc Dark (`#09090b` canvas, `#111114` surface, `#fafafa` primary CTA) and crisp Paper/Zinc Light (`#f8f8fa` canvas, `#ffffff` surface, `#18181b` primary CTA) with neutral focus rings (`#a1a1aa` / `#52525b`) and strictly reserved semantic colors — Emerald (`#34d399` / `#059669`) for live online status, Amber (`#f59e0b` / `#d97706`) for warnings, and Rose (`#e11d48` / `#dc2626`) for destructive actions and errors.
- **Typography:** Clean geometric sans for navigation & controls, paired with technical monospace (`font-mono tabular-nums`) for gateway IPs, device IPs, MAC addresses, SSIDs, and uptime readouts.
- **App Icon & Logo Mark (Finalized):** Tactile dark-carbon squircle housing a sculpted dark-ceramic router console pill (glossy top specular bevel, jewel-bright emerald `#10B981` status LED on the left, three sky-cyan `#38BDF8` & ceramic-white indicator bars on the right) crowned by two bold glossy 3D Wi-Fi signal arcs—optimized with full alpha transparency for desktop icons (`src-tauri/icons/*`), system tray (`16×16`), web favicon (`public/favicon.png`), and in-app chrome (`src/components/brand/zeddeck-logo.tsx`).
