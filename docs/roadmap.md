# ZEDDECK — Post-MVP Roadmap

> Planned enhancements after the **ZedDeck v1.0** Windows release for ZTE F670L routers.

---

## Phase 1 — Power-User Controls (v1.1)

- **Windows System Tray Mode:** Minimize to tray with live connected-device count tooltip and 1-click reopen.
- **New / Unknown Device Alerts:** Optional native Windows desktop notification when a previously unseen MAC address joins your Wi-Fi.
- **MAC Filter / Device Blocking:** Toggle allowlist/blocklist rules directly from the Connected Devices table.
- **Wi-Fi QR Code Share:** Generate a local `WIFI:T:WPA;S:...;P:...;;` QR code modal so guests can scan to join without reading out the password.

## Phase 2 — Multi-Router Adapter Ecosystem (v1.2)

- Leverage the Rust `RouterAdapter` trait to support additional common ISP GPON routers (especially popular in the Philippines & Southeast Asia):
  - **ZTE family:** F660, F670, F680, F6600P (shared Lua/XML helpers)
  - **Huawei:** HG8145V5 / EchoLife series
  - **FiberHome:** AN5506 / HG6245D series
- Auto-detect router model on connect and select the matching adapter automatically.
- Community adapter contribution guide (`CONTRIBUTING.md`) with fixture recording instructions.

## Phase 3 — Insights & Cross-Platform (v2.0)

- **Traffic & Uptime Telemetry (Local):** Live WAN/LAN RX/TX throughput sparklines polled locally while the app is open.
- **Multi-Router Profiles:** Switch between home, office, or parent's house router profiles.
- **Cross-Platform Builds:** macOS (`.dmg`, macOS Keychain) and Linux (`.AppImage` / `.deb`, Secret Service).
- **Signed Releases & Auto-Updater:** Tauri Updater plugin pointing to GitHub Releases.
