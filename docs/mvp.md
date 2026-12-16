# ZEDDECK — v1.0 MVP Specification

> Core user flow, desktop features, supported vs. deferred scope boundaries, and acceptance criteria for **ZedDeck v1.0** targeting the **PLDT ZTE F670L** router on **Windows, macOS, and Linux**.

---

## 1. Core User Flow

1. **Launch & Connect:**
   - User opens ZedDeck and sees a focused **Connect to Router** card pre-filled with `https://192.168.1.1` and `admin` (editable for custom gateways/usernames).
   - Optional checkbox: **Save credentials** in the native OS keychain (**Windows Credential Manager**, **macOS Keychain**, or **Linux Keyring**).
   - If saved credentials already exist, ZedDeck offers 1-click **Connect** without ever exposing the password to the UI.
2. **Overview Dashboard:**
   - Displays live summary cards: **Total Connected Devices**, **5 GHz Clients**, **2.4 GHz Clients**, and **Wired LAN Clients**, plus router model (`ZTE F670L`), gateway IP, uptime, CPU/memory telemetry, and last-synced timestamp.
   - Quick actions: **Refresh Now** and **Reboot Router** (with confirmation modal).
3. **Connected Devices (`Devices` view):**
   - Clean, searchable, filterable table of all connected Wi-Fi (`2.4G` / `5G`) and wired (`LAN`) devices.
   - Columns: **Device Name** (editable local nickname + router hostname), **Band / Interface** (`5G`, `2.4G`, `LAN` semantic badges), **IP Address**, **MAC Address**, **Access** (`Blocked` badge + quick **Block / Unblock** action), and **Copy IP / Copy MAC** buttons.
   - **Local Device Nicknames:** Users can assign friendly labels (e.g. `"Living Room TV"`) keyed by MAC address and persisted locally.
4. **Wi-Fi Controls (`Wi-Fi` view):**
   - Separate, clear cards for **2.4 GHz** and **5 GHz** SSIDs (with collapsible secondary SSID slots and Band Steering hint).
   - View & edit **SSID name**, **Wi-Fi password** (with verified `getEncode`/`setEncode` crypto, show/hide toggle, and copy password), **Enable Network**, and **Hide SSID**.
   - Dual client + Rust validation (`1–32` UTF-8 bytes for SSID, `8–63` printable ASCII chars for WPA2/WPA3 passphrase) + confirmation modal showing a redacted diff and disconnect warning.
5. **Access Control (`Access Control` view — Parental Controls / MAC Blocking):**
   - Create, edit, toggle, and delete MAC-based internet blocking rules (`firewall_parentctrl_lua.lua`) with 24/7 or custom day/time schedules.
   - Connected-device quick-picker auto-fills normalized MAC addresses and valid rule names, backed by dual client + Rust validation and self-lockout confirmation warnings.
6. **System & Session (`System` view):**
   - Router hardware/firmware info (`ZTE F670L`, gateway IP, masked-by-default serial reveal/copy, connection status).
   - **Reboot Router** action with explicit confirmation dialog (available on superadmin accounts; graceful privilege message on standard `admin`).
   - **Saved Credentials** controls (`Forget saved credentials` from the native OS keychain) and **Disconnect** (logs out of router cleanly).

---

## 2. Supported vs. Deferred Scope Boundaries

### Supported in v1.0

- Connected Devices (Wi-Fi/LAN monitoring, search, band filter, Copy IP/MAC, local nicknames, quick block/unblock)
- Wi-Fi Controls (SSID, password with verified encryption, Enable, Hide SSID)
- Parental Controls / MAC Blocking (block/unblock internet access by MAC address, 24/7 or scheduled)
- Router Telemetry, auto-relogin on timeout, clean logout on exit, and Reboot (superadmin accounts)
- Cross-Platform OS Keychain & Rust core verified across Windows, macOS, and Linux

### Deferred — Intentionally Excluded for Safety (v1.x)

- **ISP WAN / PON / TR-069 / VoIP configuration** — excluded to prevent accidental loss of ISP fiber provisioning or voice service.

### Deferred — Planned for Later Releases

- **Admin account password change** (`accountMgr`)
- **Port Forwarding, DMZ & Firewall rule editor**
- **System Tray mode & unknown-device alerts**
- **Multi-router adapters** beyond ZTE F670L (other ZTE / Huawei / FiberHome models — architecture is already adapter-ready)

---

## 3. v1.0 Acceptance Criteria

1. Connects cleanly to a live **PLDT ZTE F670L** at `https://192.168.1.1` with zero browser certificate warnings or CORS errors.
2. Accurately lists all active Wi-Fi (`2.4G` / `5G`) and wired (`LAN`) devices with IP, MAC, and hostname, and supports instant search, band filtering, local nicknames, 1-click Copy IP/MAC, and quick Block/Unblock.
3. Updating a 2.4 GHz or 5 GHz SSID / password decodes and re-encodes `KeyPassphrase` with verified firmware crypto, validates inputs, prompts for confirmation, applies cleanly, and handles temporary Wi-Fi reconnection gracefully.
4. Creating, toggling, editing, and deleting Parental Control / MAC Blocking rules validates MAC addresses and schedules on both client and Rust, warns against self-lockout, and syncs cleanly with `firewall_parentctrl_lua.lua`.
5. Router reboot works reliably with confirmation on superadmin accounts (and fails gracefully on standard `admin`), and **Disconnect** / app close logs out cleanly so the browser panel isn't left locked.
6. Saved credentials use the native OS keychain (**Windows Credential Manager**, **macOS Keychain**, or **Linux Secret Service**) exclusively—zero plaintext passwords on disk or in logs.
7. Cleanly handles common edge cases: wrong password, router unreachable, single-session already-logged-in conflict, and idle session expiry (auto-relogin).
