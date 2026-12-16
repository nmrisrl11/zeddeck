# ZEDDECK — Post-MVP Roadmap

> Planned enhancements after **ZedDeck v1.0** for ZTE F670L routers.
>
> **Note:** **Parental Controls / MAC Blocking** and **Cross-Platform Core & OS Keychain Support (Windows, macOS, Linux)** graduated early into **v1.0**.

---

## Safety Boundary (Intentionally Excluded in v1.x)

- **ISP WAN / PON / TR-069 / VoIP Configuration:** Kept out of scope in v1.x to prevent accidental loss of ISP fiber provisioning or voice lines.

---

## Phase 1 — Power-User Controls (v1.1)

- **System Tray Mode:** Minimize to tray with live connected-device count tooltip and 1-click reopen.
- **New / Unknown Device Alerts:** Optional native desktop notification when a previously unseen MAC address joins your Wi-Fi.
- **Admin Account Password Change (`accountMgr`):** Guided router admin password update with automatic OS keychain sync.
- **Port Forwarding, DMZ & Firewall Rule Editor:** Safe, validated management of common LAN port-mapping rules.
- **Wi-Fi QR Code Share:** Generate a local `WIFI:T:WPA;S:...;P:...;;` QR code modal so guests can scan to join without reading out the password.

---

## Phase 2 — Multi-Router Adapter Ecosystem (v1.2)

- Leverage the Rust `RouterAdapter` trait to support additional common ISP GPON routers (especially popular in the Philippines & Southeast Asia):
  - **ZTE family:** F660, F670, F680, F6600P (shared Lua/XML/crypto helpers)
  - **Huawei:** HG8145V5 / EchoLife series
  - **FiberHome:** AN5506 / HG6245D series
- Auto-detect router model on connect and select the matching adapter automatically.
- Expand community adapter contribution docs (`CONTRIBUTING.md`) with fixture recording guides.

---

## Phase 3 — Insights & Release Automation (v2.0)

- **Traffic & Uptime Telemetry (Local):** Live WAN/LAN RX/TX throughput sparklines polled locally while the app is open.
- **Multi-Router Profiles:** Switch between home, office, or family router profiles.
- **Signed Cross-Platform Release Bundles & Auto-Updater:** Signed GitHub Releases for Windows (`.exe` / `.msi`), macOS (`.dmg`), and Linux (`.AppImage` / `.deb`) with Tauri Updater support.
