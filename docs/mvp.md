# ZEDDECK — v1.0 MVP Specification

> Core user flow, desktop features, out-of-scope boundaries, and acceptance criteria for **ZedDeck v1.0** targeting the **PLDT ZTE F670L** router.

---

## 1. Core User Flow

1. **Launch & Connect:**
   - User opens ZedDeck and sees a focused **Connect to Router** card pre-filled with `https://192.168.1.1` and `admin` (editable for custom gateways/usernames).
   - Optional checkbox: **Save credentials in Windows Credential Manager** (off or on by choice).
   - If saved credentials already exist, ZedDeck offers 1-click **Connect** (or optional auto-connect on launch) without ever exposing the password to the UI.
2. **Overview Dashboard:**
   - Displays live summary cards: **Total Connected Devices**, **5 GHz Clients**, **2.4 GHz Clients**, and **Wired LAN Clients**, plus router model (`ZTE F670L`), gateway IP, and last-synced timestamp.
   - Quick actions: **Refresh Now** and **Reboot Router** (with confirmation modal).
3. **Connected Devices (`Devices` view):**
   - Clean, searchable, filterable table of all connected Wi-Fi (2.4G / 5G) and LAN devices.
   - Columns: **Device Name** (editable local nickname + router hostname), **Band / Interface** (`5G`, `2.4G`, `LAN` semantic badges), **IP Address**, **MAC Address**, and quick **Copy IP / Copy MAC** action buttons.
   - **Local Device Nicknames:** Users can assign friendly labels (e.g. `"Nomer's PC"`, `"Living Room TV"`) keyed by MAC address and persisted locally so cryptic hostnames like `android-9a3f...` become human-readable.
4. **Wi-Fi Controls (`Wi-Fi` view):**
   - Separate, clear cards for **2.4 GHz** and **5 GHz** SSIDs.
   - View & edit **SSID name**, **Wi-Fi password** (with show/hide toggle + copy password + optional QR code / quick share), **Enable/Disable SSID**, and **Hide SSID** toggle.
   - Inline validation (`1–32` chars for SSID, `8–63` ASCII chars for WPA2/WPA3 passphrase) + confirmation modal warning that wireless clients will momentarily disconnect when applied.
5. **System & Session (`System` view):**
   - Router info (`ZTE F670L`, gateway IP, connection status).
   - **Reboot Router** action with explicit confirmation dialog.
   - **Saved Credentials** controls (`Forget saved credentials` from Windows Credential Manager) and **Disconnect** (logs out of router cleanly).

---

## 2. Outside the v1.0 Scope

- No cloud sync, remote management over the internet, or user accounts
- No advanced ISP-locked WAN/PON/VoIP/TR-069 settings (keeps v1.0 safe and prevents accidental bricking of ISP fiber config)
- No port forwarding, DMZ, or firewall rule editor in v1.0 (candidates for post-MVP)
- No multi-router adapters beyond **ZTE F670L** in v1.0 (architecture is adapter-ready for v1.1+)
- No macOS / Linux installer builds in v1.0 (Windows `.exe` / `.msi` first)

---

## 3. v1.0 Acceptance Criteria

1. Connects cleanly to a live **PLDT ZTE F670L** at `https://192.168.1.1` with zero browser certificate warnings or CORS errors.
2. Accurately lists all active Wi-Fi (`2.4G` / `5G`) and wired (`LAN`) devices with IP, MAC, and hostname, and supports instant search, band filtering, and 1-click Copy IP/MAC.
3. Local device nicknames persist across app restarts and attach cleanly by MAC address.
4. Updating a 2.4 GHz or 5 GHz SSID / password validates inputs, prompts for confirmation, applies cleanly on the router, and handles temporary Wi-Fi reconnection gracefully.
5. Router reboot works reliably with confirmation, and **Disconnect** / app close logs out of the ZTE admin session cleanly so the browser panel isn't left locked.
6. Saved credentials use **Windows Credential Manager** exclusively—zero plaintext passwords on disk or in logs.
7. Cleanly handles common edge cases: wrong password, router unreachable, single-session already-logged-in conflict, and idle session expiry (auto-relogin).
