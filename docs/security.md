# ZEDDECK — Security & Local-Only Privacy Specification

> Security invariants, cross-platform credential storage, LAN TLS scoping, and safe router-mutation guardrails for **ZedDeck**.

---

## 1. Zero-Cloud, Local-Only Architecture

- **No external servers:** ZedDeck never sends router IPs, connected device lists, MAC addresses, SSIDs, or passwords to any remote server.
- **No analytics or telemetry:** Zero tracking scripts, zero crash-reporting uploads, zero background phoning home.
- **Rust-side networking only:** All HTTP communication with the router occurs strictly inside `src-tauri/` (Rust), never from WebView `fetch()`.

---

## 2. LAN Gateway & Self-Signed TLS Guardrails

Because the ZTE F670L serves its admin panel over `https://192.168.1.1` with a self-signed certificate, ZedDeck accepts that certificate **safely**:

1. **Strict Private-IP Validation (`src-tauri/src/security.rs`):**
   - Before allowing `danger_accept_invalid_certs(true)` on a `reqwest::Client`, parse the user-provided gateway URL and verify the host is an **RFC1918 private IPv4 address** (`192.168.0.0/16`, `10.0.0.0/8`, `172.16.0.0/12`) or `127.0.0.1` (for local mock testing).
   - Reject public IPs, external domains, or non-HTTP(S) schemes (`file://`, `ftp://`, etc.).
2. **No Redirect Following to External Hosts:**
   - Configure `reqwest::redirect::Policy::none()` so a malformed response can never redirect credentials off-LAN.

---

## 3. Credential Handling & Cross-Platform OS Keychain

- **Native OS Storage (`keyring` v3):** Optional "Remember credentials" stores only the router password inside the host operating system's native secret store (service name: `com.zeddeck.app`, account: `<gateway>|<username>`) via Cargo target-specific `keyring` features in `src-tauri/Cargo.toml`:
  - **Windows:** Windows Credential Manager (`features = ["windows-native"]`)
  - **macOS:** macOS Keychain (`features = ["apple-native"]`)
  - **Linux:** Secret Service / Linux Keyring (`features = ["sync-secret-service", "crypto-rust"]`)
- **Non-sensitive metadata:**
  - Saved connection profile metadata (only gateway URL and username in `profile.json`) is stored in Tauri's per-OS local app config directory (`%APPDATA%/com.zeddeck.app/` on Windows, `~/Library/Application Support/com.zeddeck.app/` on macOS, `~/.config/com.zeddeck.app/` on Linux).
  - Custom local device nicknames (MAC -> friendly name) are stored locally in WebView `localStorage` (`zeddeck.deviceLabels.v1` in `src/lib/device-labels.ts`).
- **Never store or expose secrets in the frontend:**
  - Never write the router password to `localStorage`, `sessionStorage`, or plaintext JSON.
  - When auto-connecting via saved credentials, the frontend calls `invoke("connect_saved_router")`—Rust reads the password from the OS keychain directly and **never returns the password back to the WebView**.
- **Log Redaction:** Never print `Password`, `KeyPassphrase`, `login_token`, `_sessionTOKEN`, `_sessionTmpToken`, `encode`, or `Set-Cookie` / `SID` values in logs, `Debug` output, or serialized `RouterError` messages.

---

## 4. Safe Router-Mutation Guardrails

Changing router settings can temporarily disconnect or block the user's own device:

1. **Client + Rust Validation for Wi-Fi Updates (`src/lib/validators.ts` & `src-tauri/src/security.rs`):**
   - SSID: `1–32` UTF-8 bytes, trimmed, non-empty.
   - WPA2/WPA3 Password: `8–63` printable ASCII characters (matching ZTE F670L requirements).
2. **Client + Rust Validation for Parental Controls / MAC Blocking:**
   - **MAC address (`validate_mac_address` / `validateMacAddress`):** Accepts `:` or `-` separators, normalizes to uppercase colon-separated `AA:BB:CC:DD:EE:FF`, and rejects malformed, all-zero (`00:00:00:00:00:00`), or broadcast (`FF:FF:FF:FF:FF:FF`) addresses.
   - **Rule payload (`validate_parental_control_payload` / `validateParentalControlPayload`):** Rule name `1–32` UTF-8 bytes, `daysMask` `1..=127` (7-bit Sun–Sat bitmask), valid 24-hour `HH:MM` clock bounds with `startTime < endTime`.
   - **Rule deletion (`delete_parental_control`):** Rejects blank/whitespace-only rule IDs.
3. **Explicit Confirmation Dialogs:**
   - **Save Wi-Fi Settings:** Display a clear modal showing a redacted diff of what is changing (e.g., 5 GHz SSID / password) and warning that active Wi-Fi clients will disconnect briefly.
   - **Block / Modify / Delete Parental Control Rule:** Require explicit confirmation on quick-block and rule deletion, and warn users not to accidentally block their own workstation's MAC address.
   - **Reboot Router:** Require confirmation noting that internet and Wi-Fi will drop for 1–2 minutes.
4. **Graceful Disconnect Handling:**
   - If the user saves new Wi-Fi settings while connected over Wi-Fi, the router may drop the HTTP response mid-flight as it restarts the radio. Handle connection-reset after a valid Wi-Fi apply gracefully (_"Settings sent—reconnecting to router..."_).
5. **Clean Logout on Exit:**
   - Attempt a bounded best-effort router logout when the user clicks **Disconnect** or closes ZedDeck (`RunEvent::Exit`) so the F670L's single admin session slot isn't left locked.
