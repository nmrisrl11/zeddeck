# ZEDDECK — References & Inspiration

> Open-source ZTE protocol references, Tauri v2 desktop patterns, and network utility UX inspirations for **ZedDeck**.

---

## 1. Product & UX Inspiration

- **UniFi Network / LocalSend / Raycast:** Clean, dark-first local hardware/utility aesthetics—crisp `1px` borders, monospaced technical metadata (`IP`, `MAC`, `Band`), instant search, and zero marketing bloat.
- **Tailscale Desktop Client:** Lightweight native tray utility that stays out of the way and opens quickly when you need status or quick actions.

---

## 2. Open-Source Technical References

| Reference / Ecosystem                                                       | Stack               | What to Reference                                                                                                                             |
| :-------------------------------------------------------------------------- | :------------------ | :-------------------------------------------------------------------------------------------------------------------------------------------- |
| **ZTE Home Assistant Trackers (e.g., `zte_tracker` / ZTE Lua XML clients)** | Python / HTTP + XML | Reference for ZTE `login_token`, `SHA256(password + token)`, `_sessionTOKEN` rotation, and `menuView`/`menuData`                              |
| **Tauri v2 Official Docs** (`https://v2.tauri.app`)                         | Rust + Vite + React | `#[tauri::command]`, managed `State`, capabilities/permissions, system tray, and Windows NSIS/MSI, macOS DMG, and Linux DEB/AppImage bundling |
| **shadcn/ui (Vite + Tailwind v4)** (`https://ui.shadcn.com`)                | React + Radix UI    | Accessible desktop-grade `Table`, `Dialog`, `Tabs`, `Switch`, `Tooltip`, and CSS variable theming                                             |
| **`keyring-rs`** (`https://github.com/hwchen/keyring-rs`)                   | Rust                | Cross-platform OS keychain integration (Windows Credential Manager, macOS Keychain, and Linux Secret Service) for zero-plaintext credentials  |
| **`quick-xml`** (`https://github.com/tafia/quick-xml`)                      | Rust                | Fast, low-memory XML parsing for ZTE `status_lan_info_lua.lua` and `wlan_client_stat_lua.lua` payloads                                        |

---

## 3. Usage Guidelines

- Use external ZTE scripts strictly as **protocol reference**—always verify exact endpoint tags and XML field names against live captures from our target **PLDT ZTE F670L** firmware (since ISP firmware builds vary).
- Keep all ZedDeck code, UI components, and documentation authored cleanly under the MIT license.
