# ZEDDECK — Global Search, Notification Center & Synthetic Sound Architecture

> Authoritative developer and architecture reference for ZedDeck's in-app **Global Search (`Ctrl/Cmd+K`)**, **Monochrome Notification Center Dropdown**, **Pure Web Audio Synthetic Sound Engine**, and offline **Dev Simulator** verification workflow.

---

## Part 1 — Global Search Architecture & Searchable Registry Reference

### 1.1 Architectural Decisions

- **In-App `CommandDialog` over a Separate OS Window:** Global Search renders inside the active `AppShell` using shadcn/ui's `CommandDialog` (`src/components/ui/command.tsx` wrapping `cmdk`) mounted by `src/components/layout/global-search-dialog.tsx`. Keeping it inside the desktop WebView ensures zero window-focus flicker, instant access to live Zustand router telemetry, strict adherence to ZedDeck's single-window `h-dvh` geometry, and zero extra Tauri window/capability surface.
- **Custom Ranked Engine (`shouldFilter={false}`):** `CommandDialog` passes `shouldFilter={false}` to `cmdk` so all tokenization, scoring, grouping, and capping execute deterministically inside the pure, zero-React module **`src/lib/global-search.ts`** (`searchGlobalIndex(query, context)`). This guarantees:
  - **Consistent multi-token AND matching** across nicknames, hostnames, IPv4/IPv6, colon-free MAC fragments (`aabbcc` matches `AA:BB:CC:DD:EE:FF`), Wi-Fi SSIDs, feature keywords, and safe actions.
  - **Weighted ranking** (`primary` exact `100` / prefix `65` / substring `40`; `identifier` exact `90` / prefix `55` / substring `35`; `secondary` exact `45` / prefix `30` / substring `18`, plus `+2` tie-break for active devices and `+1` for enabled Wi-Fi networks).
  - **Zero React coupling & acyclic imports** — `src/lib/global-search.ts` defines the canonical `NavView`, sub-tab union types, and `NavigationTarget` discriminated union consumed by `src/lib/notifications.ts`, `src/stores/router-store.ts`, and layout components with zero circular dependencies.
- **100% Local & In-Memory:** Search runs strictly over already-loaded local router state in memory (`dashboard.devices`, `dashboard.wifi`, `deviceLabels`, `wanIp`, `capabilities`, `routerModel`) plus static section/action registries — zero IPC calls on keystroke and zero outbound network requests.
- **Capability-Aware Filtering (`RouterCapabilities`) & Dynamic Router Labels:**
  - `GlobalSearchContext` accepts optional `capabilities?: RouterCapabilities | null` and `routerModel?: string | null` (wired in `GlobalSearchDialog` via `resolveRouterCapabilities(routerInfo)` and `getRouterModelLabel(routerInfo)`).
  - Sections and actions declare optional `requiredCapability?: RouterCapabilityKey` or `requiredAnyCapabilities?: readonly RouterCapabilityKey[]` (e.g., `ponOptical`, `dhcpStaticLeases`, `wifiNetworks`, `wifiRadioAdvanced` / `wifiManualRf`, `wifiNearbyScan`, `wlanMacFilter`, `scheduledBlocking`, `portForwarding`, `urlFilter`, `routerSecurity` / `ddns`, `routerLogs`).
  - Whenever `capabilities` marks a feature `false` (either upfront from the adapter or dynamically when a runtime `unsupportedFeature` response updates `router-store.ts`), unavailable sections and Wi-Fi results are automatically omitted from Global Search results so users never jump into dead controls.
  - Multi-capability sections (e.g., **Radio & Advanced Wi-Fi**, **Security, Firewall, DMZ, UPnP & DDNS**, **Network Diagnostics**) adapt their descriptions dynamically based on which sub-capabilities and router model (`routerModel`) are active, with zero hardcoded `"F670L"` or `"PLDT"` copy.

### 1.2 Complete Registry of Everything Currently Searchable

#### A. Live Connected Devices (`kind: "device"`)

Sourced dynamically from `dashboard.devices` + local nicknames (`src/lib/device-labels.ts`):

| Indexed Field             | Weight       | Matching Notes                                                                                                       |
| :------------------------ | :----------- | :------------------------------------------------------------------------------------------------------------------- |
| Custom Nickname           | `primary`    | Displayed as result title when present; original router hostname appears in subtitle                                 |
| Router Hostname           | `primary`    | Fallback title when no nickname is set                                                                               |
| IPv4 Address              | `identifier` | Compact matching supported (strips `:` / `-`)                                                                        |
| IPv6 Address              | `identifier` | Indexed when reported by the router                                                                                  |
| Normalized MAC Address    | `identifier` | Matches both colon-separated (`AA:BB:CC:DD:EE:FF`) and compact (`aabbcc`) fragments (`>= 2` chars)                   |
| Interface / Band Tokens   | `secondary`  | `5 GHz` (`5g`, `5ghz`, `5 ghz`, `wifi`, `wireless`), `2.4 GHz` (`2.4g`, `2.4ghz`, `24g`, `wifi`), `LAN` (`ethernet`) |
| Attached SSID or LAN Port | `secondary`  | `device.ssidName` or `device.lanPort`                                                                                |

- **Click Target:** `{ view: "devices", tab: "connected", deviceMac: "<NORMALIZED_MAC>" }` — navigates to **Devices → Connected**, sets `inspectedDeviceMac`, and opens the client's `DeviceDetailsDialog`.
- **Empty-Query Cap:** Up to `5` devices (`EMPTY_QUERY_DEVICES_LIMIT = 5`); active queries return up to `maxPerGroup` (default `8`).

#### B. Live Wi-Fi Networks (`kind: "wifi"`)

Sourced dynamically from `dashboard.wifi`:

| Indexed Field   | Weight      | Matching Notes                                                        |
| :-------------- | :---------- | :-------------------------------------------------------------------- |
| SSID Name       | `primary`   | Displayed as result title (falls back to `alias` or `id`)             |
| Slot Alias      | `secondary` | Router-reported SSID slot alias when present                          |
| Security Mode   | `secondary` | e.g., `WPA2-PSK`, `WPA2/WPA3`                                         |
| Enabled / State | `secondary` | `"enabled"` or `"disabled"`, plus `"hidden"` when broadcast is off    |
| Band Tokens     | `secondary` | `5g` / `5ghz` / `5 ghz` / `2.4g` / `2.4ghz` / `24g` / `wifi` / `ssid` |

- **Click Target:** `{ view: "wifi", tab: "networks" }`.
- **Empty-Query Cap:** Up to `4` networks (`EMPTY_QUERY_WIFI_LIMIT = 4`); active queries return up to `maxPerGroup` (default `8`).

#### C. Views & Sub-Tab Sections (`GLOBAL_SEARCH_SECTIONS` — 16 Entries)

| ID                                 | Title                                | Group          | `NavigationTarget`                             | `requiresSuperadmin` | Representative Keywords                                                         |
| :--------------------------------- | :----------------------------------- | :------------- | :--------------------------------------------- | :------------------- | :------------------------------------------------------------------------------ |
| `section-overview`                 | Overview                             | Overview       | `{ view: "overview" }`                         | `false`              | `dashboard`, `home`, `cpu`, `memory`, `wan`, `lan`, `sparkline`                 |
| `section-overview-pon`             | Fiber / PON Optical Signal           | Overview       | `{ view: "overview" }`                         | **`true`**           | `fiber`, `pon`, `gpon`, `optical`, `ont`, `dbm`, `los`, `attenuation`           |
| `section-devices-connected`        | Connected Devices                    | Devices        | `{ view: "devices", tab: "connected" }`        | `false`              | `clients`, `hosts`, `nickname`, `wol`, `wake on lan`, `export`, `csv`           |
| `section-devices-dhcp`             | DHCP & Static Leases                 | Devices        | `{ view: "devices", tab: "dhcp" }`             | **`true`**           | `dhcp`, `static`, `lease`, `reservation`, `reserve`, `pool`, `dns`              |
| `section-wifi-networks`            | Wi-Fi Networks                       | Wi-Fi          | `{ view: "wifi", tab: "networks" }`            | `false`              | `wifi`, `ssid`, `password`, `wpa2`, `wpa3`, `qr`, `isolation`, `vap`            |
| `section-wifi-advanced`            | Radio & Advanced Wi-Fi               | Wi-Fi          | `{ view: "wifi", tab: "advanced" }`            | `false`              | `radio`, `rf`, `channel`, `tx power`, `schedule`, `band steering`, `wps`, `dfs` |
| `section-wifi-scanner`             | Nearby Wi-Fi Scan                    | Wi-Fi          | `{ view: "wifi", tab: "scanner" }`             | `false`              | `scan`, `scanner`, `nearby`, `interference`, `congestion`, `survey`             |
| `section-parental-wlan-mac`        | WLAN MAC Filter                      | Access Control | `{ view: "parental", tab: "wlan-mac" }`        | `false`              | `mac`, `filter`, `acl`, `block`, `ban`, `whitelist`, `blacklist`                |
| `section-parental-scheduled`       | Scheduled Blocking                   | Access Control | `{ view: "parental", tab: "scheduled" }`       | `false`              | `parental`, `schedule`, `bedtime`, `timer`, `kids`, `curfew`                    |
| `section-parental-port-forwarding` | Port Forwarding (NAT)                | Access Control | `{ view: "parental", tab: "port-forwarding" }` | **`true`**           | `port`, `forwarding`, `nat`, `tcp`, `udp`, `gaming`, `homelab`                  |
| `section-parental-url-filter`      | URL & Website Filter                 | Access Control | `{ view: "parental", tab: "url-filter" }`      | **`true`**           | `url`, `website`, `domain`, `filter`, `block site`, `blacklist`                 |
| `section-parental-security-upnp`   | Security, Firewall, DMZ, UPnP & DDNS | Access Control | `{ view: "parental", tab: "security-upnp" }`   | **`true`**           | `security`, `firewall`, `spi`, `anti-dos`, `dmz`, `upnp`, `ddns`                |
| `section-system-general`           | System General & Preferences         | System         | `{ view: "system", tab: "general" }`           | `false`              | `hardware`, `profiles`, `admin`, `notifications`, `sound`, `tray`, `reboot`     |
| `section-system-diagnostics`       | Network Diagnostics                  | System         | `{ view: "system", tab: "diagnostics" }`       | `false`              | `diagnostics`, `ping`, `traceroute`, `dns`, `lookup`, `latency`                 |
| `section-system-logs`              | Router Logs (Syslog)                 | System         | `{ view: "system", tab: "logs" }`              | **`true`**           | `logs`, `syslog`, `events`, `kernel`, `debug`, `audit`                          |
| `section-system-updates-backup`    | Updates & Local Backup               | System         | `{ view: "system", tab: "updates-backup" }`    | `false`              | `update`, `version`, `release`, `backup`, `restore`, `export`, `json`           |

> **Note on `requiresSuperadmin`:** Sections flagged `requiresSuperadmin: true` remain searchable on standard `admin` accounts so users can discover capabilities; `GlobalSearchDialog` renders a quiet monochrome `Superadmin` tag when `!isSuperadmin`, and the target view shows its standard privilege notice.

#### D. Safe Quick Actions (`GLOBAL_SEARCH_ACTIONS` — 6 Entries)

| Action ID            | Title                       | Shortcut | Behavior                                                                                  |
| :------------------- | :-------------------------- | :------- | :---------------------------------------------------------------------------------------- |
| `refresh`            | Refresh Router Data         | `Ctrl+R` | Triggers `refreshDashboard()` to poll fresh status, devices, and telemetry                |
| `toggle_theme`       | Switch Theme (Dark / Light) | —        | Toggles Dark / Light appearance via `useTheme()`                                          |
| `copy_wan_ip`        | Copy WAN IP Address         | —        | Copies active public WAN IPv4 to clipboard (automatically omitted when `wanIp` is empty)  |
| `open_notifications` | Open Notification Center    | —        | Closes Global Search and programmatically opens the TopBar `NotificationCenter` popover   |
| `check_updates`      | Check for App Updates       | —        | Runs `checkForAppUpdate()` and navigates to `{ view: "system", tab: "updates-backup" }`   |
| `disconnect`         | Disconnect from Router      | —        | Ends the active router session cleanly (best-effort router logout) and returns to Connect |

> **Safety Boundary — Why Destructive Actions Are Excluded:** Instant router mutations such as **Reboot Router**, **Block Device**, **Disable Wi-Fi Radio**, or **Enable DMZ / White List** are intentionally excluded from `GLOBAL_SEARCH_ACTIONS`. One accidental `Enter` keystroke in a command palette must never knock the workstation offline; instead, searching `"reboot"` or `"block"` navigates to the corresponding view (`section-system-general`, `section-parental-wlan-mac`, etc.) where explicit confirmation dialogs enforce ZedDeck's mutation guardrails.

### 1.3 How to Add a New Searchable Feature in the Future

Follow this 4-step checklist whenever adding a new view, sub-tab, or major panel:

1. **Extend Typed Navigation Targets (`src/lib/global-search.ts` & `src/lib/notifications.ts`):**
   - Add the new sub-tab literal to `DevicesSubTab`, `WifiSubTab`, `ParentalSubTab`, or `SystemSubTab` (matching the exact Radix `<TabsTrigger value="...">` ID), or add a new variant to `NavView` / `NavigationTarget`.
   - Mirror any new sub-tab ID in the matching `VALID_*_TABS` set inside `src/lib/notifications.ts` so persisted notification click targets validate cleanly.
2. **Register the Section (`GLOBAL_SEARCH_SECTIONS` in `src/lib/global-search.ts`):**
   - Append a `GlobalSearchSection` entry with a unique `id` (`section-<view>-<subtab>`), concise `title`, `description`, `groupLabel`, typed `target`, user-facing `keywords` (synonyms, abbreviations, protocol terms), `requiredCapability` / `requiredAnyCapabilities` if capability-gated, and `requiresSuperadmin: true` if restricted to superadmin router accounts.
3. **Wire Store Deep-Linking & Icon Mapping:**
   - Ensure `navigateToTarget(target)` in `src/stores/router-store.ts` updates the corresponding tab state (`devicesTab` / `wifiTab` / `parentalTab` / `systemTab`) and that the destination view binds `<Tabs value={...} onValueChange={...} />` to that store slice rather than local `useState`.
   - Map the new section ID to a monochrome Lucide `*Icon` inside `src/components/layout/global-search-dialog.tsx`.
4. **Add Verification Tests:**
   - Add ranking & keyword assertions in `src/lib/__tests__/global-search.test.ts`, store deep-link assertions in `src/stores/__tests__/router-store.test.ts`, and an end-to-end keyboard navigation test in `e2e/`.

### 1.4 Keyboard Shortcut Contract & Performance Patterns

- **Shortcut Contract (`src/hooks/use-keyboard-shortcuts.ts` & `src/App.tsx`):**
  - `Ctrl+K` (Windows/Linux) / `⌘K` (macOS): Toggles Global Search open/closed. Works **even while the Global Search dialog itself is open** so pressing `Ctrl/Cmd+K` a second time closes it cleanly.
  - `/`: Local-first fallback — focuses the first mounted search input (`input[role="searchbox"]`, `[role="searchbox"]`, `input[type="search"]`, `[data-shortcut-search]`) on the current screen (e.g., Devices table search); if none is mounted, opens Global Search.
  - Inside `CommandDialog`: `↑` / `↓` move selection across groups, `↵` (`Enter`) navigates or runs the selected action, and `Esc` closes the dialog and resets the query.
  - **Input & Modal Safety:** All global shortcuts are suppressed whenever `event.isComposing`, focus is inside an editable element (`<input>`, `<textarea>`, `<select>`, `[contenteditable]`), or another modal (`[role="dialog"]` / `[role="alertdialog"]`) is open (except `Ctrl/Cmd+K` toggling Global Search closed).
- **Performance Patterns:**
  - `GlobalSearchDialog` and its `vendor-cmdk` dependency are lazy-loaded (`React.lazy` inside `LazyGlobalSearchMount` in `src/components/layout/app-shell.tsx`) only once `globalSearchOpen` opens, keeping cold-start `index.js` lean (`~27 kB`) with zero eager preload on Connect screen boot.
  - Inside `GlobalSearchDialog`, typing is debounced and deferred via React 19 `useDeferredValue(query)`, and `searchGlobalIndex(deferredQuery, context)` is memoized with `useMemo` so typing remains responsive even with dense worst-case client lists.
  - Empty-query ordering surfaces **Views & Sections** → **Quick Actions** → **Connected Devices (max 5)** → **Wi-Fi Networks (max 4)**; non-empty queries prioritize live matches first (**Connected Devices** → **Wi-Fi Networks** → **Views & Sections** → **Quick Actions**, capped at `8` per group).

---

## Part 2 — Notification Center Dropdown Architecture

### 2.1 Why TopBar Popover + Sidebar Sync Indicator Replaced `<main>` Banners

Previously, `AppShell` stacked three conditional alert banners (`wanAlert`, `recentUnknownDevices`, `refreshError`) inside `<main>` above the active view:

- **Zero-CLS Workspace:** Replacing stacked `<main>` banners with a monochrome TopBar `BellIcon` dropdown (`src/components/layout/notification-center.tsx`) eliminates vertical layout shifts whenever WAN drops, a device joins, or a poll fails.
- **Persistent Unread History & Click-to-Navigate:** Notifications persist across view switches and app restarts (up to `MAX_NOTIFICATIONS = 50`, newest first) with unread count tracking, relative timestamps (`font-mono tabular-nums`), optional monospace details (IP, MAC, version, error code), quick **Mute/Unmute** (`Volume2Icon` / `VolumeXIcon`), **Mark all read** (`CheckCheckIcon`), **Clear all** (`Trash2Icon`), and click-to-navigate deep links (`navigateToTarget(notification.target)`).
- **Always-Visible Sync Error State:** When `refreshError` is non-null, `src/components/layout/gateway-sync-dock.tsx` surfaces a compact monochrome/semantic sync-error indicator inside the Sidebar dock (`AlertCircleIcon` with `getRouterErrorGuidance(refreshError).title` tooltip and retry/inspect affordance) while `sync_error` also logs into the Notification Center — preserving immediate visibility without `<main>` banner clutter.
- **Programmatic Control:** `AppShell` holds controlled `notificationsOpen` state passed to `<TopBar />` (`<NotificationCenter open onOpenChange />`) and `<GlobalSearchDialog onOpenNotifications />`, enabling Global Search's `open_notifications` action to open the dropdown directly.

### 2.2 Complete Reference of All 9 `NotificationType` Values

| `NotificationType`  | `NotificationCategory` | Preference Field (`DEFAULT_NOTIFICATION_PREFS`) | Trigger & Deduplication Rules                                                                                                                                                                                                                 | Monochrome Icon       | `SoundCue` | Click `NavigationTarget`                                                                                       |
| :------------------ | :--------------------- | :---------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-------------------- | :--------- | :------------------------------------------------------------------------------------------------------------- |
| `unknown_device`    | `unknown_device`       | `notifyUnknownDevice` (**`true`**)              | New MAC unseen in `zeddeck.knownMacs.v1` after initial session seed (`useUnknownDeviceAlerts` → `recordUnknownDevices`); deduped per MAC via bounded private `Set` (`notifiedUnknownMacs`, max `500`, cleared on disconnect/reset/toggle-off) | `ShieldAlertIcon`     | `warning`  | `{ view: "devices", tab: "connected", deviceMac }` (single) or `{ view: "devices", tab: "connected" }` (batch) |
| `wan_offline`       | `wan`                  | `notifyWan` (**`true`**)                        | Falling edge `lastWanOnline: true → false` in `applyTelemetryUpdate` (also dispatches native OS toast)                                                                                                                                        | `WifiOffIcon`         | `critical` | `{ view: "overview" }`                                                                                         |
| `wan_restored`      | `wan`                  | `notifyWan` (**`true`**)                        | Rising edge `lastWanOnline: false → true` in `applyTelemetryUpdate` (also dispatches native OS toast)                                                                                                                                         | `GlobeIcon`           | `restored` | `{ view: "overview" }`                                                                                         |
| `device_joined`     | `device_activity`      | `notifyDeviceActivity` (**`false`**)            | `diffConnectedDevices` `"joined"` event (opt-in to avoid noisy LANs; Devices Activity Log still records); deduped by `event.id`                                                                                                               | `ArrowDownLeftIcon`   | `info`     | `{ view: "devices", tab: "connected", deviceMac }`                                                             |
| `device_left`       | `device_activity`      | `notifyDeviceActivity` (**`false`**)            | `diffConnectedDevices` `"left"` event (opt-in); deduped by `event.id`                                                                                                                                                                         | `ArrowUpRightIcon`    | `info`     | `{ view: "devices", tab: "connected" }`                                                                        |
| `device_ip_changed` | `device_activity`      | `notifyDeviceActivity` (**`false`**)            | `diffConnectedDevices` `"ip_changed"` event (opt-in); deduped by `event.id`                                                                                                                                                                   | `ArrowLeftRightIcon`  | `info`     | `{ view: "devices", tab: "connected", deviceMac }`                                                             |
| `app_update`        | `app_update`           | `notifyAppUpdate` (**`true`**)                  | `checkForAppUpdate()` finds a newer signed release; deduped per `latestVersion` per session (`id: app-update-<version>`)                                                                                                                      | `ArrowDownToLineIcon` | `info`     | `{ view: "system", tab: "updates-backup" }`                                                                    |
| `pon_los`           | `pon_los`              | `notifyPonLos` (**`true`**)                     | Rising edge `lastPonLosActive: false/null → true` in `refreshPonOpticalInfo` (gated by `capabilities.ponOptical` & superadmin account); deduped until LOS clears                                                                              | `RadioIcon`           | `critical` | `{ view: "overview" }`                                                                                         |
| `sync_error`        | `sync_error`           | `notifySyncError` (**`true`**)                  | Router dashboard refresh failure in `notifySyncError` (never fired for `unsupportedFeature`); deduped by `${error.code}:${error.message}` while active, reset on success                                                                      | `AlertCircleIcon`     | `warning`  | `{ view: "overview" }`                                                                                         |

> **ID-Based Deduplication (`appendNotification`), Nickname Reactivity & Capability/ISP-Agnostic Guarantees:** Any notification pushed with an existing `id` replaces and promotes the prior item to index `0` rather than creating duplicates, and the list is strictly bounded at `MAX_NOTIFICATIONS = 50`. Device notifications (`unknown_device`, `device_joined`, `device_left`, `device_ip_changed`) persist structured `device` context and resolve display names through the shared `resolveDeviceDisplayName` helper (`src/lib/device-display.ts`) — both at dispatch time (including native OS toasts in `useUnknownDeviceAlerts`) and reactively inside `NotificationCenter` via `useDeviceLabels()` + `resolveNotificationDescription()`, so adding, editing, or clearing a local device nickname updates new and existing notifications immediately. All notification titles and descriptions are 100% ISP-agnostic (zero hardcoded `"PLDT"` / `"F670L"` assumptions), `isNotificationCategorySupported(category, capabilities)` reports whether a category applies to the active router (e.g., `pon_los` requires `capabilities.ponOptical`), and runtime `unsupportedFeature` errors degrade calmly via capability flags without disconnecting or firing false-positive `sync_error` notifications.

### 2.3 Scoped Storage Isolation & Local Backup Compatibility

- **Storage Keys (`src/lib/notifications.ts` via `src/lib/storage-scope.ts`):**
  - `zeddeck.notifications.v1` — bounded array (max `50`) of sanitized `AppNotification` objects (control-character stripped, length-clamped, validated `NavigationTarget`).
  - `zeddeck.pref.notifications.v1` — sanitized `NotificationPreferences` object (`soundEnabled`, `soundVolume`, `soundStyle`, and the 6 category toggles).
- **Live vs. Demo Isolation:** Both keys read/write exclusively through `getScopedStorageItem` / `setScopedStorageItem` / `removeScopedStorageItem`. In `"demo"` scope, all writes go to the ephemeral in-memory `Map` in `src/lib/storage-scope.ts` and never touch `window.localStorage`. Switching between live and demo triggers `useRouterStore.getState().rehydrateScopedState()` so unread items and sound settings re-sync cleanly without cross-leakage.
- **Legacy Preference Sync:** `router-store.ts` keeps `unknownDeviceAlerts` (`zeddeck.pref.unknownDeviceAlerts.v1`) and `wanAlertsEnabled` (`zeddeck.pref.wanAlerts.v1`) bidirectionally synchronized with `notificationPrefs.notifyUnknownDevice` and `notificationPrefs.notifyWan` (including initial migration when `zeddeck.pref.notifications.v1` has not yet been written), so OS notification permission prompts and legacy backups remain 100% consistent.
- **Local JSON Backup Compatibility (`src/lib/device-events.ts`):**
  - Preserves `LOCAL_BACKUP_VERSION = 1` with an optional `LocalBackupPreferences.notifications?: NotificationPreferences` field.
  - Older v1 backup files without `preferences.notifications` continue importing cleanly without migration errors.
  - When `preferences.notifications` is present, `parseAndValidateLocalBackup` validates every boolean and enum strictly via `validateNotificationPrefs()`, while `containsForbiddenSecretKeys` continues rejecting any credential, password, token, or cookie key.

---

## Part 3 — Synthetic Web Audio Sound Engine

`src/lib/notification-sound.ts` synthesizes calm, console-appropriate notification cues using the browser's native **Web Audio API** (`OscillatorNode` + `GainNode`):

- **Zero External Assets & Zero CSP Changes:** No `.mp3`, `.wav`, or `.ogg` files are bundled or fetched, so bundle size stays lean and `src-tauri/tauri.conf.json` requires zero `media-src` or CSP relaxations.
- **Sound Styles (`SOUND_STYLES`), Volume Presets (`SOUND_VOLUMES`) & Cues (`SoundCue`):**
  - **Volume peak gain (`VOLUME_GAIN`):** `low` (`0.045`), `medium` (`0.11`, default), `high` (`0.20`, hard-capped at `0.35`).
  - **Click-free envelopes:** Every note uses a `10 ms` linear attack (`ATTACK_SECONDS = 0.01`, clamped to `25%` of note duration) followed by an exponential decay to `0.0001` over `90–180 ms`, disconnecting `OscillatorNode` and `GainNode` in `osc.onended`.
  - **Acoustic profiles per style & cue:**

| Style                   | `info` (1-note)              | `warning` (2-note descending) | `critical` (2-note accented drop)            | `restored` (2-note ascending) |
| :---------------------- | :--------------------------- | :---------------------------- | :------------------------------------------- | :---------------------------- |
| **`console`** (default) | `587.33 Hz` triangle (140ms) | `523.25 → 440 Hz` triangle    | `659.25 → 493.88 Hz` triangle (`1.1×` gain)  | `523.25 → 659.25 Hz` sine     |
| **`soft`**              | `440 Hz` sine (180ms)        | `440 → 392 Hz` sine           | `493.88 → 369.99 Hz` sine                    | `392 → 523.25 Hz` sine        |
| **`crisp`**             | `880 Hz` sine (120ms)        | `783.99 → 659.25 Hz` sine     | `987.77 → 739.99 Hz` triangle (`1.05×` gain) | `659.25 → 880 Hz` sine        |

- **350 ms Burst Throttling (`SOUND_BURST_THROTTLE_MS = 350`):** Concurrent router events arriving within `350 ms` of the last played cue are silently coalesced so simultaneous device/WAN events never clip or overlap. Interactive previews (`playNotificationSoundPreview` in `System → General → Notifications & Sound` and Dev Simulator sound preview buttons) pass `{ bypassThrottle: true }`.
- **Lazy First-Gesture `AudioContext` Unlock:** `src/App.tsx` registers passive one-shot `pointerdown` and `keydown` listeners that call `unlockNotificationAudio()`, lazily instantiating and resuming the shared `AudioContext` so WebView2 / WebKit autoplay policies allow subsequent background notification cues.
- **Headless / jsdom Safe No-Op:** `isWebAudioSupported()` detects `AudioContext` / `webkitAudioContext` safely. In Vitest (`jsdom`) or headless environments without Web Audio, `unlockNotificationAudio()` and `playNotificationSound()` return `false` cleanly with zero thrown exceptions.

---

## Part 4 — Dev Simulator Testing Guide

The dev-only **Dev Simulator** (`src/dev/`, mounted only under `import.meta.env.DEV`, strictly hidden during real live router sessions, and stripped from production `dist/` builds) lets you test every Global Search flow, notification type, and sound cue completely offline:

1. **Open the Dev Simulator:**
   - Start Vite or Tauri in dev mode (`pnpm.cmd dev` or `pnpm.cmd tauri dev`).
   - From the Connect screen (disconnected), click the bottom-right **`DEV`** pill (`right-4 bottom-12`, clearing the TopBar search/bell/theme controls and persistent footer) or press **`Ctrl+Shift+D`** to open the drawer (`right-4 bottom-22`) and connect to a Demo session (amber **`DEMO`** pill; switches `storage-scope.ts` to `"demo"` so real `localStorage` is untouched).
2. **Test Every Notification Type (`Alerts` Tab — 4 Clean Sections):**
   - **Notification Center:** Trigger individual events grouped into **Network & Security** (`Unknown Device`, `3 Unknown`, `WAN Offline`, `WAN Restored`, `Fiber LOS`), **Device Activity** (`Joined`, `Left`, `IP Changed` — also syncing the Devices Activity Log), and **App & Sync** (`App Update`, `Sync: SessionTimeout`, `Sync: Unreachable`), plus utility buttons **`Clear Notifications`** and **`Clear Sync Error`**.
   - Verify the monochrome unread badge increments on the TopBar `BellIcon`, unread rows display the monochrome dot + relative timestamp + detail line, and clicking a notification marks it read, closes the popover, and deep-links to the exact view/sub-tab (or opens `DeviceDetailsDialog` for device notifications).
   - For **`Sync: SessionTimeout`** / **`Sync: Unreachable`**, confirm the compact sync-error indicator appears inside the Sidebar `GatewaySyncDock` alongside the Notification Center entry without injecting any banner into `<main>`.
   - **Synthetic Sound Preview:** Trigger **`Info`**, **`Warning`**, **`Critical`**, and **`Restored`** cues directly, or navigate to **System → General → Notifications & Sound** (`src/features/system/general/notifications-sound-card.tsx`) to switch between `Console` / `Soft` / `Crisp` styles, `Low` / `Medium` / `High` volumes, and mute/unmute from either the card or the Notification Center header.
   - **Stress & Fault Injection** & **Native OS Toast Test:** Seed worst-case Break-UI data, toggle `Force Next Mutation Error`, or send test native OS toasts from the remaining two `Alerts` sections.
3. **Test Global Search, Router / ISP Presets & Sub-Tab Deep-Links (`Session` Tab):**
   - Switch between **`PLDT F670L`**, **`Generic F6600P`**, and **`Restricted ISP`** (`F670L (ISP-Locked)`, 6/16 capabilities) under **`Session` → Router / ISP Profile** (or trigger **`UnsupportedRouter`** on Connect / **`Unsupported Router on Connect`** in `Alerts` → Stress & Fault Injection) to verify capability-gated `<UnsupportedCapabilityAlert>` notices, Global Search omission of unsupported sections, and custom `loginPath` handling completely offline.
   - Under **`Session` → Quick Navigation & Tools**, click **`Open Global Search`** (or click the TopBar search trigger / press **`Ctrl+K`** / **`⌘K`**), or use the deterministic view & sub-tab jump buttons and Console Theme toggle.
   - Search by device nickname, partial IP, colon-free MAC fragment, Wi-Fi SSID, superadmin feature keyword (e.g., `"pon"`, `"ddns"`, `"syslog"`), or safe action (`"theme"`, `"copy wan"`, `"notifications"`), and confirm keyboard navigation (`↑`/`↓`, `↵`, `Esc`) and `/` local-search fallback on the Devices table vs. non-search views.
4. **Test OS Permission & Preference Overrides (`System` Tab):**
   - Use **`System` → OS Notification Permission** (`granted`, `denied`, `prompt`, `unsupported`) to preview the `<Alert variant="caution">` permission callout in **System → General → Notifications & Sound**, and toggle `soundEnabled`, `notifyUnknownDevice`, `notifyWan`, or `notifyDeviceActivity` under **Preferences Quick Overrides**.
