# ZEDDECK — ZTE F670L HTTP/XML Protocol Specification

> Verified endpoint map, authentication flow, cryptographic field encoding, and XML/form payload schemas captured from a live **PLDT ZTE F670L** router (`https://192.168.1.1`, ZTE copyright `2008–2023`).

---

## 1. Transport & TLS Characteristics

- **Default Gateway:** `https://192.168.1.1` (port `443`)
- **Certificate:** Self-signed router certificate (triggers browser `Not secure` warning). Rust `reqwest` client accepts this self-signed cert **only** after verifying the target host is a private RFC1918 LAN IP (or loopback for local mock testing).
- **Session Persistence:** Cookie-based (`SID` / session cookie managed automatically by `reqwest::cookie::Jar`) combined with a rotating CSRF/session token (`_sessionTOKEN`) and session temporary token (`_sessionTmpToken`) used for field encryption.
- **Cache-Busting Query Parameter:** Almost all `GET` calls include `&_=<unix_timestamp_ms>`.

---

## 2. Authentication & Session Flow (Verified via Live Router)

### Step 1: Bootstrap Session & `_sessionTOKEN`

- **Request:** `GET https://192.168.1.1/?_type=loginData&_tag=login_entry`
- **Response:** `200 OK`, `Content-Type: application/json; charset=utf-8`
- **Fields:** `sess_token` (used as `_sessionTOKEN`), `loginErrMsg`, `lockingTime`, `promptMsg`. Initializes session cookie.

### Step 2: Request One-Time `login_token`

- **Request:** `GET https://192.168.1.1/?_type=loginData&_tag=login_token&_=<timestamp_ms>`
- **Response:** `200 OK`, `Content-Type: text/xml; charset=utf-8` (~57 bytes)
- **Payload shape:** XML containing a numeric challenge token (e.g. `<ajax_response_xml_root>12345678</ajax_response_xml_root>`).

### Step 3: Compute Password Hash & Submit Login

- **Hash formula:** 64-character lowercase hex **SHA-256** of `password + login_token`:
  ```text
  Password = hex(SHA256(raw_password + login_token))
  ```
- **Request:** `POST https://192.168.1.1/?_type=loginData&_tag=login_entry`
- **Content-Type:** `application/x-www-form-urlencoded`
- **Form Data (verified):**
  | Field           | Example / Value                                                    |
  | :-------------- | :----------------------------------------------------------------- |
  | `action`        | `login`                                                            |
  | `Username`      | `admin` (or user-supplied username)                                |
  | `Password`      | `3f52227a45f696434b32d8a3142324fcedf5e62ef04f9d3e8308b5843d834dba` |
  | `_sessionTOKEN` | `sess_token` from Step 1                                           |
- **Response:** `200 OK`, `Content-Type: application/json; charset=utf-8` containing `sess_token`, `login_need_refresh`, `loginErrMsg`, `lockingTime`, `promptMsg`.

### Step 4: Clean Logout (Verified from Live Router JS)

- **Request:** `POST https://192.168.1.1/?_type=loginData&_tag=logout_entry`
- **Form Data:** `IF_LogOff=1`, `_sessionTOKEN=<current_session_token>`
- **Response:** JSON `{ "need_refresh": true }` (or HTML redirect).

---

## 3. Verified Read & Write Endpoints (Captured from Live F670L)

> **Important ZTE state-machine quirk:** ZTE's Lua web backend requires calling the owning `menuView` endpoint before its `menuData` endpoints return data (otherwise `menuData` returns `<IF_ERRORSTR>SessionTimeout</IF_ERRORSTR>`). Calling `menuView` also refreshes `_sessionTOKEN` for subsequent write `POST`s.

| Purpose                      | Method | Endpoint                                                       | Format | Owning `menuView` |
| :--------------------------- | :----- | :------------------------------------------------------------- | :----- | :---------------- |
| Prime Local Network Status   | `GET`  | `/?_type=menuView&_tag=localNetStatus&_=<ts>`                  | HTML   | —                 |
| Wired LAN Connected Clients  | `GET`  | `/?_type=menuData&_tag=accessdev_landevs_lua.lua&_=<ts>`       | XML    | `localNetStatus`  |
| Connected Wi-Fi Clients      | `GET`  | `/?_type=menuData&_tag=wlan_client_stat_lua.lua&_=<ts>`        | XML    | `localNetStatus`  |
| Ethernet Port Link & Stats   | `GET`  | `/?_type=menuData&_tag=status_lan_info_lua.lua&_=<ts>`         | XML    | `localNetStatus`  |
| WLAN Status Overview         | `GET`  | `/?_type=menuData&_tag=wlan_wlanstatus_lua.lua&_=<ts>`         | XML    | `localNetStatus`  |
| Prime WLAN Basic / SSIDs     | `GET`  | `/?_type=menuView&_tag=wlanBasic&_=<ts>`                       | HTML   | —                 |
| WLAN SSID & Password Config  | `GET`  | `/?_type=menuData&_tag=wlan_wlansssidconf_lua.lua&_=<ts>`      | XML    | `wlanBasic`       |
| Update WLAN SSID / Password  | `POST` | `/?_type=menuData&_tag=wlan_wlansssidconf_lua.lua`             | XML    | `wlanBasic`       |
| Prime Parental Controls      | `GET`  | `/?_type=menuView&_tag=parentCtrl&_=<ts>`                      | HTML   | —                 |
| Read Parental Control Rules  | `GET`  | `/?_type=menuData&_tag=firewall_parentctrl_lua.lua&_=<ts>`     | XML    | `parentCtrl`      |
| Save / Delete Parental Rule  | `POST` | `/?_type=menuData&_tag=firewall_parentctrl_lua.lua`            | XML    | `parentCtrl`      |
| Prime Router Status / Info   | `GET`  | `/?_type=menuView&_tag=statusMgr&_=<ts>`                       | HTML   | —                 |
| Router Metadata & Uptime     | `GET`  | `/?_type=menuData&_tag=devmgr_statusmgr_lua.lua&_=<ts>`        | XML    | `statusMgr`       |
| Prime Home Overview          | `GET`  | `/?_type=menuView&_tag=homePage&_=<ts>`                        | HTML   | —                 |
| Wi-Fi Homepage Summary       | `GET`  | `/?_type=menuData&_tag=wlan_homepage_lua.lua&InstNum=5&_=<ts>` | XML    | `homePage`        |
| Router Time / SNTP Heartbeat | `GET`  | `/?_type=hiddenData&_tag=sntp_data&_=<ts>`                     | XML    | any               |

> **Note the spelling:** `wlan_wlansssidconf_lua.lua` intentionally has **three `s`s** in `wlansssidconf` on ZTE F670L firmware.

---

## 4. Verified Field Encryption & Integrity (`getEncode` / `setEncode` / `IntegCheck`)

Live PLDT ZTE F670L firmware (`commConf`: `getEncode: true`, `setEncode: true`, `IntegCheck: true`) protects sensitive XML fields such as `KeyPassphrase` and signs `menuData` write bodies (`src-tauri/src/adapters/zte_f670l/crypto.rs`):

1. **GET Field Decryption (`getEncode` / `decodeParaValue`):**
   - XML responses list encrypted field names in `<encode>...</encode>` (comma-separated, e.g. `<encode>KeyPassphrase</encode>`).
   - Cipher: **AES-256-CBC** with `ZeroPadding`, Base64-encoded:
     - `key = SHA256(_sessionTmpToken)` (32 bytes)
     - `iv = SHA256(reverse(_sessionTmpToken))[0..16]` (16 bytes)
   - `xml::parse_wifi_networks_with_token` decrypts using the active `_sessionTmpToken`, falling back gracefully to plain Base64 ASCII (older firmware) or raw plaintext.
2. **POST Field Encryption (`setEncode` / `encodeParaValue` + `encodeKey`):**
   - Generate random 16-digit decimal strings `cryptoKey` and `cryptoIv`.
   - Encrypt `KeyPassphrase` using **AES-256-CBC** with `ZeroPadding` (`key = SHA256(cryptoKey)`, `iv = SHA256(cryptoIv)[0..16]`) -> Base64.
   - Append form field `encode = asyEncode("{cryptoKey}+{cryptoIv}")`, where `asyEncode` encrypts with **RSA-2048 PKCS#1 v1.5** -> Base64 using the router's SPKI public key (dynamically extracted from `/` when available, with a verified F670L fallback).
3. **POST Integrity Header (`commConf.IntegCheck`):**
   - Every `menuData` `POST` serializes form fields with JS-matching `encodeURIComponent` (`encode_zte_form_body`, including `&_sessionTOKEN=...`) and sends HTTP header:
     ```text
     Check: asyEncode(hex(SHA256(post_body)))
     ```

---

## 5. Verified XML Object Schemas & Write Payloads

1. **Wired LAN Clients (`accessdev_landevs_lua.lua`):**
   - `<OBJ_ACCESSDEV_ID><Instance>` -> `HostName`, `IPAddress`, `IPV6Address`, `MACAddress`, `AliasName` (e.g. `LAN2`).
2. **Wi-Fi Clients (`wlan_client_stat_lua.lua`):**
   - `<OBJ_WLAN_AD_ID><Instance>` -> `_InstID` (e.g. `DEV.WIFI.AP5.AD25`), `AliasName` (`DEV.WIFI.AP1..AP4` = 2.4 GHz, `DEV.WIFI.AP5..AP8` = 5 GHz), `HostName`, `IPAddress`, `IPV6Address`, `MACAddress`, `RSSI`, `SNR`, `CurrentMode`, `BAND`, `ConnectTime`, `LinkTime`, `TxRate`, `RxRate`.
   - `<OBJ_WLANAP_ID><Instance>` -> `_InstID` (`DEV.WIFI.AP1..AP8`), `Alias` (`SSID1..SSID8`), `ESSID`.
3. **WLAN SSID & Security Config (`wlan_wlansssidconf_lua.lua`):**
   - `<OBJ_WLANAP_ID><Instance>` -> `_InstID`, `WLANViewName` (`DEV.WIFI.RD1` = 2.4 GHz, `DEV.WIFI.RD2` = 5 GHz), `Alias`, `Enable` (`1`/`0`), `ESSID`, `ESSIDHideEnable` (`1`/`0`), `BeaconType`, `WPAAuthMode`, `11iAuthMode`, `WPAEncryptType`, `11iEncryptType`, `WEPAuthMode`, `WEPKeyIndex`.
   - `<OBJ_WLANSETTING_ID><Instance>` -> `_InstID` (`DEV.WIFI.RD1`/`RD2`), `Band` (`2.4GHz`/`5GHz`), `RadioStatus`.
   - `<OBJ_WLANPSK_ID><Instance>` -> `_InstID` (`DEV.WIFI.AP1.PSK1`..`AP8.PSK1`), `KeyPassphrase` (decrypted per Section 4 when `<encode>KeyPassphrase</encode>` is present).
   - `<OBJ_MAP_MASTER_ID>` (`EnBandSteer`) and `<OBJ_SPLIT_BANDSTEERING_ID>` (`SSIDSync`).
   - **Write `POST` fields (`IF_ACTION=Apply`):** `_InstID`, `_InstID_PSK`, `_PSKCONIG=Y`, `_WEPCONIG=N`, `Enable`, `ESSID`, `ESSIDHideEnable`, `BeaconType`, `WPAAuthMode=PSKAuthentication`, `11iAuthMode=PSKAuthentication`, `WPAEncryptType`, `11iEncryptType`, `KeyPassphrase`, `encode` (when `setEncode` applies), `_sessionTOKEN` + `Check` header.
4. **Parental Controls / MAC Blocking (`firewall_parentctrl_lua.lua`):**
   - **Read (`<OBJ_PARENT_CONTROL_ID><Instance>`):**
     - `_InstID` (e.g. `IGD.PCTRL1`), `Enable` (`1`/`0`), `Name` (`1..32` UTF-8 bytes), `ChildId` (MAC `AA:BB:CC:DD:EE:FF`)
     - `Week` (decimal 7-bit bitmask: `Sun=64`, `Mon=32`, `Tue=16`, `Wed=8`, `Thu=4`, `Fri=2`, `Sat=1`; `127` = Everyday)
     - `StartHour` (`0..23`), `StartMin` (`0..59`), `EndHour` (`0..23`), `EndMin` (`0..59`)
     - `FilterMode` (`NotAllowed` | `BlackList` | `WhiteList`)
   - **Save `POST` (`IF_ACTION=Apply`):** `_InstID` (`-1` for new rule, or existing `_InstID`), `Enable`, `Name`, `ChildId`, `Week`, `StartHour`, `StartMin`, `EndHour`, `EndMin`, `FilterMode=NotAllowed`, `_sessionTOKEN` + `Check` header.
   - **Delete `POST` (`IF_ACTION=Delete`):** `_InstID=<id>`, `_sessionTOKEN` + `Check` header.
5. **Router Status (`devmgr_statusmgr_lua.lua`):**
   - Exposes `ModelName`, `HardwareVer`, `SoftwareVer`, `SoftwareVerExtent`, `BootVer`, `VerDate`, `CpuUsage`, `MemUsage`, `PoweronTime`.
6. **Router Reboot Privilege Note:**
   - Standard PLDT `admin` accounts (`curRight = "4"`) only expose `statusMgr` and `accountMgr` under _Management & Diagnosis_—PLDT hides the Device Reboot view on standard `admin` accounts (available on superadmin `adminpldt`). ZedDeck keeps `reboot()` in `RouterAdapter` and surfaces a clear privilege error if the router rejects reboot on a standard account.

---

## 6. Known ZTE F670L Firmware Quirks to Handle

- **Single Concurrent Admin Session:** If the user is already logged in on a browser tab, ZTE F670L may reject a second login with a `loginErrMsg` / `lockingTime` / `promptMsg` JSON response. ZedDeck detects this and shows a clear, actionable message.
- **Short Idle Timeout:** Sessions expire quickly (~5 min) and return `<IF_ERRORSTR>SessionTimeout</IF_ERRORSTR>`. ZedDeck transparently re-authenticates once and retries.
- **Fresh `_sessionTOKEN` & `Check` Header per Write:** ZTE rotates `_sessionTOKEN` after POSTs or view transitions—always extract the latest `_sessionTOKEN` from the most recent `menuView` / XML response and compute the `Check` integrity header before issuing a write `POST`.
- **Fixture-Driven Unit Tests:** Anonymized sample XML responses (including `parent_control.xml` and `wlan_ssid_conf.xml`) live under `src-tauri/src/adapters/zte_f670l/fixtures/` and are unit-tested via `cargo test`.
