# ZEDDECK — System Architecture

> Technical architecture, Tauri v2 IPC boundary, Rust `RouterAdapter` abstraction, folder structure, and session lifecycle for **ZedDeck**.

---

## 1. Tech Stack

- **Desktop Runtime & Backend:** Tauri v2 (`2.13.x`), Rust (`edition = "2024"`, `rustc 1.100+`), cross-platform (**Windows**, **macOS**, **Linux**)
- **Frontend:** React 19 (`19.3.x`), Vite 8 (`8.4.x`), TypeScript 6 (`6.0.x`), Zustand 5, `pnpm`
- **Styling & UI:** Tailwind CSS v4 (`@tailwindcss/vite`), `shadcn/ui` (`new-york` / Radix UI `radix-ui`), `lucide-react`
- **Rust Crates (`src-tauri/Cargo.toml`):**
  - `reqwest` (`cookies`, `rustls-tls`, `json`) — local HTTPS client with cookie jar & RFC1918 self-signed TLS support
  - `quick-xml` — zero-bloat XML parsing for ZTE `menuData` responses
  - `sha2` + `hex` — SHA-256 challenge-response login hashing & `Check` POST integrity digest
  - `aes` + `cbc` + `rsa` + `rand` + `base64` — pure-Rust ZTE F670L `getEncode`/`setEncode`/`IntegCheck` field encryption
  - `keyring` (target-specific features) — native OS credential storage: Windows Credential Manager (`windows-native`), macOS Keychain (`apple-native`), Linux Secret Service (`sync-secret-service`, `crypto-rust`)
  - `tokio` — async runtime for non-blocking Tauri commands
  - `thiserror` — structured, typed Rust errors serialized cleanly to the frontend
  - `url` — strict RFC1918 private-LAN URL parsing & normalization

---

## 2. High-Level Architecture

ZedDeck uses a strict **local two-layer architecture** with zero external servers:

```text
┌────────────────────────────────────────────────────────────────┐
│  React 19 + shadcn/ui Frontend (WebView)                       │
│  - Connect, Overview, Devices, Wi-Fi, Access Control, System   │
│  - Calls typed Tauri IPC commands via invoke()                 │
│  - Holds UI state + local device nicknames (non-sensitive)     │
└────────────────────────────┬───────────────────────────────────┘
                             │  Tauri IPC (JSON over invoke)
┌────────────────────────────▼───────────────────────────────────┐
│  Rust Core (src-tauri/)                                        │
│  - Managed AppState (Arc<Mutex<SessionState>>)                 │
│  - Native OS Keychain (Windows / macOS / Linux via keyring)    │
│  - RouterAdapter Trait (adapters/mod.rs)                       │
│      └── ZteF670lAdapter (adapters/zte_f670l/)                 │
│           - LAN-scoped reqwest client (cookie jar + TLS)       │
│           - login_token + SHA-256 + _sessionTOKEN auth         │
│           - AES-256-CBC / RSA-2048 field crypto & Check header │
│           - XML parser -> normalized domain structs            │
└────────────────────────────┬───────────────────────────────────┘
                             │  Local LAN HTTPS (192.168.1.1)
┌────────────────────────────▼───────────────────────────────────┐
│  PLDT ZTE F670L Router (Local Gateway)                         │
└────────────────────────────────────────────────────────────────┘
```

---

## 3. `RouterAdapter` Trait Contract

To keep ZedDeck extensible for other ZTE models (F660, F680, F6600P) or ISP routers later without touching the React UI, all router operations go through a normalized Rust trait (`src-tauri/src/adapters/mod.rs`). Optional capabilities like parental controls provide default `UnsupportedPrivilege` implementations so minimal adapters stay concise:

```rust
pub trait RouterAdapter: Send + Sync {
    fn login<'a>(&'a self, gateway: &'a str, username: &'a str, password: &'a str) -> BoxFuture<'a, Result<RouterInfo, RouterError>>;
    fn logout(&self) -> BoxFuture<'_, Result<(), RouterError>>;
    fn get_status(&self) -> BoxFuture<'_, Result<RouterStatus, RouterError>>;
    fn get_connected_devices(&self) -> BoxFuture<'_, Result<Vec<ConnectedDevice>, RouterError>>;
    fn get_wifi_networks(&self) -> BoxFuture<'_, Result<Vec<WifiNetwork>, RouterError>>;
    fn update_wifi_network<'a>(&'a self, payload: WifiUpdatePayload) -> BoxFuture<'a, Result<(), RouterError>>;
    fn get_parental_controls(&self) -> BoxFuture<'_, Result<Vec<ParentalControlRule>, RouterError>>;
    fn save_parental_control<'a>(&'a self, payload: ParentalControlPayload) -> BoxFuture<'a, Result<(), RouterError>>;
    fn delete_parental_control<'a>(&'a self, id: &'a str) -> BoxFuture<'a, Result<(), RouterError>>;
    fn reboot(&self) -> BoxFuture<'_, Result<(), RouterError>>;
}
```

### Normalized Domain Models (Rust <-> TypeScript)

- `RouterInfo`: `model`, `gatewayUrl`, `firmwareVersion?`, `hardwareVersion?`, `serialNumber?`
- `RouterStatus`: `connected`, `uptimeSeconds?`, `cpuUsagePercent?`, `memoryUsagePercent?`, `wifi24gCount`, `wifi5gCount`, `lanCount`, `totalDevices`, `lastSyncedAt`
- `ConnectedDevice`: `id` (MAC), `hostname`, `ipAddress`, `ipv6Address?`, `macAddress`, `interface` (`"wifi_24g" | "wifi_5g" | "lan"`), `ssidIndex?`, `ssidName?`, `lanPort?`, `active`, `signalStrength?`, `txRateMbps?`, `rxRateMbps?`
- `WifiNetwork`: `id`, `pskId?`, `alias?`, `band` (`"2.4G" | "5G"`), `ssid`, `enabled`, `securityMode`, `password?`, `hidden`
- `WifiUpdatePayload`: `id`, `ssid`, `password`, `enabled`, `hidden`
- `ParentalControlAction`: `"block_internet" | "url_blacklist" | "url_whitelist"`
- `ParentalControlRule`: `id`, `name`, `macAddress`, `enabled`, `daysMask` (`1..=127`, Sun=64..Sat=1), `startTime` (`HH:MM`), `endTime` (`HH:MM`), `action`
- `ParentalControlPayload`: `id` (`null` for new rule or existing instance ID), `name`, `macAddress`, `enabled`, `daysMask`, `startTime`, `endTime`
- `DashboardState`: `info`, `status`, `devices`, `wifi`, `parentalControls`

---

## 4. Tauri IPC Command Surface (`src-tauri/src/commands.rs`)

| Command                   | Arguments                               | Returns                 | Notes                                                                     |
| :------------------------ | :-------------------------------------- | :---------------------- | :------------------------------------------------------------------------ |
| `connect_router`          | `{ gateway, username, password, save }` | `RouterInfo`            | Validates RFC1918 IP, logs in, optionally saves password to OS keychain   |
| `disconnect_router`       | none                                    | `()`                    | Bounded best-effort logout & clears in-memory session                     |
| `get_saved_profile`       | none                                    | `SavedProfile \| null`  | Returns gateway + username + verified `hasSavedPassword` flag             |
| `connect_saved_router`    | none                                    | `RouterInfo`            | Reads password from native OS keychain in Rust & logs in                  |
| `clear_saved_profile`     | none                                    | `()`                    | Deletes credential entry from OS keychain & removes `profile.json`        |
| `fetch_dashboard_state`   | none                                    | `DashboardState`        | Batched refresh (`info`, `status`, `devices`, `wifi`, `parentalControls`) |
| `update_wifi_network`     | `WifiUpdatePayload`                     | `()`                    | Validates SSID/passphrase, applies encrypted write via adapter            |
| `get_parental_controls`   | none                                    | `ParentalControlRule[]` | Lists MAC-based parental control / internet blocking rules                |
| `save_parental_control`   | `ParentalControlPayload`                | `()`                    | Validates MAC/name/schedule & creates or updates router rule              |
| `delete_parental_control` | `{ id }`                                | `()`                    | Rejects blank ID & deletes router rule by instance ID                     |
| `reboot_router`           | none                                    | `()`                    | Sends reboot command & clears session (graceful error on standard admin)  |

### Session Expiry & Auto-Relogin

ZTE F670L web sessions time out after ~5 minutes of inactivity. Whenever a `menuData` call detects `<IF_ERRORSTR>SessionTimeout</IF_ERRORSTR>`, the Rust adapter transparently re-authenticates once using the active in-memory session credentials and retries the request before surfacing an error to the UI.

---

## 5. Project Structure

```text
zeddeck/
├── .github/workflows/ci.yml        # Frontend + Windows/macOS/Linux Rust CI matrix
├── AGENTS.md
├── README.md
├── CONTRIBUTING.md
├── package.json
├── vite.config.ts
├── tsconfig.json
├── components.json
├── docs/                           # Architecture, protocol, security, MVP & roadmap specs
├── src/
│   ├── main.tsx
│   ├── index.css                   # Ordered CSS entry importing src/styles/*
│   ├── App.tsx
│   ├── styles/
│   │   ├── tokens.css              # @theme inline + Carbon/Slate & band tokens
│   │   ├── base.css                # Base reset, selection, reduced-motion
│   │   └── scrollbars.css          # Dark-first desktop scrollbars
│   ├── types/
│   │   └── router.ts               # Mirror of Rust IPC structs
│   ├── hooks/                      # Debounce, clipboard, visibility-aware polling
│   ├── lib/
│   │   ├── utils.ts                # shadcn cn() helper
│   │   ├── tauri-api.ts            # Typed wrappers around invoke()
│   │   ├── validators.ts           # Gateway IP, SSID, passphrase, MAC & schedule validation
│   │   ├── platform.ts             # Cross-platform OS & keychain label detection
│   │   ├── device-display.ts       # Shared band & Wi-Fi display metadata
│   │   └── device-labels.ts        # Local custom device nicknames (MAC -> label)
│   ├── stores/
│   │   └── router-store.ts         # Cross-feature Zustand session & dashboard state
│   ├── components/
│   │   ├── ui/                     # shadcn/ui (Radix) primitives ONLY
│   │   └── layout/                 # AppShell, Sidebar, TopBar, StatusPill
│   └── features/
│       ├── connect/                # ConnectForm, saved-profile banner (OS-aware keychain)
│       ├── overview/               # Summary metric cards, router health & quick actions
│       ├── devices/                # Device table, band filters, nicknames & quick Block/Unblock
│       ├── wifi/                   # 2.4G / 5G SSID & password cards + redacted diff dialog
│       ├── parental/               # Access Control (MAC blocking rules, schedule & dialogs)
│       └── system/                 # Router info, reboot dialog, OS keychain management
└── src-tauri/
    ├── Cargo.toml                  # Target-specific keyring deps + pure-Rust ZTE crypto
    ├── tauri.conf.json
    └── src/
        ├── main.rs
        ├── lib.rs                  # Tauri Builder, command registration & exit logout hook
        ├── state.rs                # Managed AppState & non-sensitive profile.json store
        ├── error.rs                # Typed RouterError enum
        ├── models.rs               # Normalized serde structs (redacted Debug)
        ├── security.rs             # RFC1918 validator, OS keyring wrapper, Wi-Fi & MAC guards
        ├── commands.rs             # 11 #[tauri::command] handlers
        └── adapters/
            ├── mod.rs              # RouterAdapter trait
            └── zte_f670l/
                ├── mod.rs          # ZteF670lAdapter (menuView priming, retry, write flows)
                ├── auth.rs         # login_token, SHA-256, _sessionTOKEN, logout
                ├── crypto.rs       # AES-256-CBC, RSA-2048 PKCS#1 v1.5, Check header
                ├── xml.rs          # quick-xml parsers + unit tests
                └── fixtures/       # Anonymized XML test fixtures (incl. parent_control.xml)
```
