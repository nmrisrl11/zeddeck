# ZEDDECK — Security & Local-Only Privacy Specification

> Security invariants, hardened local-only CSP, cross-platform credential storage, LAN TLS & proxy scoping, and safe router-mutation guardrails for **ZedDeck**.

---

## 1. Zero-Cloud, Local-Only Architecture & Hardened CSP

- **No external servers:** ZedDeck never sends router IPs, connected device lists, MAC addresses, SSIDs, or passwords to any remote server.
- **No analytics or telemetry:** Zero tracking scripts, zero crash-reporting uploads, zero background phoning home.
- **Rust-side networking only:** All HTTP communication with the router occurs strictly inside `src-tauri/` (Rust), never from WebView `fetch()`.
- **Strict Local-Only Tauri v2 CSP (`src-tauri/tauri.conf.json`):**
  - Enforces `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' ipc: http://ipc.localhost; object-src 'none'; base-uri 'self'; form-action 'self'; frame-src 'none'; frame-ancestors 'none'`.
  - Blocks all external network fetches, external scripts, embedded frames, and remote assets from the WebView while allowing Tauri IPC and local `data:`/`blob:` QR code PNG export.
- **Zero Arbitrary External URL Surface (`open_project_link`):**
  - `src-tauri/capabilities/default.json` grants **only** `core:default` (never `opener:default`), so the WebView cannot open arbitrary URLs or local files.
  - Opening the project's GitHub repository (`https://github.com/nmrisrl11/zeddeck`) or Support page (`https://buymeacoffee.com/nmrisrl11`) passes a strictly typed enum (`ProjectLink::GitHub | ProjectLink::Support`) to the Rust `open_project_link` IPC command, which maps exclusively to those two hardcoded HTTPS URLs via `tauri-plugin-opener`.

---

## 2. LAN Gateway, Self-Signed TLS & Proxy Guardrails

Because the ZTE F670L serves its admin panel over HTTPS with a self-signed certificate (defaulting to `https://192.168.1.1`, though even the same router model frequently lives on non-default private subnets such as `192.168.100.1`, `192.168.0.1`, or `10.0.0.1` behind mesh or cascaded routers), ZedDeck connects to custom private gateways **safely**:

1. **Strict Private-IP Validation (`src-tauri/src/security.rs`):**
   - Before allowing `danger_accept_invalid_certs(true)` on a `reqwest::Client`, `validate_gateway_url` parses the user-provided gateway URL and verifies the host is an **RFC1918 private IPv4 address** (`192.168.0.0/16`, `10.0.0.0/8`, `172.16.0.0/12`) or `127.0.0.1` (for local mock testing).
   - Rejects public IPs, external domains, IPv6 hosts, embedded URL credentials, non-root paths/queries/fragments, and non-HTTP(S) schemes (`file://`, `ftp://`, etc.).
   - `build_lan_http_client()` unconditionally re-validates the gateway URL so no caller can bypass RFC1918 scoping.
2. **Proxy Bypass Guardrail (`.no_proxy()`):**
   - `build_lan_http_client()` explicitly configures `.no_proxy()` on `reqwest::ClientBuilder` so system or environment `HTTP_PROXY` / `HTTPS_PROXY` settings can never intercept or route local router credentials, cookies, or session tokens off-LAN.
3. **No Redirect Following to External Hosts:**
   - Configures `reqwest::redirect::Policy::none()` so a malformed response can never redirect credentials off-LAN.

---

## 3. Credential Handling & Cross-Platform OS Keychain

- **Native OS Storage (`keyring` v3):** Optional "Save credentials" stores only the router password inside the host operating system's native secret store (service name: `com.zeddeck.app`, account: `<gateway>|<username>`) via Cargo target-specific `keyring` features in `src-tauri/Cargo.toml`:
  - **Windows:** Windows Credential Manager (`features = ["windows-native"]`)
  - **macOS:** macOS Keychain (`features = ["apple-native"]`)
  - **Linux:** Secret Service / Linux Keyring (`features = ["sync-secret-service", "crypto-rust"]`)
- **Non-sensitive local preferences & metadata (zero secrets):**
  - Saved connection profile metadata (only gateway URL and username in `profile.json`) is stored in Tauri's per-OS local app config directory (`%APPDATA%/com.zeddeck.app/` on Windows, `~/Library/Application Support/com.zeddeck.app/` on macOS, `~/.config/com.zeddeck.app/` on Linux).
  - Non-sensitive WebView `localStorage` keys:
    - `zeddeck.theme.v1` — `"dark" | "light"` UI theme preference (`src/hooks/use-theme.ts` & `index.html`).
    - `zeddeck.deviceLabels.v1` — custom local device nicknames keyed by MAC address (`src/lib/device-labels.ts`).
    - `zeddeck.knownMacs.v1` — non-sensitive baseline of seen MAC addresses for Unknown-Device Alerts (`src/hooks/use-unknown-device-alerts.ts`).
    - `zeddeck.pref.minimizeToTray.v1` & `zeddeck.pref.unknownDeviceAlerts.v1` — local desktop preference toggles (`src/stores/router-store.ts`).
- **Never store or expose secrets in the frontend:**
  - Never write the router password to `localStorage`, `sessionStorage`, or plaintext JSON.
  - When auto-connecting via saved credentials, the frontend calls `invoke("connect_saved_router")`—Rust reads the password from the OS keychain directly and **never returns the password back to the WebView**.
- **Log & `Debug` Redaction:** Never print `Password`, `NewPassword`, `KeyPassphrase`, `login_token`, `_sessionTOKEN`, `_sessionTmpToken`, `encode`, or `Set-Cookie` / `SID` values in logs, `Debug` output (including redacted `Debug` on `AppState`, `ZteXmlDocument`, `AccountUserRaw`, `ConnectRouterPayload`, `WifiNetwork`, `WifiUpdatePayload`, and `AdminPasswordPayload`), or serialized `RouterError` messages.

---

## 4. Safe Router-Mutation Guardrails

Changing router settings can temporarily disconnect or lock out the user's own device:

1. **Client + Rust Validation for Wi-Fi Updates (`src/lib/validators.ts` & `src-tauri/src/security.rs`):**
   - SSID: `1–32` UTF-8 bytes, control-character stripped and clamped live with `N/32B` byte counter, trimmed, non-empty.
   - WPA2/WPA3 Password: `8–63` printable ASCII characters (`0x20–0x7E`, `maxLength={63}` with live `N / 63 (min 8)` counter and immediate non-ASCII feedback), matching ZTE F670L requirements.
2. **Client + Rust Validation for Access Control (WLAN MAC Filter & Scheduled Blocking):**
   - **MAC address (`formatMacAddressInput` + `validate_mac_address` / `validateMacAddress`):** Auto-formats typed/pasted hex into uppercase colon-separated `AA:BB:CC:DD:EE:FF` (`maxLength={17}`, `N/12 hex` counter), strips non-hex characters, and rejects malformed, incomplete, all-zero (`00:00:00:00:00:00`), or broadcast (`FF:FF:FF:FF:FF:FF`) addresses.
   - **Scheduled rule payload (`validate_parental_control_payload` / `validateParentalControlPayload`):** Rule name `1–32` UTF-8 bytes (control-character stripped, `N/32B` counter), `daysMask` `1..=127` (7-bit Sun–Sat bitmask), valid 24-hour `HH:MM` clock bounds with `startTime < endTime`.
   - **WLAN MAC filter rule (`validate_wlan_mac_filter_rule_payload`):** Non-empty SSID ID, valid rule name (`1–32` UTF-8 bytes), normalized non-broadcast MAC.
   - **Rule deletion (`delete_parental_control` / `delete_wlan_mac_filter_rule`):** Rejects blank, control-character, or sentinel rule IDs.
3. **Client + Rust Validation for Admin Password, Login & Local Nicknames:**
   - **Admin password (`change_admin_password`):** Enforces `8–63` printable ASCII (`maxLength={63}`), ZTE complexity (`>= 15` chars or `>= 3` character classes), confirmation match, and new != current; encrypts both fields using verified firmware AES-256-CBC + RSA-2048 encoding, updates the active in-memory session, and syncs the OS keychain when credentials are saved.
   - **Connect manual form & device nicknames:** Normalizes bare private RFC1918 / `127.0.0.1` IPs on blur (`192.168.1.1` → `https://192.168.1.1`, `maxLength={64}`), validates usernames (`1–64` chars, no control chars), and caps local device nicknames at `32` chars (`MAX_DEVICE_LABEL_LENGTH`) with control-character stripping.
4. **Explicit Confirmation Dialogs:**
   - **Save Wi-Fi Settings / Toggle Radio Power:** Display a clear modal showing a redacted diff or affected band warning that active Wi-Fi clients will disconnect briefly.
   - **Enable White List / Quick Block / Delete Rule:** Warn before enabling WLAN MAC `White List` mode (which drops all non-listed Wi-Fi clients) and warn users not to block their own workstation's MAC address.
   - **Change Admin Password & Reboot Router:** Require explicit confirmation before mutating router auth credentials or restarting the gateway (1–2 minutes downtime).
5. **Graceful Disconnect Handling:**
   - If the user saves new Wi-Fi settings while connected over Wi-Fi, the router may drop the HTTP response mid-flight as it restarts the radio. Handle connection-reset after a valid Wi-Fi apply gracefully (_"Settings sent—reconnecting to router..."_).
6. **Clean Logout on Exit:**
   - Attempt a bounded best-effort router logout (`2s` timeout) when the user clicks **Disconnect**, selects **Quit ZedDeck** from the system tray, or exits ZedDeck (`RunEvent::Exit`) so the F670L's single admin session slot isn't left locked.

---

## 5. Planned Privacy-First Desktop Auto-Updates (Post-v1.0 Contract)

v1.0 ships with zero outbound update checks. When in-app desktop updates are added in `v1.0.x` / `v1.1` (paired with Phase 3 signed bundles in [docs/roadmap.md](roadmap.md)), they must uphold ZedDeck's local-first privacy guarantees:

- **Explicit Consent Only (Zero Surprise Phoning Home):** Update checks use `tauri-plugin-updater` + `tauri-plugin-process` strictly when **user-triggered ("Check for updates")** or behind an explicit **opt-in** preference—never silent background polling on launch by default.
- **Minisign Cryptographic Verification:** Releases publish a minisign-signed GitHub Releases `latest.json` manifest and signed platform bundles; the Rust updater verifies the embedded public key signature before extracting or installing any update.
- **Zero Router or User Telemetry:** Update requests fetch only the static release manifest from GitHub Releases and never transmit router IPs, device inventories, credentials, or unique machine identifiers.
