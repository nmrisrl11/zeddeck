# ZEDDECK — System Architecture

> Technical architecture, Tauri v2 IPC boundary, Rust `RouterAdapter` abstraction, folder structure, and session lifecycle for **ZedDeck**.

---

## 1. Tech Stack

- **Desktop Runtime & Backend:** Tauri v2 (`2.13.x`), Rust (`edition = "2024"`, `rustc 1.100+`)
- **Frontend:** React 19 (`19.3.x`), Vite 8 (`8.4.x`), TypeScript 6 (`6.0.x`), `pnpm`
- **Styling & UI:** Tailwind CSS v4 (`@tailwindcss/vite`), `shadcn/ui` (`new-york` / Radix UI `radix-ui`), `lucide-react`
- **Planned Rust Crates (`src-tauri/Cargo.toml`):**
  - `reqwest` (with `cookies`, `rustls-tls`) — local HTTPS client with cookie jar & LAN self-signed TLS support
  - `quick-xml` — fast, zero-bloat XML parsing for ZTE `menuData` responses
  - `sha2` + `hex` — SHA-256 challenge-response password hashing (`sha256(password + login_token)`)
  - `keyring` — native OS credential storage (Windows Credential Manager)
  - `tokio` — async runtime for non-blocking Tauri commands
  - `thiserror` — structured, typed Rust errors serialized cleanly to the frontend
  - `regex` (or lightweight string extraction) — parsing `_sessionTOKEN` from router HTML/XML

---

## 2. High-Level Architecture

ZedDeck uses a strict **local two-layer architecture** with zero external servers:

```text
┌──────────────────────────────────────────────────────────────┐
│  React 19 + shadcn/ui Frontend (WebView)                     │
│  - Connect Screen, Overview, Devices, Wi-Fi, System          │
│  - Calls typed Tauri IPC commands via invoke()               │
│  - Holds UI state + local device nicknames (non-sensitive)   │
└────────────────────────────┬─────────────────────────────────┘
                             │  Tauri IPC (JSON over invoke)
┌────────────────────────────▼─────────────────────────────────┐
│  Rust Core (src-tauri/)                                      │
│  - Managed AppState (Arc<Mutex<SessionState>>)               │
│  - Keychain Service (Windows Credential Manager via keyring) │
│  - RouterAdapter Trait (adapters/mod.rs)                     │
│      └── ZteF670lAdapter (adapters/zte_f670l/)               │
│           - LAN-scoped reqwest client (cookie jar + TLS)     │
│           - login_token + SHA-256 + _sessionTOKEN auth       │
│           - XML parser -> normalized domain structs          │
└────────────────────────────┬─────────────────────────────────┘
                             │  Local LAN HTTPS (192.168.1.1)
┌────────────────────────────▼─────────────────────────────────┐
│  PLDT ZTE F670L Router (Local Gateway)                       │
└──────────────────────────────────────────────────────────────┘
```

---

## 3. `RouterAdapter` Trait Contract

To keep ZedDeck extensible for other ZTE models (F660, F680, F6600P) or ISP routers later without touching the React UI, all router operations go through a normalized Rust trait:

```rust
pub trait RouterAdapter: Send + Sync {
    async fn login(&self, gateway: &str, username: &str, password: &str) -> Result<RouterInfo, RouterError>;
    async fn logout(&self) -> Result<(), RouterError>;
    async fn get_status(&self) -> Result<RouterStatus, RouterError>;
    async fn get_connected_devices(&self) -> Result<Vec<ConnectedDevice>, RouterError>;
    async fn get_wifi_networks(&self) -> Result<Vec<WifiNetwork>, RouterError>;
    async fn update_wifi_network(&self, payload: WifiUpdatePayload) -> Result<(), RouterError>;
    async fn reboot(&self) -> Result<(), RouterError>;
}
```

### Normalized Domain Models (Rust ↔ TypeScript)

- `RouterInfo`: `model`, `gatewayUrl`, `firmwareVersion?`, `serialNumber?`
- `RouterStatus`: `connected`, `uptimeSeconds?`, `wifi24gCount`, `wifi5gCount`, `lanCount`, `totalDevices`, `lastSyncedAt`
- `ConnectedDevice`: `id` (MAC), `hostname`, `ipAddress`, `macAddress`, `interface` (`"wifi_24g" | "wifi_5g" | "lan"`), `ssidIndex?`, `active`, `signalStrength?`
- `WifiNetwork`: `id` (`instNum` / SSID slot), `band` (`"2.4G" | "5G"`), `ssid`, `enabled`, `securityMode`, `password?`, `hidden`
- `WifiUpdatePayload`: `id`, `ssid`, `password`, `enabled`, `hidden`

---

## 4. Tauri IPC Command Surface (`src-tauri/src/commands/`)

| Command                 | Arguments                               | Returns                     | Notes                                             |
| :---------------------- | :-------------------------------------- | :-------------------------- | :------------------------------------------------ |
| `connect_router`        | `{ gateway, username, password, save }` | `RouterInfo`                | Validates RFC1918 IP, logs in, saves to keyring   |
| `disconnect_router`     | none                                    | `()`                        | Logs out session & clears in-memory state         |
| `get_saved_profile`     | none                                    | `SavedProfile \| null`      | Returns gateway + username + `hasSavedPassword`   |
| `connect_saved_router`  | none                                    | `RouterInfo`                | Reads password from OS keychain in Rust & logs in |
| `clear_saved_profile`   | none                                    | `()`                        | Deletes credential entry from OS keychain         |
| `fetch_dashboard_state` | none                                    | `{ status, devices, wifi }` | Single batched refresh with auto-relogin retry    |
| `update_wifi_network`   | `WifiUpdatePayload`                     | `()`                        | Validates passphrase & applies router update      |
| `reboot_router`         | none                                    | `()`                        | Sends reboot command & clears session             |

### Session Expiry & Auto-Relogin

ZTE F670L web sessions time out after ~5–10 minutes of inactivity. Whenever a `menuData` call detects a login redirect / expired session, the Rust backend transparently re-authenticates once using the active in-memory session credentials (or OS keychain) and retries the request before surfacing an error to the UI.

---

## 5. Target Project Structure

```text
zeddeck/
├── AGENTS.md
├── README.md
├── package.json
├── vite.config.ts
├── tsconfig.json
├── components.json
├── docs/
│   ├── architecture.md
│   ├── brand.md
│   ├── design-system.md
│   ├── handoff.md
│   ├── implementation-plan.md
│   ├── mvp.md
│   ├── references.md
│   ├── roadmap.md
│   ├── security.md
│   ├── zte-protocol.md
│   └── TODO.local.md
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
│   ├── hooks/
│   │   ├── use-debounced-value.ts  # Debounced search & input helper
│   │   └── use-copy-to-clipboard.ts
│   ├── lib/
│   │   ├── utils.ts                # shadcn cn() helper
│   │   ├── tauri-api.ts            # Typed wrappers around invoke()
│   │   ├── validators.ts           # Gateway IP, SSID, WPA2/WPA3 validation
│   │   └── device-labels.ts        # Local custom device nicknames (MAC -> label)
│   ├── stores/                     # Lightweight Zustand state (when shared across features)
│   ├── components/
│   │   ├── ui/                     # shadcn/ui (Radix) primitives ONLY
│   │   └── layout/                 # AppShell, Sidebar, TopBar, StatusPill
│   └── features/
│       ├── connect/                # ConnectForm (gateway, login, keychain toggle)
│       ├── overview/               # Summary metric cards & quick actions
│       ├── devices/                # Device table, band filters, nickname editor
│       ├── wifi/                   # 2.4G / 5G SSID & password cards + confirm modal
│       └── system/                 # Router info, reboot dialog, keychain management
└── src-tauri/
    ├── Cargo.toml
    ├── tauri.conf.json
    └── src/
        ├── main.rs
        ├── lib.rs                  # Tauri Builder + command registration
        ├── error.rs                # Typed RouterError enum
        ├── models.rs               # Normalized serde structs
        ├── security.rs             # RFC1918 validator + keyring wrapper
        ├── commands.rs             # #[tauri::command] handlers
        └── adapters/
            ├── mod.rs              # RouterAdapter trait
            └── zte_f670l/
                ├── mod.rs          # ZteF670lAdapter implementation
                ├── auth.rs         # login_token, SHA-256, _sessionTOKEN
                └── xml.rs          # quick-xml parsers + unit tests with fixtures
```
