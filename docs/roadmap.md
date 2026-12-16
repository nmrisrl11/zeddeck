# ZEDDECK — Post-MVP Roadmap

> Planned enhancements after **ZedDeck v1.0** for ZTE F670L routers.
>
> **v1.0 Scope vs. Multi-Router Extensibility:** **v1.0** ships `ZteF670lAdapter` targeting the PLDT ZTE F670L, while the Rust `RouterAdapter` trait (`src-tauri/src/adapters/mod.rs`) strictly isolates all model-specific HTTP endpoints, crypto, and XML parsing so v1.2 ZTE/Huawei/FiberHome adapters plug in without frontend changes.
>
> **Graduated into v1.0:** **WLAN MAC Filtering**, **Scheduled Parental Controls**, **Wi-Fi Radio & Advanced Controls**, **Nearby Wi-Fi Scanner**, **Offline Wi-Fi QR Code Share**, **WAN & Ethernet Port Telemetry**, **Admin Account Password Change (`accountMgr`)**, **Cross-Platform System Tray**, **Unknown-Device Alerts**, **Dark & Light Mode**, and **Cross-Platform OS Keychain Support (Windows, macOS, Linux)** all shipped in **v1.0**.

---

## Safety Boundary (Intentionally Excluded in v1.x)

- **ISP WAN / PON / TR-069 / VoIP Configuration:** Mutating ISP provisioning stays out of scope in v1.x to prevent accidental loss of fiber internet or voice service (read-only WAN status telemetry is supported in v1.0).

---

## Phase 1 — Power-User Networking Controls & Desktop Polish (v1.1 / v1.0.x)

- **Native OS Toast Notifications (`tauri-plugin-notification`):** In v1.0, Unknown-Device Alerts baseline all connected MAC addresses on first load (distinct from `"Unknown Device"` rows in the Devices table, which simply mean a missing DHCP hostname) and reliably surface a dismissible top-of-`<main>` in-app banner whenever a brand-new MAC joins on a subsequent poll. Because Windows WebView2 often blocks the Web `Notification` API, v1.1 adds true native OS toast notifications across Windows, macOS, and Linux via `tauri-plugin-notification`.
- **Privacy-First In-App Desktop Auto-Updates (`v1.0.x` / `v1.1`, paired with Phase 3 signed bundles):** Add `tauri-plugin-updater` + `tauri-plugin-process` backed by minisign-signed GitHub Releases `latest.json` manifests. Update checks will be strictly **user-triggered ("Check for updates") or explicit opt-in** so zero surprise background phoning home ever happens (see [docs/security.md](security.md)).
- **Port Forwarding, DMZ & Firewall Rule Editor:** Safe, validated management of common LAN port-mapping and DMZ rules with conflict checks.
- **DHCP Static Leases / LAN IP Reservations:** Bind friendly MAC-to-IP reservations directly from the Connected Devices view.
- **Local Diagnostics Helpers:** Optional read-only ping / traceroute / DNS lookup tools invoked locally through router diagnostics views (when supported by firmware).

---

## Phase 2 — Multi-Router Adapter Ecosystem (v1.2)

- Build directly on the Rust `RouterAdapter` trait—v1.0 ships `ZteF670lAdapter`, while all protocol/XML/crypto logic stays isolated in `src-tauri/src/adapters/` so additional ISP GPON router adapters (especially popular in the Philippines & Southeast Asia) plug in without frontend changes:
  - **ZTE family:** F660, F670, F680, F6600P (shared Lua/XML/crypto helpers)
  - **Huawei:** HG8145V5 / EchoLife series
  - **FiberHome:** AN5506 / HG6245D series
- Auto-detect router model on connect and select the matching adapter automatically.
- Expand community adapter contribution docs (`CONTRIBUTING.md`) with fixture recording guides.

---

## Phase 3 — Insights & Release Automation (v2.0)

- **Traffic & Uptime Telemetry (Local):** Live WAN/LAN RX/TX throughput sparklines polled locally while the app is open.
- **Multi-Router Profiles:** Switch between home, office, or family router profiles.
- **Signed Cross-Platform Release Bundles:** Code-signed GitHub Releases for Windows (`.exe` / `.msi`), macOS (`.dmg`), and Linux (`.AppImage` / `.deb`) publishing minisign-verified `latest.json` artifacts for the privacy-first user-triggered / opt-in updater (`tauri-plugin-updater` + `tauri-plugin-process`).
