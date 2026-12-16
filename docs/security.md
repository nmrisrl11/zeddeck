# ZEDDECK — Security & Local-Only Privacy Specification

> Security invariants, credential storage, LAN TLS scoping, and safe router-mutation guardrails for **ZedDeck**.

---

## 1. Zero-Cloud, Local-Only Architecture

- **No external servers:** ZedDeck never sends router IPs, connected device lists, MAC addresses, SSIDs, or passwords to any remote server.
- **No analytics or telemetry:** Zero tracking scripts, zero crash-reporting uploads, zero background phoning home.
- **Rust-side networking only:** All HTTP communication with the router occurs strictly inside `src-tauri/` (Rust), never from WebView `fetch()`.

---

## 2. LAN Gateway & Self-Signed TLS Guardrails

Because the ZTE F670L serves its admin panel over `https://192.168.1.1` with a self-signed certificate, ZedDeck must accept that certificate **safely**:

1. **Strict Private-IP Validation (`src-tauri/src/security.rs`):**
   - Before allowing `danger_accept_invalid_certs(true)` on a `reqwest::Client`, parse the user-provided gateway URL and verify the host is an **RFC1918 private IPv4 address** (`192.168.0.0/16`, `10.0.0.0/8`, `172.16.0.0/12`) or `127.0.0.1` (for local mock testing).
   - Reject public IPs, external domains, or non-HTTP(S) schemes (`file://`, `ftp://`, etc.).
2. **No Redirect Following to External Hosts:**
   - Configure `reqwest::redirect::Policy::none()` (or strictly same-origin) so a malformed response can never redirect credentials off-LAN.

---

## 3. Credential Handling & OS Keychain

- **Storage:** Optional "Remember credentials" stores only the router password inside **Windows Credential Manager** via the Rust `keyring` crate (service name: `com.zeddeck.app`, account: `<gateway>|<username>`).
- **Non-sensitive metadata:** Only the gateway URL, username, and custom local device nicknames (MAC → friendly name) may be stored in local app config (`%APPDATA%/com.zeddeck.app/`).
- **Never store or expose secrets in the frontend:**
  - Never write the router password to `localStorage`, `sessionStorage`, or plaintext JSON.
  - When auto-connecting via saved credentials, the frontend calls `invoke("connect_saved_router")`—Rust reads the password from Windows Credential Manager directly and **never returns the password back to the WebView**.
- **Log Redaction:** Never print `Password`, `login_token`, `_sessionTOKEN`, or `Set-Cookie` / `SID` values in logs, `dbg!()`, or serialized `RouterError` messages.

---

## 4. Safe Router-Mutation Guardrails

Changing router settings can temporarily disconnect the user's own PC if they're on Wi-Fi:

1. **Client + Rust Validation for Wi-Fi Updates:**
   - SSID: `1–32` UTF-8 bytes, trimmed, non-empty.
   - WPA2/WPA3 Password: `8–63` printable ASCII characters (matching ZTE F670L requirements).
2. **Explicit Confirmation Dialogs:**
   - **Save Wi-Fi Settings:** Display a clear modal showing what is changing (e.g., 5 GHz SSID / password) and warning that active Wi-Fi clients will disconnect briefly.
   - **Reboot Router:** Require confirmation noting that internet and Wi-Fi will drop for 1–2 minutes.
3. **Graceful Disconnect Handling:**
   - If the user saves new Wi-Fi settings while connected over Wi-Fi, the router may drop the HTTP response mid-flight as it restarts the radio. Handle connection-reset after a valid Wi-Fi apply gracefully (_"Settings sent—reconnecting to router..."_).
4. **Clean Logout on Exit:**
   - Attempt a best-effort router logout when the user clicks **Disconnect** or closes ZedDeck so the F670L's single admin session slot isn't left locked.
