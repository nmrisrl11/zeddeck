# ZEDDECK — ZTE F670L HTTP/XML Protocol Specification

> Verified endpoint map, authentication flow, cryptographic field encoding, and XML/form payload schemas captured from a live **PLDT ZTE F670L** router (`https://192.168.1.1`, ZTE copyright `2008–2023`).

---

## 1. Transport & TLS Characteristics

- **Default Gateway:** `https://192.168.1.1` (port `443`; configurable to any RFC1918 private subnet such as `192.168.100.1`, `192.168.0.1`, or `10.0.0.1` behind mesh or cascaded routers)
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

### Step 4: Superadmin `adminpldt` Login Portal (`/PLDTadminLogin`)

On PLDT ZTE F670L firmware, the superadmin account (`adminpldt`) authenticates via the `/PLDTadminLogin` portal rather than `/`:

- **Automatic detection:** Users still enter the standard RFC1918 root gateway URL (`https://192.168.1.1`) and username `adminpldt` (matched case-insensitively).
- **Portal priming & `Referer` header:** Before Step 1, `ZteF670lAdapter` primes `GET <gateway>/PLDTadminLogin` and attaches `Referer: <gateway>/PLDTadminLogin` on `GET login_entry`, `GET login_token`, `POST login_entry`, and the post-login shell fetch (`GET <gateway>/PLDTadminLogin`) used to extract `_sessionTOKEN` and `_sessionTmpToken`. Standard `admin` sessions keep the existing `/` path untouched.
- **Unlocked superadmin views:** Authenticating as `adminpldt` grants access to superadmin-gated `menuView` tags such as `ponopticalinfo`, `lanMgrIpv4`, `portForwarding`, `firewall`, `dmz`, `upnp`, `filterCriteria`, `ddns`, `networkDiag`, `logMgr`, and Device Reboot (which return privilege denials on standard `admin` accounts).

### Step 5: Clean Logout (Verified from Live Router JS)

- **Request:** `POST https://192.168.1.1/?_type=loginData&_tag=logout_entry`
- **Form Data:** `IF_LogOff=1`, `_sessionTOKEN=<current_session_token>`
- **Response:** JSON `{ "need_refresh": true }` (or HTML redirect).

---

## 3. Verified Read & Write Endpoints (Captured from Live F670L)

> **Important ZTE state-machine quirk:** ZTE's Lua web backend requires calling the owning `menuView` endpoint before its `menuData` endpoints return data (otherwise `menuData` returns `<IF_ERRORSTR>SessionTimeout</IF_ERRORSTR>`). Calling `menuView` also refreshes `_sessionTOKEN` for subsequent write `POST`s.

| Purpose                                | Method       | Endpoint                                                                                             | Format | Owning `menuView` |
| :------------------------------------- | :----------- | :--------------------------------------------------------------------------------------------------- | :----- | :---------------- |
| Prime Local Network Status             | `GET`        | `/?_type=menuView&_tag=localNetStatus&_=<ts>`                                                        | HTML   | —                 |
| Wired LAN Connected Clients            | `GET`        | `/?_type=menuData&_tag=accessdev_landevs_lua.lua&_=<ts>`                                             | XML    | `localNetStatus`  |
| Connected Wi-Fi Clients                | `GET`        | `/?_type=menuData&_tag=wlan_client_stat_lua.lua&_=<ts>`                                              | XML    | `localNetStatus`  |
| Ethernet Port Link & Stats             | `GET`        | `/?_type=menuData&_tag=status_lan_info_lua.lua&_=<ts>`                                               | XML    | `localNetStatus`  |
| WLAN Status Overview                   | `GET`        | `/?_type=menuData&_tag=wlan_wlanstatus_lua.lua&_=<ts>`                                               | XML    | `localNetStatus`  |
| Prime WAN / Internet Status            | `GET`        | `/?_type=menuView&_tag=ethWanStatus&_=<ts>`                                                          | HTML   | —                 |
| WAN Uplink IP / DNS / Uptime           | `GET`        | `/?_type=menuData&_tag=wan_internetstatus_lua.lua&TypeUplink=2&pageType=1&_=<ts>`                    | XML    | `ethWanStatus`    |
| Prime PON Optical Info (`adminpldt`)   | `GET`        | `/?_type=menuView&_tag=ponopticalinfo&Menu3Location=0&_=<ts>`                                        | HTML   | —                 |
| Read PON Optical Telemetry             | `GET`        | `/?_type=menuData&_tag=optical_info_lua.lua&_=<ts>`                                                  | XML    | `ponopticalinfo`  |
| Prime WLAN Basic / SSIDs               | `GET`        | `/?_type=menuView&_tag=wlanBasic&_=<ts>`                                                             | HTML   | —                 |
| WLAN SSID & Password Config            | `GET`        | `/?_type=menuData&_tag=wlan_wlansssidconf_lua.lua&_=<ts>`                                            | XML    | `wlanBasic`       |
| Update WLAN SSID / Password            | `POST`       | `/?_type=menuData&_tag=wlan_wlansssidconf_lua.lua`                                                   | XML    | `wlanBasic`       |
| WLAN 2.4G / 5G Radio Power             | `GET`        | `/?_type=menuData&_tag=wlan_wlanbasiconoff_lua.lua&_=<ts>`                                           | XML    | `wlanBasic`       |
| Toggle WLAN 2.4G / 5G Radio            | `POST`       | `/?_type=menuData&_tag=wlan_wlanbasiconoff_lua.lua`                                                  | XML    | `wlanBasic`       |
| WLAN RF Channel, Width & TX Power      | `GET`/`POST` | `/?_type=menuData&_tag=wlan_wlanbasicadconf_lua.lua`                                                 | XML    | `wlanBasic`       |
| Prime LAN IPv4 / DHCP (`adminpldt`)    | `GET`        | `/?_type=menuView&_tag=lanMgrIpv4&Menu3Location=0&_=<ts>`                                            | HTML   | —                 |
| Read DHCP Pool & LAN DNS               | `GET`        | `/?_type=menuData&_tag=Localnet_LanMgrIpv4_DHCPBasicCfg_lua.lua&_=<ts>`                              | XML    | `lanMgrIpv4`      |
| Read / Save / Delete Static Leases     | `GET`/`POST` | `/?_type=menuData&_tag=Localnet_LanMgrIpv4_DHCPStaticRule_lua.lua`                                   | XML    | `lanMgrIpv4`      |
| Prime WLAN MAC Filtering               | `GET`        | `/?_type=menuView&_tag=wlanAdvanced&_=<ts>`                                                          | HTML   | —                 |
| Per-SSID MAC Filter Policies           | `GET`        | `/?_type=menuData&_tag=wlan_macfilteraclpolicy_lua.lua&_=<ts>`                                       | XML    | `wlanAdvanced`    |
| Update Per-SSID MAC Policy             | `POST`       | `/?_type=menuData&_tag=wlan_macfilteraclpolicy_lua.lua`                                              | XML    | `wlanAdvanced`    |
| Read WLAN MAC Filter Rules             | `GET`        | `/?_type=menuData&_tag=wlan_macfilterrule_lua.lua&_=<ts>`                                            | XML    | `wlanAdvanced`    |
| Save / Delete WLAN MAC Rule            | `POST`       | `/?_type=menuData&_tag=wlan_macfilterrule_lua.lua`                                                   | XML    | `wlanAdvanced`    |
| Prime Band Steering                    | `GET`        | `/?_type=menuView&_tag=wifibandsteer&_=<ts>`                                                         | HTML   | —                 |
| Read / Update Band Steering            | `GET`/`POST` | `/?_type=menuData&_tag=wlan_BandSteering_lua.lua`                                                    | XML    | `wifibandsteer`   |
| Prime AP Isolation                     | `GET`        | `/?_type=menuView&_tag=isolate&_=<ts>`                                                               | HTML   | —                 |
| Read / Update Isolate All SSID         | `GET`/`POST` | `/?_type=menuData&_tag=isolation_model.lua`                                                          | XML    | `isolate`         |
| Prime WPS Settings                     | `GET`        | `/?_type=menuView&_tag=wps&_=<ts>`                                                                   | HTML   | —                 |
| Read / Update WPS Toggle               | `GET`/`POST` | `/?_type=menuData&_tag=wlan_wps_lua.lua`                                                             | XML    | `wps`             |
| Prime Auto Channel Scan                | `GET`        | `/?_type=menuView&_tag=ChanelRefresh&_=<ts>`                                                         | HTML   | —                 |
| Trigger Auto Channel Refresh           | `POST`       | `/?_type=menuData&_tag=wlan_chanel_refresh_lua.lua`                                                  | XML    | `ChanelRefresh`   |
| Prime Surrounding Wi-Fi Scan           | `GET`        | `/?_type=menuView&_tag=wlanStaScanAP&_=<ts>`                                                         | HTML   | —                 |
| Scan Nearby 2.4G / 5G Networks         | `GET`        | `/?_type=menuData&_tag=wlan_sta_wlan_profile_lua.lua&APGetFrom=ScanAP\|ScanAP5g&_sessionTOKEN=<tok>` | XML    | `wlanStaScanAP`   |
| Prime Parental Controls                | `GET`        | `/?_type=menuView&_tag=parentCtrl&_=<ts>`                                                            | HTML   | —                 |
| Read Parental Control Rules            | `GET`        | `/?_type=menuData&_tag=firewall_parentctrl_lua.lua&_=<ts>`                                           | XML    | `parentCtrl`      |
| Save / Delete Parental Rule            | `POST`       | `/?_type=menuData&_tag=firewall_parentctrl_lua.lua`                                                  | XML    | `parentCtrl`      |
| Prime Port Forwarding (`adminpldt`)    | `GET`        | `/?_type=menuView&_tag=portForwarding&Menu3Location=0&_=<ts>`                                        | HTML   | —                 |
| Read Port Forwarding Rules             | `GET`        | `/?_type=menuData&_tag=firewall_portforwarding_lua.lua&_=<ts>`                                       | XML    | `portForwarding`  |
| Save / Delete Port Forwarding          | `POST`       | `/?_type=menuData&_tag=firewall_portforwarding_lua.lua`                                              | XML    | `portForwarding`  |
| Prime Firewall & DoS (`adminpldt`)     | `GET`        | `/?_type=menuView&_tag=firewall&Menu3Location=0&_=<ts>`                                              | HTML   | —                 |
| Read / Update Firewall Level           | `GET`/`POST` | `/?_type=menuData&_tag=firewall_config_lua.lua`                                                      | XML    | `firewall`        |
| Read / Update Anti-DoS Config          | `GET`/`POST` | `/?_type=menuData&_tag=firewall_dos_lua.lua`                                                         | XML    | `firewall`        |
| Prime DMZ Host (`adminpldt`)           | `GET`        | `/?_type=menuView&_tag=dmz&Menu3Location=0&_=<ts>`                                                   | HTML   | —                 |
| Read / Update DMZ Host                 | `GET`/`POST` | `/?_type=menuData&_tag=firewall_dmz_lua.lua`                                                         | XML    | `dmz`             |
| Prime UPnP IGD (`adminpldt`)           | `GET`        | `/?_type=menuView&_tag=upnp&Menu3Location=0&_=<ts>`                                                  | HTML   | —                 |
| Read / Update UPnP IGD Config          | `GET`/`POST` | `/?_type=menuData&_tag=upnp_upnp_lua.lua`                                                            | XML    | `upnp`            |
| Prime URL Filter (`adminpldt`)         | `GET`        | `/?_type=menuView&_tag=filterCriteria&Menu3Location=0&_=<ts>`                                        | HTML   | —                 |
| Read / Update Filter Policy            | `GET`/`POST` | `/?_type=menuData&_tag=firewall_filterglobal_lua.lua`                                                | XML    | `filterCriteria`  |
| Read / Save / Delete URL Rules         | `GET`/`POST` | `/?_type=menuData&_tag=firewall_urlfilter_m.lua`                                                     | XML    | `filterCriteria`  |
| Prime Dynamic DNS (`adminpldt`)        | `GET`        | `/?_type=menuView&_tag=ddns&Menu3Location=0&_=<ts>`                                                  | HTML   | —                 |
| Read / Update DDNS Config              | `GET`/`POST` | `/?_type=menuData&_tag=ddns_lua.lua`                                                                 | XML    | `ddns`            |
| Prime Router Diagnostics (`adminpldt`) | `GET`        | `/?_type=menuView&_tag=networkDiag&Menu3Location=0&_=<ts>`                                           | HTML   | —                 |
| Run / Poll Router Ping                 | `POST`/`GET` | `/?_type=menuData&_tag=networkdiag_ping_lua.lua`                                                     | XML    | `networkDiag`     |
| Run / Poll Router Traceroute           | `POST`/`GET` | `/?_type=menuData&_tag=networkdiag_traceroute_lua.lua`                                               | XML    | `networkDiag`     |
| Prime Router Syslog (`adminpldt`)      | `GET`        | `/?_type=menuView&_tag=logMgr&Menu3Location=0&_=<ts>`                                                | HTML   | —                 |
| Read Router System Logs                | `GET`        | `/?_type=menuData&_tag=log_syslogmgr_lua.lua&_=<ts>`                                                 | XML    | `logMgr`          |
| Prime Admin Account Manager            | `GET`        | `/?_type=menuView&_tag=accountMgr&_=<ts>`                                                            | HTML   | —                 |
| Read / Change Admin Password           | `GET`/`POST` | `/?_type=menuData&_tag=devauth_accountmgr_lua.lua`                                                   | XML    | `accountMgr`      |
| Prime Router Status / Info             | `GET`        | `/?_type=menuView&_tag=statusMgr&_=<ts>`                                                             | HTML   | —                 |
| Router Metadata & Uptime               | `GET`        | `/?_type=menuData&_tag=devmgr_statusmgr_lua.lua&_=<ts>`                                              | XML    | `statusMgr`       |
| Prime Home Overview                    | `GET`        | `/?_type=menuView&_tag=homePage&_=<ts>`                                                              | HTML   | —                 |
| Wi-Fi Homepage Summary                 | `GET`        | `/?_type=menuData&_tag=wlan_homepage_lua.lua&InstNum=5&_=<ts>`                                       | XML    | `homePage`        |
| Router Time / SNTP Heartbeat           | `GET`        | `/?_type=hiddenData&_tag=sntp_data&_=<ts>`                                                           | XML    | any               |

> **Note the firmware spellings:** `wlan_wlansssidconf_lua.lua` intentionally has **three `s`s** in `wlansssidconf`, and `ChanelRefresh` / `wlan_chanel_refresh_lua.lua` intentionally uses a **single `n`** on ZTE F670L firmware.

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
   - `<OBJ_WLAN_AD_ID><Instance>` -> `_InstID` (e.g. `DEV.WIFI.AP5.AD25`), `AliasName` (`DEV.WIFI.AP1..AP4` = 2.4 GHz, `DEV.WIFI.AP5..AP8` = 5 GHz), `HostName`, `IPAddress`, `IPV6Address`, `MACAddress`, `RSSI`, `SNR`, `Noise`, `CurrentMode`, `BAND` (channel width, e.g. `40MHz`/`80MHz`), `MCS`, `ConnectTime`, `LinkTime`, `TxRate`, `RxRate`, `RXBytes`, `TXBytes`, `RXPackets`, `TXPackets`.
   - `<OBJ_WLANAP_ID><Instance>` -> `_InstID` (`DEV.WIFI.AP1..AP8`), `Alias` (`SSID1..SSID8`), `ESSID`.
3. **WLAN SSID & Security Config (`wlan_wlansssidconf_lua.lua`):**
   - `<OBJ_WLANAP_ID><Instance>` -> `_InstID`, `WLANViewName` (`DEV.WIFI.RD1` = 2.4 GHz, `DEV.WIFI.RD2` = 5 GHz), `Alias`, `Enable` (`1`/`0`), `ESSID`, `ESSIDHideEnable` (`1`/`0`), `VapIsolationEnable` (`1`/`0`), `MaxUserNum` (`1..=64`), `BeaconType`, `WPAAuthMode`, `11iAuthMode`, `WPAEncryptType`, `11iEncryptType`, `WEPAuthMode`, `WEPKeyIndex`.
   - `<OBJ_WLANSETTING_ID><Instance>` -> `_InstID` (`DEV.WIFI.RD1`/`RD2`), `Band` (`2.4GHz`/`5GHz`), `RadioStatus`.
   - `<OBJ_WLANPSK_ID><Instance>` -> `_InstID` (`DEV.WIFI.AP1.PSK1`..`AP8.PSK1`), `KeyPassphrase` (decrypted per Section 4 when `<encode>KeyPassphrase</encode>` is present).
   - `<OBJ_MAP_MASTER_ID>` (`EnBandSteer`) and `<OBJ_SPLIT_BANDSTEERING_ID>` (`SSIDSync`).
   - **Write `POST` fields (`IF_ACTION=Apply`):** `_InstID`, `_InstID_PSK`, `_PSKCONIG=Y`, `_WEPCONIG=N`, `Enable`, `ESSID`, `ESSIDHideEnable`, `VapIsolationEnable` (when present, preserved if omitted), `MaxUserNum` (`1..=64`, preserved if omitted), `BeaconType`, `WPAAuthMode=PSKAuthentication`, `11iAuthMode=PSKAuthentication`, `WPAEncryptType`, `11iEncryptType`, `KeyPassphrase`, `encode` (when `setEncode` applies), `_sessionTOKEN` + `Check` header.
4. **WLAN MAC Filtering (`wlanAdvanced` -> `wlan_macfilteraclpolicy_lua.lua` & `wlan_macfilterrule_lua.lua`):**
   - **Policies (`wlan_macfilteraclpolicy_lua.lua`):** Reads `<OBJ_WLANSETTING_ID>` + `<OBJ_WLANAP_ID>` (`_InstID`, `Alias`, `ACLPolicy`: `Disabled` | `Ban` | `Allow`). Write `POST` (`IF_ACTION=Apply`) sends `_InstNum` plus `_InstID_{i}` and `ACLPolicy_{i}` for every SSID to preserve untouched SSID policies.
   - **Rules (`wlan_macfilterrule_lua.lua`):** Reads `<OBJ_ACLCFG_ID><Instance>` (`_InstID`, `Name`, `Interface`, `MACAddress`). Save `POST` (`IF_ACTION=Apply`) sends `_InstID` (`-1` for new or existing ID), `MACAddress`, `Name`, `Interface`. Delete `POST` (`IF_ACTION=Delete`) sends `_InstID`.
5. **Wi-Fi Radio, Sleep Schedule & Advanced Controls:**
   - **Radio Power & Sleep Schedule (`wlanBasic` -> `wlan_wlanbasiconoff_lua.lua`):** Reads `<OBJ_WLANSETTING_ID>` (`_InstID`, `Band`, `RadioStatus`), `<OBJ_WLANTIMECFG_ID>` (`TimerEnable`), and `<OBJ_WLANTIME_ID>` (`TimeStartHour`, `TimeStartMin`, `TimeEndHour`, `TimeEndMin`). Both `set_wifi_radio_enabled` and `set_wifi_radio_schedule` write `POST` (`IF_ACTION=Apply`) with `RadioStatus=`, `TimerEnable` (`1`/`0`), `_InstID_{i}`, `Band_{i}`, `RadioStatus_{i}`, `TimeStartHour`, `TimeStartMin`, `TimeEndHour`, `TimeEndMin`, preserving radio states when updating schedule and preserving schedule fields when toggling radios.
   - **Manual Wi-Fi RF Channel, Width & TX Power (`wlanBasic` -> `wlan_wlanbasicadconf_lua.lua`):** Reads `<OBJ_WLANSETTING_ID>` (`_InstID`, `Band`, `AutoChannelEnabled`, `AutoChannelSkipDFS`, `Channel`, `BandWidth`, `TxPower`, `Standard`, plus untouched radio tuning fields preserved on write: `BasicDataRates`, `OpDataRates`, `11nMode`, `GreenField`, `SideBand`, `MUMIMOEnable`, `CountryCode`, `SGIEnabled`, `BeaconInterval`, `PreambleType`) and `<OBJ_CHANNEL_ID>` (`ChannelList` comma-separated valid channels per band). Write `POST` (`IF_ACTION=Apply`) sends `_InstID`, `AutoChannelEnabled` (`1`/`0`), `AutoChannelSkipDFS` (`1`/`0`), `Channel` (`NULL` when `AutoChannelEnabled=1`, numeric channel when manual), `BandWidth` (e.g. `Auto`, `20MHz`, `40MHz`, `80MHz`), `TxPower` (`1..=100%`), and preserved untouched `OBJ_WLANSETTING_ID` fields + `_sessionTOKEN` and `Check` header.
   - **Band Steering & Tuning (`wifibandsteer` -> `wlan_BandSteering_lua.lua`):** Reads `<OBJ_SPLIT_BANDSTEERING_ID>` (`SSIDSync` 4-bit mask), `<OBJ_MULTIAP_BANDSTEER_ID>` (`BsLoadEnable`, `BsRssiLmt24G`, `BsRssiLmt5G`), and `<OBJ_SPLIT_BSWLANCONF_ID>` (with `<encode>SyncKeyPassphrase</encode>`). `set_band_steering_enabled` toggles bit 0 (`SSIDSync` / `BsSSIDEnable15`), and `update_band_steering_config` updates `SSIDSync` bit 0, `BsLoadEnable`, `BsRssiLmt24G`, and `BsRssiLmt5G` (`-95..=-30` dBm) while preserving paired slot fields.
   - **Isolate All SSID (`isolate` -> `isolation_model.lua`):** Reads `<OBJ_ISOLATIONALL_ID>` (`IsolationEnable` `1`/`0`, gracefully degraded to `None` if firmware returns `FAIL` on GET); write `POST` (`IF_ACTION=Apply`) sends `_InstID` and `IsolationEnable`.
   - **WPS (`wps` -> `wlan_wps_lua.lua`):** Reads multi-block `<OBJ_WPS_ID>`; write `POST` (`IF_ACTION=Apply`) sends `_InstID` (radio ID), `SSID_InstID` (WPS instance ID), `Enable` (`1`/`0`), `WPSMode`, `WpsPINShow=`, `WPSChoose` (`PBC` | `Disabled`).
   - **Auto Channel Refresh (`ChanelRefresh` -> `wlan_chanel_refresh_lua.lua`):** Write `POST` sends `IF_ACTION=W2BTN&WLANID=0` (2.4 GHz) and `IF_ACTION=W5BTN&WLANID=1` (5 GHz).
6. **Surrounding Wi-Fi Scanner (`wlanStaScanAP` -> `wlan_sta_wlan_profile_lua.lua`):**
   - On-demand `GET` with `&APGetFrom=ScanAP` (2.4 GHz) or `&APGetFrom=ScanAP5g` (5 GHz) and `&_sessionTOKEN=<tok>` (30s timeout). Parses `<OBJ_WLANGETNEBAP_ID><Instance>` (`Essid`, `MacAddr`, `Channel`, `Signal`, `AuthMode`), sorted by RSSI descending.
7. **WAN Uplink & Ethernet Port Telemetry:**
   - **WAN Uplink (`ethWanStatus` -> `wan_internetstatus_lua.lua&TypeUplink=2&pageType=1`):** Parses `<ID_WAN_COMFIG>` (`WANCName`, `ConnStatus`/`ConnStatus6`, `IPAddress`, `Gua1`, `GateWay`, `DNS1..3`/`Dns1v6..3v6`, `UpTime`, `mode`/`linkMode`/`Addressingtype`/`IpMode`). Live captures confirm PLDT ZTE F670L firmware does **not** expose WAN interface RX/TX byte counters in `ID_WAN_COMFIG`.
   - **LAN Ports (`localNetStatus` -> `status_lan_info_lua.lua`):** Parses `<OBJ_PON_PORT_BASIC_STATUS_ID>` where `Status=0` is Linked (`1` = NoLink), `Speed` `1..6` maps to `10` / `100` / `1000` / `2500` / `5000` / `10000` Mbps, `Duplex` `0`/`1`/`2` maps to `Auto`/`Half`/`Full`, plus RX/TX byte & packet counters.
   - **PON Optical Signal Telemetry (`ponopticalinfo` -> `optical_info_lua.lua`, read-only, `adminpldt` superadmin only):** Priming `/?_type=menuView&_tag=ponopticalinfo&Menu3Location=0` succeeds on superadmin `adminpldt` sessions and is denied cleanly on standard `admin` accounts (`RouterError::UnsupportedPrivilege`). Parses read-only XML objects:
     - `<OBJ_PON_OPTICALPARA_ID>`: `RxPower` (dBm, e.g. `-21.42`), `TxPower` (dBm, e.g. `2.31`), `Temp` (°C), `Volt` (mV), `Current` (mA)
     - `<OBJ_LOS_INFO_ID>`: `LosInfo` (`0` = normal, `1` = Loss of Signal active)
     - `<OBJ_PONONUID_ID>`: `OnuId`
     - `<OBJ_GPONREGSTATUS_ID>`: `RegStatus` (`1` O1 Initial .. `5` O5 Operation .. `7` O7 Emergency Stop)
     - `<OBJ_PON_POWERONTIME_ID>`: `PONOnTime` (seconds)
8. **Parental Controls / Scheduled Blocking (`parentCtrl` -> `firewall_parentctrl_lua.lua`):**
   - **Read (`<OBJ_PARENT_CONTROL_ID><Instance>`):**
     - `_InstID` (e.g. `IGD.PCTRL1`), `Enable` (`1`/`0`), `Name` (`1..32` UTF-8 bytes), `ChildId` (MAC `AA:BB:CC:DD:EE:FF`)
     - `Week` (decimal 7-bit bitmask: `Sun=64`, `Mon=32`, `Tue=16`, `Wed=8`, `Thu=4`, `Fri=2`, `Sat=1`; `127` = Everyday)
     - `StartHour` (`0..23`), `StartMin` (`0..59`), `EndHour` (`0..23`), `EndMin` (`0..59`)
     - `FilterMode` (`NotAllowed` | `BlackList` | `WhiteList`)
   - **Save `POST` (`IF_ACTION=Apply`):** `_InstID` (`-1` for new rule, or existing `_InstID`), `Enable`, `Name`, `ChildId`, `Week`, `StartHour`, `StartMin`, `EndHour`, `EndMin`, `FilterMode=NotAllowed`, `_sessionTOKEN` + `Check` header.
   - **Delete `POST` (`IF_ACTION=Delete`):** `_InstID=<id>`, `_sessionTOKEN` + `Check` header.
9. **Port Forwarding (`portForwarding` -> `firewall_portforwarding_lua.lua`, `adminpldt` superadmin only):**
   - **Account Visibility:** Priming `/?_type=menuView&_tag=portForwarding&Menu3Location=0` succeeds on superadmin `adminpldt` sessions (`Referer: <gateway>/PLDTadminLogin`) and is denied on standard PLDT `admin` accounts (mapped cleanly to `RouterError::UnsupportedPrivilege`).
   - **Read (`<OBJ_FWPM_ID><Instance>`):**
     - `_InstID` (e.g. `IGD.FWPM1`), `Alias` (rule name, `1..64` UTF-8 bytes), `Description` (fallback name if `Alias` is blank), `Enable` (`1`/`0`), `Protocol` (`TCP` | `UDP` | `BOTH`)
     - `InternalClient` (RFC1918 LAN IPv4, e.g. `192.168.1.50`)
     - `ExternalPort`, `ExternalPortEndRange`, `InternalPort`, `InternalPortEndRange` (`1..65535`, `start <= end`)
     - `RemoteHost`, `RemoteHostEndRange` (optional remote IPv4 bounds, default `0.0.0.0`)
     - `AllInterface` (`1`/`0`) and `Interface` (WAN interface ID when `AllInterface=0`, preserved on edit/delete)
     - Empty rule table returns `<OBJ_FWPM_ID></OBJ_FWPM_ID>` cleanly.
   - **Save `POST` (`IF_ACTION=Apply`):** Sends exact firmware field order (`IF_ACTION`, `Enable`, `_InstID` (`-1` for new or existing ID), `RemoteHost`, `RemoteHostEndRange`, `AllInterface`, optional `Interface`, `Alias`, `Description`, `Protocol`, `InternalClient`, `ExternalPort`, `ExternalPortEndRange`, `InternalPort`, `InternalPortEndRange`, `Btn_cancel_PortForwarding`, `Btn_apply_PortForwarding`, `_sessionTOKEN`) with `Check` integrity header.
   - **Delete `POST` (`IF_ACTION=Delete`):** Sends `_InstID=<id>` with the preserved rule fields, `_sessionTOKEN`, and `Check` integrity header.
10. **DHCP Pool / LAN DNS & Static Leases (`lanMgrIpv4` -> `Localnet_LanMgrIpv4_DHCPBasicCfg_lua.lua` & `Localnet_LanMgrIpv4_DHCPStaticRule_lua.lua`, `adminpldt` superadmin):**
    - **Pool & LAN DNS Read (`<OBJ_Br0AndDhcpsHosCfg_ID>` + `<OBJ_LANDNS_ID>`):** `ServerEnable`, `IPAddr`, `SubnetMask` / `SubMask`, `MinAddress`, `MaxAddress`, `LeaseTime` (seconds), `DNSServer1`, `DNSServer2`, `DnsServerSource` (`Ipv4DnsOrigin`).
    - **Static Leases Read (`<OBJ_DHCPBIND_ID><Instance>`):** `_InstID`, `Name` (`1..32` UTF-8 bytes), `MACAddr` (`AA:BB:CC:DD:EE:FF`), `IPAddr` (RFC1918 LAN IPv4).
    - **Save / Delete `POST` (`IF_ACTION=Apply` / `IF_ACTION=Delete`):** Sends `IF_ACTION`, `_InstID` (`-1` for new or existing ID), `MACAddr`, `IPAddr`, `Name`, `Btn_cancel_DHCPStaticRule`, `Btn_apply_DHCPStaticRule`, `_sessionTOKEN` + `Check` header.
11. **Firewall Level, Anti-DoS, DMZ Host & UPnP IGD (`firewall` / `dmz` / `upnp`, `adminpldt` superadmin):**
    - **Firewall Level (`firewall` -> `firewall_config_lua.lua`, `<OBJ_FWLEVEL_ID>`):** `Enable` (`1`/`0`), `Level` (`Low` | `Middle` | `High` — normalized to `low` | `medium` | `high`).
    - **Anti-DoS (`firewall` -> `firewall_dos_lua.lua`, `<OBJ_FWDOS_ID>`):** `Enable` (`1`/`0`), `Threshold` (`1..=65535`, max WAN-to-CPE TCP/UDP connections per host per 3 seconds).
    - **DMZ Host (`dmz` -> `firewall_dmz_lua.lua`, `<OBJ_FWDMZ_ID>`):** `Enable` (`1`/`0`), `InternalClient` (strict RFC1918 LAN IPv4 when enabled), `WANCViewName` (e.g. `IGD.WANIF` or WAN interface ID, preserved on write).
    - **UPnP IGD (`upnp` -> `upnp_upnp_lua.lua`, `<OBJ_UPNPCONFIG_ID>`):** `EnableUPnPIGD` (`1`/`0`), `ADPeriod` (`4..=1440` minutes), `TTL` (`1..=255` hops).
12. **URL Filtering (`filterCriteria` -> `firewall_filterglobal_lua.lua` & `firewall_urlfilter_m.lua`, `adminpldt` superadmin):**
    - **Global Policy (`<OBJ_FWBASE_ID>`):** `UrlFilterEnable` (`1`/`0`), `UrlFilterTarget` (`Discard` = blacklist / `Accept` = whitelist), plus `MacFilterEnable` and `MacFilterTarget` which MUST be read first and preserved verbatim on `POST` (`IF_ACTION=Apply` + `Check` header).
    - **URL Rules (`<OBJ_FWURL_ID><Instance>`):** `_InstID`, `Name` (`1..32` UTF-8 bytes), `Url` (`1..128` printable ASCII chars without whitespace/control chars). Save/Delete `POST` uses LuQUID `OBJ_FWURL_ID._OBJ_InstID`, `OBJ_FWURL_ID.Name`, `OBJ_FWURL_ID.Url`, `_sessionTOKEN` + `Check` header.
13. **Dynamic DNS (`ddns` -> `ddns_lua.lua`, `adminpldt` superadmin):**
    - Reads `<OBJ_DDNSCLIENT_ID>` (`_InstID`, `Enable`, `Service`, `Username`, `DomainName`, `Status`, `Interface`, `UserType`) with `<encode>Password</encode>` and parses `supportedProviders` from the `ddns` `menuView` `<select id="Provider">` (decoding HTML numeric entities). Never returns the stored DDNS password to the WebView (exposes `hasPassword` only). Write `POST` (`IF_ACTION=Apply`) encrypts `Password` with `setEncode` AES-256-CBC + RSA-2048 `encode` field + `Check` header while preserving `_InstID` and `Interface` (omitting `DomainName` for `DtDNS`/`phddns`).
14. **Router-Side Ping / Traceroute & System Logs (`networkDiag` & `logMgr`, `adminpldt` superadmin):**
    - **Router Ping (`networkdiag_ping_lua.lua`, `<OBJ_DEVPING_ID>`):** Trigger `POST` with `IF_ACTION=PingDiagnosis`, `_InstID`, `Host`, `Interface`, `Btn_PingDiagnosis`, `PingAck`, `_sessionTOKEN` + `Check` header; poll `GET` at 1s intervals up to 15s max until `DiagnosticsState` completes / `PingAck` populates (capped at 16 KB).
    - **Router Traceroute (`networkdiag_traceroute_lua.lua`, `<OBJ_TRACERT_ID>`):** Trigger `POST` with `IF_ACTION=TraceRouteDiagnosis` + `Check` header; poll `GET` up to 15s max until `DiagnosticsState` completes / `Result` populates (capped at 16 KB).
    - **Router System Logs (`logMgr` -> `log_syslogmgr_lua.lua`, `<OBJ_LOG_ID>`):** Reads `LogEnable`, `LogLevel`, `ServiceEnable`, `ServiceIp`, and `logStr`; control chars (except `\n`) are stripped and output is capped to the latest 500 lines / 64 KB.
15. **Admin Account Password Change (`accountMgr` -> `devauth_accountmgr_lua.lua`):**
    - Reads `<OBJ_USERINFO_ID>` with `<encode>Password,NewPassword</encode>`. Write `POST` (`IF_ACTION=Apply`) sends `_InstID`, `Right`, `Enable`, `Username`, `Password`, `NewPassword`, `Keyword`, plus RSA-2048 `encode` key encrypting BOTH `Password` and `NewPassword` via `setEncode` AES-256-CBC + `Check` integrity header.
16. **Router Status (`devmgr_statusmgr_lua.lua`):**
    - Exposes `ModelName`, `HardwareVer`, `SoftwareVer`, `SoftwareVerExtent`, `BootVer`, `VerDate`, `CpuUsage`, `MemUsage`, `PoweronTime`.
17. **Superadmin Privilege Note (`admin` vs. `adminpldt`):**
    - Standard PLDT `admin` accounts (`curRight = "4"`) hide superadmin menus including `ponopticalinfo`, `lanMgrIpv4`, `portForwarding`, `firewall`, `dmz`, `upnp`, `filterCriteria`, `ddns`, `networkDiag`, `logMgr`, and Device Reboot (all available when signing in as superadmin `adminpldt` via `/PLDTadminLogin`). ZedDeck keeps all of them in `RouterAdapter`, caches session-level `UnsupportedPrivilege` responses per domain, and surfaces calm privilege notices on standard `admin` accounts.

---

## 6. Known ZTE F670L Firmware Quirks to Handle

- **Single Concurrent Admin Session:** If the user is already logged in on a browser tab, ZTE F670L may reject a second login with a `loginErrMsg` / `lockingTime` / `promptMsg` JSON response. ZedDeck detects this and shows a clear, actionable message.
- **Short Idle Timeout:** Sessions expire quickly (~5 min) and return `<IF_ERRORSTR>SessionTimeout</IF_ERRORSTR>`. ZedDeck transparently re-authenticates once and retries.
- **Fresh `_sessionTOKEN` & `Check` Header per Write:** ZTE rotates `_sessionTOKEN` after POSTs or view transitions—always extract the latest `_sessionTOKEN` from the most recent `menuView` / XML response and compute the `Check` integrity header before issuing a write `POST`.
- **Fixture-Driven Unit Tests:** 29 strictly anonymized XML fixtures (`account_mgr.xml`, `ddns_config.xml`, `dhcp_basic_cfg.xml`, `dhcp_static_rules.xml`, `firewall_dmz_dos.xml`, `lan_devices.xml`, `lan_port_status.xml`, `login_token.xml`, `parent_control.xml`, `pon_optical_info.xml`, `port_forwarding.xml`, `router_ping.xml`, `router_status.xml`, `router_syslog.xml`, `router_traceroute.xml`, `session_timeout.xml`, `upnp_config.xml`, `url_filter_global.xml`, `url_filter_rules.xml`, `wan_internet_status.xml`, `wifi_rf_config.xml`, `wlan_band_steering.xml`, `wlan_basic_onoff.xml`, `wlan_clients.xml`, `wlan_mac_filter_policy.xml`, `wlan_mac_filter_rules.xml`, `wlan_scan_ap.xml`, `wlan_ssid_conf.xml`, `wlan_wps.xml`) live under `src-tauri/src/adapters/zte_f670l/fixtures/` and are unit-tested via `cargo test`.

---

## 7. Future Capture Targets (Group 2 Backlog) & DevTools Capture Guide

> **Group 2 ZTE F670L Suite Complete:** All **8 implementable Group 2 ZTE F670L targets** are now live-verified and documented in Sections 1–6 above (`ponopticalinfo`, `lanMgrIpv4`, `wlan_wlanbasicadconf_lua.lua`, `firewall`/`dmz`/`upnp`, `filterCriteria`, `ddns`, `networkDiag`, and `logMgr`). Live `wan_internetstatus_lua.lua` (`ID_WAN_COMFIG`) captures also confirmed that PLDT ZTE F670L firmware does **not** expose native WAN interface RX/TX byte counters. Keep the DevTools capture workflow and redaction checklist below as the standard guide for recording fixtures when contributing **Phase 2 multi-router adapters** (ZTE F660/F680/F6600P, Huawei HG8145V5, FiberHome AN5506/HG6245D).

### 7.1 DevTools Capture Workflow

1. **Close ZedDeck first** (and log out of any other open router tab) so you do not hit the ZTE F670L's single concurrent admin session lock.
2. Open Chrome or Edge DevTools -> **Network** tab -> enable **Preserve log** and **Disable cache**, then enter `_type=menu` in the Network filter box.
3. Sign in to the router web panel (`https://192.168.1.1`) and note which account you signed in with:
   - Standard PLDT **`admin`** (`curRight = "4"`), or
   - Superadmin **`adminpldt`** (PLDT hides several advanced menus on standard `admin` accounts).
4. Open the target page to capture its **read** calls first. For mutable Group 2 features (never ISP WAN/PON/VLAN/TR-069/VoIP settings), perform a safe test mutation (e.g., create then delete a dummy rule) to capture the exact write contract.
5. For each captured feature, record:
   - **`menuView` `GET`:** Exact URL & `_tag=...` value, plus whether the menu is visible on `admin`, `adminpldt`, or both.
   - **`menuData` `GET`:** Exact URL, query parameters, and full raw XML response (pay special attention to any `<encode>...</encode>` tag listing AES-encrypted fields).
   - **`menuData` `POST`:** Exact URL, full **Form Data** payload (both field names and exact parameter order, since `Check` hashes the serialized body), `IF_ACTION` values (`Apply`, `Delete`, etc.), and whether the `Check` request header and `encode` form field are present.
   - **Edge/error XML shapes:** Empty-table response, `<IF_ERRORSTR>` / `<IF_ERRORID>` error shapes, or `FAIL` responses.

### 7.2 Strict Redaction Checklist (Before Sharing Captures or Committing Fixtures)

Before pasting a capture into an issue/PR or saving an XML fixture in `src-tauri/src/adapters/zte_f670l/fixtures/`, **replace all sensitive values** with synthetic placeholders (matching existing fixtures):

- **Session & CSRF tokens:** `SID`, `Cookie`, `Set-Cookie`, `_sessionTOKEN`, `_sessionTmpToken`, `login_token`.
- **Crypto & integrity fields:** `encode` form field, `Check` HTTP request header, and any raw AES/RSA ciphertext strings.
- **Credentials & secrets:** `Password`, `NewPassword`, `KeyPassphrase`, `SyncKeyPassphrase`, DDNS passwords/API keys, and any PPPoE/VoIP credentials.
- **Personal network & hardware identifiers:** Public WAN IPv4/IPv6 addresses (`IPAddress`, `Gua1`, `GateWay`), router `SerialNumber` / GPON SN / LOID, real client or BSSID `MACAddress` values, personal Wi-Fi `ESSID`s, and personal device `HostName`s.

### 7.3 Group 2 Graduation Summary & Next Capture Targets (Phase 2 Multi-Router Adapters)

> **All 8 implementable Group 2 ZTE F670L features are complete on `main` and slated for `v1.1.0` (live-verified in Sections 3 & 5):** Read-Only PON Optical Telemetry (`ponopticalinfo`), DHCP Pool/DNS & Static Leases (`lanMgrIpv4`), Manual Wi-Fi Channel / Width / TX Power (`wlan_wlanbasicadconf_lua.lua`), DMZ Host (`firewall_dmz_lua.lua`), Firewall Level & Anti-DoS (`firewall_config_lua.lua` / `firewall_dos_lua.lua`), UPnP IGD (`upnp_upnp_lua.lua`), URL Filtering (`filterCriteria`), Dynamic DNS (`ddns` with `<encode>Password</encode>`), and Router-Side Ping/Traceroute (`networkDiag`) + System Logs (`logMgr`). Live captures also verified that `wan_internetstatus_lua.lua` (`ID_WAN_COMFIG`) does **not** expose WAN interface RX/TX byte counters on PLDT ZTE F670L firmware.

| Next Adapter Target (Phase 2 / v1.2)  | Protocol Family      | Capture Details Needed                                                                                  |
| :------------------------------------ | :------------------- | :------------------------------------------------------------------------------------------------------ |
| **ZTE F660 / F670 / F680 / F6600P**   | ZTE Lua/XML (`_tag`) | Confirm `login_token`, `getEncode`/`setEncode`, `Check` header, and any differing `_tag` / object IDs   |
| **Huawei HG8145V5 / EchoLife Series** | Huawei ASP/JS/JSON   | Auth handshake, CSRF token rotation, connected device list, Wi-Fi config, and optical telemetry schemas |
| **FiberHome AN5506 / HG6245D Series** | FiberHome CGI/JSON   | Auth handshake, session cookie/token behavior, LAN/Wi-Fi device tables, and WAN/PON status payloads     |
