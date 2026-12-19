# ZEDDECK — v1.2 Multi-ISP & Multi-Router Adapter Blueprint

> Focused engineering specification for **ZedDeck `v1.2.x`**: generalizing the ZTE Lua/XML (`V9+`) adapter across ISPs & sibling models, introducing `RouterCapabilities` + gateway auto-detection, and establishing a fixture-verified onboarding pipeline for Huawei and FiberHome GPON ONTs.
>
> **Status:** `v1.2.0` foundation & multi-ISP ZTE Lua/XML (`V9+`) **implemented locally** (pending user review, pre-release screenshot refresh, version bump, and `v1.2.0` tag); `v1.2.x` Huawei & FiberHome adapters remain capture-gated.

---

## 1. Scope & Limitation Policy

To prevent maintenance sprawl and untested/fragile router support, `v1.2.x` enforces three hard boundaries:

1. **ISP Fiber / GPON Focus Only:** ZedDeck targets local ISP GPON ONTs whose legacy web panels lack a clean desktop UX. Consumer/mesh routers (TP-Link, OpenWrt, MikroTik, ASUS, Xiaomi) and cloud-locked mesh systems (eero, Google Nest WiFi) remain out of scope.
2. **Hard 3-Family Cap for `v1.2.x`:**
   - **Family 1 (`v1.2.0` — Immediate):** **ZTE Lua/XML (`V9+`)** — `F670L` (PLDT + Converge, Globe, IndiHome, generic ISP builds) and sibling `V9+` Lua models (`F670`, `F680`, `F6600P`, `F6605P`).
   - **Family 2 (`v1.2.x` — Capture-Gated):** **Huawei EchoLife / OptiXstar** — `HG8145V5` / `EG8145V5`.
   - **Family 3 (`v1.2.x` — Capture-Gated):** **FiberHome GPON** — `HG6245D` / `AN5506`.
3. **Fixture-Verified Only (No Blind Shipping):** No router adapter ships without anonymized HTTP/XML/HTML/JSON fixtures and passing Rust unit tests.
4. **Safety Boundary Preserved:** Never add `config.bin` patching/restore, Telnet/SSH unlock exploits (`webFac` / factory mode), firmware flashing, factory reset, or ISP WAN/PON/TR-069 mutations (see [docs/roadmap.md](roadmap.md)).

---

## 2. Gateway Auto-Detection & Adapter Registry

Replace the single hardcoded `ZteF670lAdapter` construction in `src-tauri/src/commands.rs` with an adapter registry under `src-tauri/src/adapters/`:

- **Registry (`adapters/registry.rs`):** Holds registered adapter descriptors (`id`, `displayName`, `vendor`, `supportedModels`) and a lightweight `probe_gateway(client, base_url)` entry point.
- **Non-Destructive Fingerprinting (`probe_gateway`):**
  - Strictly uses the validated RFC1918 + `.no_proxy()` + `redirect::Policy::none()` `reqwest::Client`.
  - Performs bounded read-only `GET` probes (e.g., `/` HTML shell + `/?_type=loginData&_tag=login_entry` for ZTE Lua/XML) to detect the adapter family without sending credentials.
  - Returns an explicit `AdapterId` (e.g., `"zte_lua_v9"`, future `"huawei_hg8145v5"`, `"fiberhome_hg6245d"`) or a clear, actionable `UnsupportedRouter` error if the local gateway is not a supported family.
- **Explicit Adapter Override (Optional):** Saved profiles store the detected `adapterId` so reconnects skip probing unless the gateway changes or the user overrides it.

---

## 3. 3-Layer Login Portal Path Handling

Other ISPs rarely use `/PLDTadminLogin` — most ZTE ISPs log in at `/` even for superadmin accounts (`telecomadmin`, `admin`, `user`), while a few ISPs use custom portal paths (e.g., PLDT's `/PLDTadminLogin` or FiberHome's `/fh`).

### Resolution Order

1. **Explicit User Override (`loginPath`):** If the user sets an optional custom path in Connect (**Advanced → Login Portal Path**, persisted per profile in `profiles.json`), prime that exact path and send it as `Referer`.
2. **Data-Driven ISP Portal Table:** Replace the hardcoded `PLDT_SUPERADMIN_USERNAME` branch in `src-tauri/src/adapters/zte_f670l/auth.rs` with a small declarative table per adapter (e.g., `adminpldt` → `/PLDTadminLogin`). If a table-guessed portal returns HTTP `404` and the user did not explicitly override it, fall back cleanly to `/` rather than hard-failing on non-PLDT routers.
3. **Root Default (`/`):** All standard and non-PLDT superadmin usernames default directly to `/`.

### Security Validation (`src-tauri/src/security.rs` & `src/lib/validators.ts`)

- Keep `validate_gateway_url` strictly root-only (`https://192.168.1.1` / `http://192.168.1.1`, RFC1918 + `127.0.0.1` only).
- Add a dedicated `validate_login_path(input: Option<&str>) -> Result<Option<String>, RouterError>`:
  - Empty / whitespace / `"/"` normalizes to `None` (root).
  - Non-empty values must start with `/`, contain only `[A-Za-z0-9/_-]`, forbid `..`, `//`, `?`, `#`, whitespace, and control characters, and cap length at `64` chars.
  - Always joined strictly against the already-validated RFC1918 gateway origin.
  - Never logged alongside credentials; stored as non-sensitive metadata in `profiles.json` (`SavedRouterProfile.loginPath`).

---

## 4. `RouterCapabilities` Contract (Rust ↔ React)

Different router families and ISP firmware builds expose different subsets of controls. Instead of coupling UI visibility to ZTE-specific privilege assumptions, every adapter returns a normalized `RouterCapabilities` struct on connect (and inside `DashboardState` / `RouterInfo`):

```ts
export interface RouterCapabilities {
	adapterId: string; // e.g. "zte_lua_v9"
	adapterLabel: string; // e.g. "ZTE Lua/XML (V9+)"
	ponOptical: boolean;
	dhcpStaticLeases: boolean;
	wifiNetworks: boolean;
	wifiRadioAdvanced: boolean;
	wifiManualRf: boolean;
	wifiNearbyScan: boolean;
	wlanMacFilter: boolean;
	scheduledBlocking: boolean;
	portForwarding: boolean;
	urlFilter: boolean;
	routerSecurity: boolean; // Firewall, Anti-DoS, DMZ, UPnP
	ddns: boolean;
	routerDiagnostics: boolean; // Router-side Ping / Traceroute
	routerLogs: boolean;
	adminPasswordChange: boolean;
	reboot: boolean;
}
```

### UI Gating Rules (Distinct From Account Privilege)

- **Capability `false` (Adapter/Firmware Unsupported):** Render a calm, borderless `<Alert variant="caution">` (`role="note"`) stating _"Not supported on this router model or ISP firmware"_ and disable/hide incompatible mutation controls—keeping Global Search and navigation stable.
- **Capability `true` + `UnsupportedPrivilege` error (Account Role):** Keep existing calm privilege notices (e.g., _"Requires a superadmin router account"_ — phrased router-agnostically instead of assuming `adminpldt` when on a non-PLDT ISP).
- **Local-only features** (Local Host Diagnostics, Wake-on-LAN, Device Nicknames, Activity Log, Local Backup, Global Search, Notification Center) remain available on every adapter.

---

## 5. Generalizing ZTE Lua/XML (`V9+`) Across ISPs

Evolution path for `src-tauri/src/adapters/zte_f670l/` → shared ZTE Lua/XML (`V9+`) adapter while keeping PLDT F670L **100% backward-compatible**:

1. **Protocol & Scheme Flexibility:** Support both `https://` and `http://` RFC1918 gateways (some non-PLDT ZTE builds serve plain HTTP on LAN) without breaking existing `https://192.168.1.1` defaults.
2. **Crypto Capability Detection:** Detect whether the firmware expects `getEncode`/`setEncode` AES-256-CBC + RSA-2048 encryption or plaintext fields (based on presence of `getEncode` / `encryptKey` parameters in the fetched `menuView` JS/XML) instead of assuming every ISP build uses identical encryption.
3. **Resilient `_tag` Feature Probing:** If an ISP firmware omits or denies an optional `_tag` (e.g., `ponopticalinfo`, `ddns`, `logMgr`), mark the corresponding capability unavailable or return `UnsupportedFeature` cleanly rather than aborting dashboard refresh.
4. **ISP-Agnostic Copy:** Replace PLDT-only UI strings in shared views (e.g., _"Router (F670L)"_ → dynamic router model or _"Router"_, and _"adminpldt"_ privilege hints → dynamic adapter/account guidance) while preserving PLDT-specific hints when connected to a PLDT F670L.

---

## 6. Phased Rollout Plan

1. **Step 1 — Core Contracts & Validation (Implemented):** Added `RouterCapabilities`, `validate_login_path` / `validateLoginPath`, optional `loginPath` / `adapterId` on `ConnectRouterPayload` & `SavedRouterProfile`, `RouterError::UnsupportedRouter` / `UnsupportedFeature`, and `adapters/registry.rs` (`probe_gateway`, `create_adapter`).
2. **Step 2 — Generalize ZTE Lua/XML (`V9+`) Adapter (Implemented):** Replaced hardcoded PLDT login/crypto/menu assumptions with 3-layer login portal resolution (explicit `loginPath` → data-driven ISP table with `404` fallback → `/`), HTTP/HTTPS tolerance, shell `commConf`/RSA auto-detection (preserving PLDT encrypted defaults), and graceful `_tag` `404` → `UnsupportedFeature` degradation while keeping all 29 existing PLDT fixtures green.
3. **Step 3 — Frontend & Dev Simulator (Implemented):** Added collapsed **Advanced → Login Portal Path** on Connect and System Saved Profiles, wired `RouterCapabilities` gating (`<UnsupportedCapabilityAlert>` + runtime `unsupportedFeature` capability propagation + capability-aware Global Search) and ISP-agnostic labels across all views, and added `PLDT F670L` / `Generic F6600P` / `Restricted ISP` + `UnsupportedRouter` presets to `src/dev/`.
4. **Step 4 — Capture-Gated Vendor Adapters (`v1.2.x` — Planned):** Use the sanitized capture workflow in [CONTRIBUTING.md](../CONTRIBUTING.md) to build and fixture-test **Huawei (`HG8145V5`/`EG8145V5`)** and **FiberHome (`HG6245D`/`AN5506`)** adapters behind the exact same registry.
