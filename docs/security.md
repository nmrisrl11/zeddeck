# ZEDDECK — Security & Local-Only Privacy Specification

> Security invariants, hardened local-only CSP, cross-platform credential storage, LAN TLS & proxy scoping, and safe router-mutation guardrails for **ZedDeck**.

---

## 1. Zero-Cloud, Local-Only Architecture & Hardened CSP

- **No external servers for router operations:** ZedDeck never sends router IPs, connected device lists, MAC addresses, SSIDs, or passwords to any remote server.
- **No analytics or telemetry:** Zero tracking scripts, zero crash-reporting uploads, zero background phoning home.
- **Rust-side networking only:** All HTTP communication with the router occurs strictly inside `src-tauri/` (Rust), never from WebView `fetch()`.
- **Strict Local-Only Tauri v2 CSP (`src-tauri/tauri.conf.json`):**
  - Enforces `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' ipc: http://ipc.localhost; object-src 'none'; base-uri 'self'; form-action 'self'; frame-src 'none'; frame-ancestors 'none'`.
  - Blocks all external network fetches, external scripts, embedded frames, and remote assets from the WebView while allowing Tauri IPC and local `data:`/`blob:` QR code PNG, CSV/JSON device inventory, and local backup exports.
- **Minimal WebView Capability Surface (`capabilities/default.json`):**
  - `src-tauri/capabilities/default.json` grants **only** `["core:default"]`—never `opener:default`, `notification:default`, `autostart:default`, or `updater:default`. All 4 Tauri plugins (`opener`, `notification`, `autostart`, `updater`) are invoked strictly through validated Rust `#[tauri::command]` guards.
  - Opening the project's GitHub repository (`https://github.com/nmrisrl11/zeddeck`) or Support page (`https://buymeacoffee.com/nmrisrl11`) passes a strictly typed enum (`ProjectLink::GitHub | ProjectLink::Support`) to the Rust `open_project_link` IPC command, which maps exclusively to those two hardcoded HTTPS URLs via `tauri-plugin-opener`.

---

## 2. LAN Gateway, Self-Signed TLS & Proxy Guardrails

Because the ZTE F670L serves its admin panel over HTTPS with a self-signed certificate (defaulting to `https://192.168.1.1`, though even the same router model frequently lives on non-default private subnets such as `192.168.100.1`, `192.168.0.1`, or `10.0.0.1` behind mesh or cascaded routers), ZedDeck connects to custom private gateways **safely**:

1. **Strict Private-IP Validation (`src-tauri/src/security.rs`):**
   - Before allowing `danger_accept_invalid_certs(true)` on a `reqwest::Client`, `validate_gateway_url` parses the user-provided gateway URL and verifies the host is an **RFC1918 private IPv4 address** (`192.168.0.0/16`, `10.0.0.0/8`, `172.16.0.0/12`) or `127.0.0.1` (for local mock testing).
   - Rejects public IPs, external domains, IPv6 hosts, embedded URL credentials, non-root paths/queries/fragments, and non-HTTP(S) schemes (`file://`, `ftp://`, etc.). Users always enter the root gateway URL (`https://192.168.1.1` or `http://192.168.1.1`); optional custom login portal paths are validated separately and joined strictly against the validated RFC1918 origin.
   - `build_lan_http_client()` unconditionally re-validates the gateway URL so no caller can bypass RFC1918 scoping.
2. **Strict Login Portal Path Validation (`validate_login_path` / `validateLoginPath`):**
   - Optional custom login portal paths (Connect **Advanced → Login Portal Path** and System Saved Profiles) are normalized and validated identically in Rust (`src-tauri/src/security.rs::validate_login_path`) and TypeScript (`src/lib/validators.ts::validateLoginPath` / `normalizeLoginPath`).
   - Empty values, whitespace, and `"/"` normalize to `None`/`null` (root portal default); a single trailing `"/"` is trimmed when length `> 1`.
   - Non-empty paths must start with `/`, stay within `64` characters (`MAX_LOGIN_PATH_LENGTH`), contain only `[A-Za-z0-9/_-]`, and strictly reject path traversal (`..`), consecutive slashes (`//`), query strings (`?`), fragments (`#`), whitespace, and Unicode control characters.
   - Resolved paths are always joined strictly against the already-validated RFC1918 gateway origin and are never logged alongside credentials.
3. **Non-Destructive Gateway Fingerprinting (`adapters/registry.rs::probe_gateway`):**
   - Before authentication, `probe_gateway()` re-validates both the gateway URL (`validate_gateway_url`) and optional `login_path` (`validate_login_path`) and constructs its HTTP client exclusively via `build_lan_http_client()` (RFC1918 + `.no_proxy()` + `reqwest::redirect::Policy::none()`).
   - Performs strictly read-only `GET` probes (`/?_type=loginData&_tag=login_entry`, optional custom portal shell, and `/` HTML shell) transmitting **zero credentials** to detect the adapter family (`zte_lua_v9`) or fail cleanly with `RouterError::UnsupportedRouter`.
4. **Proxy Bypass Guardrail (`.no_proxy()`):**
   - `build_lan_http_client()` explicitly configures `.no_proxy()` on `reqwest::ClientBuilder` so system or environment `HTTP_PROXY` / `HTTPS_PROXY` settings can never intercept or route local router credentials, cookies, or session tokens off-LAN.
5. **No Redirect Following to External Hosts:**
   - Configures `reqwest::redirect::Policy::none()` so a malformed response can never redirect credentials off-LAN.
6. **PLDT Transport Encryption Preservation (`adapters/zte_f670l/crypto.rs`):**
   - `detect_shell_crypto_config()` inspects ZTE portal shell HTML for `commConf` JSON (`getEncode`, `setEncode`, `IntegCheck`) and RSA public-key / encryption markers (`asyEncode`, `encryptKey`, `encodeParaValue`).
   - **Invariant:** Whenever `commConf`, an RSA key, or any encryption marker is present—or when the response is not a recognized plaintext ZTE shell—ZedDeck preserves full PLDT F670L encrypted defaults (`get_encode: true`, `set_encode: true`, `integ_check: true`) so AES-256-CBC + RSA-2048 field wrapping and `Check` integrity headers are never silently downgraded. Plaintext mode is selected only on recognized ZTE shells that explicitly advertise `setEncode: false` or genuinely omit all encryption markers.

---

## 3. Credential Handling & Cross-Platform OS Keychain

- **Native OS Storage (`keyring` v3):** Optional "Save credentials" stores only the router password inside the host operating system's native secret store (service name: `com.zeddeck.desktop`, account: `<gateway>|<username>`) via Cargo target-specific `keyring` features in `src-tauri/Cargo.toml`:
  - **Windows:** Windows Credential Manager (`features = ["windows-native"]`)
  - **macOS:** macOS Keychain (`features = ["apple-native"]`)
  - **Linux:** Secret Service / Linux Keyring (`features = ["sync-secret-service", "crypto-rust"]`)
- **Non-sensitive local preferences & metadata (zero secrets):**
  - Multi-router saved profile metadata (`SavedProfilesStore` / `SavedRouterProfile` — profile name, gateway URL, username, `hasSavedPassword` flag, optional non-sensitive `loginPath` and `adapterId` metadata, and last-connected timestamp; **zero password fields**) is stored in `<app_config_dir>/profiles.json` (`%APPDATA%/com.zeddeck.desktop/` on Windows, `~/Library/Application Support/com.zeddeck.desktop/` on macOS, `~/.config/com.zeddeck.desktop/` on Linux), with automatic one-way migration from legacy `profile.json`. Deleting a profile removes its OS keychain credential only when no other saved profile shares the same `<gateway>|<username>` account.
  - Non-sensitive WebView `localStorage` keys:
    - `zeddeck.theme.v1` — `"dark" | "light"` UI theme preference (`src/hooks/use-theme.ts` & `index.html`).
    - `zeddeck.deviceLabels.v1` — custom local device nicknames keyed by MAC address (`src/lib/device-labels.ts`).
    - `zeddeck.knownMacs.v1` — non-sensitive baseline of seen MAC addresses for Unknown-Device Alerts (`src/lib/unknown-device-alerts.ts`).
    - `zeddeck.deviceEvents.v1` — bounded local device join/leave/IP-change activity log (capped at 100 events, `src/lib/device-events.ts`).
    - `zeddeck.notifications.v1` — bounded Notification Center history (capped at 50 sanitized entries, zero secrets, scoped via `src/lib/storage-scope.ts`, `src/lib/notifications.ts`).
    - `zeddeck.pref.notifications.v1` — non-sensitive Notification Center category toggles and synthetic Web Audio sound style/volume preferences (`src/lib/notifications.ts`, scoped via `src/lib/storage-scope.ts`).
    - `zeddeck.pref.minimizeToTray.v1` & `zeddeck.pref.unknownDeviceAlerts.v1` — tray and new-device alert preference toggles (`src/stores/router-store.ts`).
    - `zeddeck.pref.pollingIntervalMs.v1` — auto-refresh polling cadence (`10_000 | 15_000 | 30_000 | 60_000`, default `15_000`, `src/stores/router-store.ts`).
    - `zeddeck.pref.wanAlerts.v1` — WAN outage/restoration alert toggle (default `true`, synced with `notificationPrefs.notifyWan`, `src/stores/router-store.ts`).
    - `zeddeck.pref.autoCheckUpdates.v1` — explicit opt-in startup update check toggle (default `false`, `src/stores/router-store.ts`).
- **Never store or expose secrets in the frontend:**
  - Never write the router password to `localStorage`, `sessionStorage`, `profiles.json`, backup JSON, or plaintext files.
  - When auto-connecting via saved credentials (`connect_saved_router` or `connect_saved_profile`), Rust reads the password from the OS keychain directly and **never returns the password back to the WebView**.
- **Log & `Debug` Redaction:** Never print `Password`, `NewPassword`, `KeyPassphrase`, `login_token`, `_sessionTOKEN`, `_sessionTmpToken`, `encode`, or `Set-Cookie` / `SID` values in logs, `Debug` output (including custom redacted `Debug` on all 15 sensitive Rust structs: `AppState`, `ActiveSession`, `SessionInner`, `ZteF670lAdapter`, `LoginEntryResponse`, `ZteXmlDocument`, `AccountUserRaw`, `BandSteeringSlotRaw`, `DdnsConfigRaw`, `ConnectRouterPayload`, `SaveRouterProfilePayload`, `WifiNetwork`, `WifiUpdatePayload`, `AdminPasswordPayload`, and `DdnsUpdatePayload`), or serialized `RouterError` messages. `DdnsConfig` never returns a stored DDNS password back to the WebView (exposing only a boolean `hasPassword` indicator).

---

## 4. Safe Router-Mutation Guardrails

Changing router settings can temporarily disconnect or lock out the user's own device:

1. **Client + Rust Validation for Wi-Fi, Schedule & Band Steering (`src/lib/validators.ts` & `src-tauri/src/security.rs`):**
   - SSID: `1–32` UTF-8 bytes, control-character stripped and clamped live with `N/32B` byte counter, trimmed, non-empty.
   - WPA2/WPA3 Password: `8–63` printable ASCII characters (`0x20–0x7E`, `maxLength={63}` with live `N / 63 (min 8)` counter and immediate non-ASCII feedback), matching ZTE F670L requirements.
   - Per-SSID `maxClients`: validated to `1..=64` when provided.
   - Wi-Fi Radio Sleep Schedule (`set_wifi_radio_schedule`): valid 24-hour `HH:MM` times (`validate_time_hhmm`), overnight windows supported, identical start/end rejected when enabled.
   - Band Steering tuning (`update_band_steering_config`): `rssiLimit24g` and `rssiLimit5g` validated to `-95..=-30` dBm (`validate_rssi_limit`).
   - Manual Wi-Fi RF controls (`update_wifi_rf_config` / `validateWifiRfPayload`): validates non-empty radio ID, channel & bandwidth tokens (rejecting control characters), and TX power bounds (`1..=100%`), while preserving all untouched `OBJ_WLANSETTING_ID` fields from the current router config.
2. **Client + Rust Validation for DHCP, Access Control & Router Security:**
   - **MAC address (`formatMacAddressInput` + `validate_mac_address` / `validateMacAddress`):** Auto-formats typed/pasted hex into uppercase colon-separated `AA:BB:CC:DD:EE:FF` (`maxLength={17}`, `N/12 hex` counter), strips non-hex characters, and rejects malformed, incomplete, all-zero (`00:00:00:00:00:00`), or broadcast (`FF:FF:FF:FF:FF:FF`) addresses.
   - **DHCP static lease (`validate_dhcp_static_lease_payload` / `validateDhcpStaticLeasePayload`):** Reservation name `1–32` UTF-8 bytes (no control characters), normalized non-zero/non-broadcast MAC, strict RFC1918 LAN IPv4 (rejecting loopback, `0.0.0.0`, multicast/broadcast, and public IPs), and non-blank validated lease ID on deletion.
   - **Scheduled rule payload (`validate_parental_control_payload` / `validateParentalControlPayload`):** Rule name `1–32` UTF-8 bytes (control-character stripped, `N/32B` counter), `daysMask` `1..=127` (7-bit Sun–Sat bitmask), valid 24-hour `HH:MM` clock bounds with `startTime < endTime`.
   - **WLAN MAC filter rule (`validate_wlan_mac_filter_rule_payload`):** Non-empty SSID ID, valid rule name (`1–32` UTF-8 bytes), normalized non-broadcast MAC.
   - **Port forwarding rule (`validate_port_forwarding_payload` / `validatePortForwardingPayload`):** Rule name `1–64` UTF-8 bytes (no control characters); `internalClient` strictly validated as a private RFC1918 LAN IPv4 address (explicitly rejecting loopback `127.0.0.0/8`, `0.0.0.0`, multicast/broadcast, and public IPs); external and internal port bounds `1..=65535` with `start <= end`; optional `remoteHostStart`/`remoteHostEnd` validated as IPv4 (defaulting to `0.0.0.0`); overlapping external port/protocol conflicts surfaced inline; quiet CGNAT (`100.64.0.0/10`) WAN caution displayed when applicable.
   - **DMZ, Firewall & UPnP (`validate_dmz_payload`, `validate_firewall_config_payload`, `validate_upnp_config_payload`):** DMZ requires a strict RFC1918 LAN IPv4 target whenever enabled (and preserves `WANCViewName`); Firewall validates `Low`/`Medium`/`High` level and Anti-DoS `Threshold` (`1..=65535`); UPnP enforces firmware `ADPeriod` (`4..=1440` min) and `TTL` (`1..=255` hops) bounds.
   - **URL Filtering & Dynamic DNS (`validate_url_filter_rule_payload`, `validate_ddns_update_payload`):** URL filter rules enforce `1–32` UTF-8 byte names and `1–128` printable ASCII URL/domain tokens without whitespace or control characters, while `set_url_filter_policy` preserves `MacFilterEnable`/`MacFilterTarget`. DDNS validates provider, username (`1–64`), domain hostname (`1–128`), and optional password (`<= 64` printable ASCII), encrypts `Password` via verified `setEncode` AES-256-CBC + RSA-2048 + `Check` header, and never echoes saved passwords back to the WebView.
   - **Rule deletion (`delete_parental_control` / `delete_wlan_mac_filter_rule` / `delete_port_forwarding_rule` / `delete_dhcp_static_lease` / `delete_url_filter_rule`):** Rejects blank, control-character, or sentinel rule IDs.
3. **Client + Rust Validation for Admin Password, Login, Profiles & Local Nicknames:**
   - **Admin password (`change_admin_password`):** Enforces `8–63` printable ASCII (`maxLength={63}`), ZTE complexity (`>= 15` chars or `>= 3` character classes), confirmation match, and new != current; encrypts both fields using verified firmware AES-256-CBC + RSA-2048 encoding, updates the active in-memory session, and syncs the OS keychain when credentials are saved.
   - **Connect manual form, profiles & device nicknames:** Normalizes bare private RFC1918 / `127.0.0.1` IPs on blur (`192.168.1.1` → `https://192.168.1.1`, `maxLength={64}`), validates usernames (`1–64` chars, no control chars), validates profile names (`1–40` chars, trimmed, no control chars), and caps local device nicknames at `32` chars (`MAX_DEVICE_NICKNAME_LENGTH`) with control-character stripping.
4. **Explicit Confirmation Dialogs:**
   - **Save Wi-Fi Settings / RF Channel & Power / Toggle Radio Power:** Display a clear modal showing a redacted diff or affected band warning that active Wi-Fi clients will disconnect briefly.
   - **Enable White List (MAC or URL Filter) / Quick Block / Delete Rule / DMZ Host / Lowering or Disabling Firewall:** Warn before enabling WLAN MAC `White List` or URL Filter `White List` mode, warn users not to block their own workstation's MAC address, require explicit confirmation with an exposure caution before enabling **DMZ Host**, and confirm before disabling the router Firewall or setting Firewall security level to `Low`.
   - **Change Admin Password, Reboot Router & Install App Update:** Require explicit confirmation before mutating router auth credentials, restarting the gateway (1–2 minutes downtime), or logging out and restarting ZedDeck for an update.
5. **Graceful Disconnect Handling:**
   - If the user saves new Wi-Fi settings while connected over Wi-Fi, the router may drop the HTTP response mid-flight as it restarts the radio. Handle connection-reset after a valid Wi-Fi apply gracefully (_"Settings sent—reconnecting to router..."_).
6. **Clean Logout on Exit & Before Update Install:**
   - Attempt a bounded best-effort router logout (`2s` timeout) when the user clicks **Disconnect**, selects **Quit ZedDeck** from the system tray, installs an app update (`updater::install_app_update`), or exits ZedDeck (`RunEvent::Exit`) so the F670L's single admin session slot isn't left locked.

---

## 5. Desktop Utilities, Local Networking & Privacy-First Updates (Implemented)

1. **Privacy-First In-App Desktop Updates (`src-tauri/src/updater.rs` & `.github/workflows/release.yml`):**
   - **Explicit Consent Only (Zero Surprise Phoning Home):** Update checks (`check_for_app_update`) run strictly when **user-triggered ("Check for updates")** or behind the explicit **opt-in** preference `zeddeck.pref.autoCheckUpdates.v1` (**default `false`**). Rust never schedules or runs automatic update checks on boot.
   - **Minisign Cryptographic Verification:** Resolves the embedded minisign public key (`ZEDDECK_UPDATER_PUBKEY` compile-time env or `plugins.updater.pubkey`) and fetches only the static HTTPS release manifest (`https://github.com/nmrisrl11/zeddeck/releases/latest/download/latest.json`). Local/unsigned builds without a signing key return `{ configured: false, updateAvailable: false }` immediately with **zero network requests**. Before installing, `install_app_update` downloads and verifies the minisign signature, executes a bounded best-effort router logout (`2s`), installs, and restarts via core `app.request_restart()`.
   - **Zero Router or User Telemetry:** Update requests never transmit router IPs, device inventories, credentials, or unique machine identifiers.

### 5.1 Minisign Updater Key Setup, Backup & Rotation

> **Never commit private keys or passwords to Git.** Only the minisign **public key** is safe to embed in release binaries; the private key and its passphrase belong exclusively in an encrypted password manager and GitHub Actions repository secrets.

1. **Creating a Keypair (If None Exists):**
   - **Windows (PowerShell):**
     ```powershell
     pnpm.cmd tauri signer generate -w "$env:USERPROFILE\.tauri\zeddeck.key"
     ```
   - **macOS / Linux:**
     ```bash
     pnpm tauri signer generate -w ~/.tauri/zeddeck.key
     ```
   - This creates two files outside the repository:
     - `zeddeck.key` — the **private signing key** (never commit; back up encrypted in a password manager alongside the key password you chose).
     - `zeddeck.key.pub` — the **public verification key** embedded into signed builds so installed clients can verify future updates.
2. **GitHub Actions Secrets Wiring (`.github/workflows/release.yml`):**
   - Configure three repository secrets under **Settings → Secrets and variables → Actions**:
     - `TAURI_SIGNING_PRIVATE_KEY` — full contents of `zeddeck.key` (placeholder: `untrusted comment: ...`).
     - `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` — password protecting `zeddeck.key` (optional; omit or leave blank only if the key was generated without a password).
     - `ZEDDECK_UPDATER_PUBKEY` — full contents of `zeddeck.key.pub` (placeholder: `dW50cnVzdGVkIGNvbW1lbnQ6...`).
   - When `TAURI_SIGNING_PRIVATE_KEY` is present in GitHub Actions, `.github/workflows/release.yml` writes a temporary `src-tauri/target/updater-signing.conf.json` `--config` override setting `bundle.createUpdaterArtifacts: true` and `plugins.updater.pubkey: $ZEDDECK_UPDATER_PUBKEY`, passes `ZEDDECK_UPDATER_PUBKEY` to Rust compile-time `option_env!("ZEDDECK_UPDATER_PUBKEY")`, signs all platform updater bundles via `tauri-apps/tauri-action`, and uploads `latest.json` (`includeUpdaterJson: true`).
   - Local developer builds and forks without signing secrets keep `createUpdaterArtifacts: false` and `pubkey: ""` in `src-tauri/tauri.conf.json`, so `check_for_app_update` returns `{ configured: false, updateAvailable: false }` with zero network requests.
3. **Safe Key Rotation & Loss Recovery:**
   - **Proactive rotation (when you still have the old private key):**
     1. Generate a new keypair (e.g., `zeddeck-v2.key` and `zeddeck-v2.key.pub`) and back it up in your password manager.
     2. Update **only** `ZEDDECK_UPDATER_PUBKEY` to the **new** public key while keeping `TAURI_SIGNING_PRIVATE_KEY` (and its password) set to the **old** private key.
     3. Publish a **bridge release** (signed with the old private key, embedding the new public key). Existing installations verify the bridge release against the old public key and install binaries pinned to the new public key.
     4. After users have had time to upgrade to the bridge release, switch `TAURI_SIGNING_PRIVATE_KEY` (and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`) to the **new** private key for the following release.
   - **Emergency rotation (if the old private key is lost or compromised):**
     1. Immediately generate a fresh keypair and replace all three GitHub Actions secrets (`TAURI_SIGNING_PRIVATE_KEY`, `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`, `ZEDDECK_UPDATER_PUBKEY`).
     2. Publish a new release signed with the new keypair.
     3. State clearly in the GitHub release notes that existing installations pinned to the old public key will reject the new signature by design and must download and install the new release manually once from GitHub Releases to re-anchor trust.
4. **Release Checksums (`SHA256SUMS.txt`) & Optional VirusTotal v3 Verification (`VIRUSTOTAL_API_KEY`):**
   - After all platform builds upload to the draft release, the `finalize-release` job in `.github/workflows/release.yml` downloads each release artifact (excluding `*.sig`, `latest.json`, and prior `SHA256SUMS.txt`), computes SHA-256 digests, replaces/uploads `SHA256SUMS.txt`, and idempotently updates the draft release notes (`<!-- zeddeck-verification-start --> ... <!-- zeddeck-verification-end -->`) and `$GITHUB_STEP_SUMMARY`.
   - To enable automated **VirusTotal v3** installer scanning (Windows `.msi`/`.exe`, macOS `.dmg`, Linux `.AppImage`/`.deb`), add an optional `VIRUSTOTAL_API_KEY` secret under **Settings → Secrets and variables → Actions**. It is injected strictly via `env:` (never logged), paced at `16s` between requests for free-tier `4 req/min` compliance, degrades gracefully with warnings on transient API/rate-limit errors, and skips cleanly when unset.

### 5.2 Local Desktop & Host Utilities

1. **Rust-Gated Native OS Notifications, Synthetic Web Audio Cues & Login Autostart (`src-tauri/src/notifications.rs`, `src/lib/notification-sound.ts` & `lib.rs`):**
   - **Native Toasts (`tauri-plugin-notification`):** Sanitized in Rust (control characters stripped, title clamped to `80` chars, body clamped to `240` chars) and burst-throttled (`NotificationState` enforces a `2s` minimum interval) to prevent toast floods on noisy LANs.
   - **Zero-Asset Web Audio Sound Engine (`src/lib/notification-sound.ts`):** In-app notification cues are synthesized purely via Web Audio API oscillators with 350ms burst throttling — zero bundled or external audio files and **zero CSP weakening** (`src-tauri/tauri.conf.json` remains unchanged; see [docs/global-search-and-notifications.md](global-search-and-notifications.md)).
   - **Launch at OS Login (`tauri-plugin-autostart`):** Configured with `MacosLauncher::LaunchAgent` and `--minimized`, handled in `lib.rs` setup so login launches stay quietly minimized in the system tray.
2. **Shell-Free Local Host & Bounded Router-Side Diagnostics + Logs (`src-tauri/src/diagnostics.rs` & `controls_system.rs`):**
   - **Zero Shell Invocation:** Never invokes `cmd /c` or `sh -c`. Calls OS `ping` / `tracert` (Windows) / `traceroute` (Unix) directly via `tokio::process::Command::new(...)` with fixed argument arrays, and uses `tokio::net::lookup_host` for `DnsLookup`.
   - **Strict Input Sanitization & Bounds:** Allows only valid IPv4/IPv6 addresses or RFC-compliant hostnames (`1..=253` chars, `[a-zA-Z0-9.-]`, rejecting leading `-` flag injection and all shell metacharacters) across both local-host probes and router-side `run_router_diagnostic` (`PingDiagnosis` / `TraceRouteDiagnosis`). `GatewayLatency` enforces `validate_gateway_url` RFC1918 scoping. Enforces ping count `1..=4`, traceroute hops `1..=15`, `kill_on_drop(true)`, `15s` hard timeout (and bounded 1s/15s polling for router probes), `16 KB` output cap, and concurrency/cooldown throttling. `get_router_logs` strips unsafe control characters (preserving `\n`) and bounds syslog payloads to the latest `500` lines / `64 KB`. Non-RFC1918 targets display a UI caution banner noting the probe leaves the LAN on explicit click.
3. **Local-Only Wake-on-LAN (`src-tauri/src/wol.rs`):**
   - Builds a standard 102-byte magic packet (`6x 0xFF + 16x MAC`) after validating the target MAC (`validate_mac_address`, rejecting zero/broadcast MACs) and transmits over local UDP `:9` strictly to `255.255.255.255` or a validated RFC1918 LAN broadcast IPv4 address (plus `127.0.0.1` for local tests)—public IPs and hostnames are rejected.
4. **Zero-Secrets Exports & Local JSON Backup (`src/lib/device-events.ts`):**
   - **Device CSV/JSON Export:** Properly RFC-4180 escaped and neutralizes spreadsheet formula injection (prefixing cells starting with `=`, `+`, `-`, `@`).
   - **Local Backup (`version: 1`):** Exports/imports only non-sensitive nicknames, known MACs, theme, desktop preferences, and optional validated notification & sound preferences (`preferences.notifications`)—strictly capped (`256 KB`, `500` labels, `1000` known MACs), control-character stripped, and explicitly rejecting any payload containing password, token, secret, credential, keychain, or cookie keys.
