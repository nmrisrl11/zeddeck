# Contributing to ZedDeck

Thank you for your interest in contributing to **ZedDeck**! Whether you're adding support for another ZTE/ISP router adapter, fixing a protocol quirk, or refining the desktop UI, please follow these guidelines.

---

## Non-Negotiable Security & Privacy Invariants

Every pull request must preserve ZedDeck's core guarantees (see [docs/security.md](docs/security.md)):

1. **100% Local-Only & Zero Telemetry:** No external servers, analytics, crash uploads, or outbound router control requests. All router HTTP calls run strictly from the Rust backend (`src-tauri/`).
2. **OS Keychain Only for Passwords:** Saved router passwords must use the host OS native credential store via Cargo target-specific `keyring` features (**Windows Credential Manager**, **macOS Keychain**, or **Linux Secret Service**). Never store passwords in `localStorage`, plaintext JSON, `.env`, or app config files, and never return saved passwords to the WebView.
3. **Zero Secret Logging:** Never log or serialize `Password`, `NewPassword`, `KeyPassphrase`, `login_token`, `_sessionTOKEN`, `_sessionTmpToken`, `encode`, or `SID`/`Set-Cookie` headers in Rust logs, `Debug` output, or UI error messages.
4. **RFC1918 LAN-Only TLS & Proxy Scoping:** Self-signed router certificates may only be accepted after strict RFC1918 private-IPv4 (or loopback) validation, with system/env HTTP proxies (`.no_proxy()`) and off-LAN redirects disabled, under the strict local-only Tauri v2 CSP.
5. **Dual Validation & Anonymized Fixtures:** Validate Wi-Fi and MAC/parental-control mutations on both frontend and Rust, and never commit real MAC addresses, serial numbers, passwords, or session tokens in XML fixtures or docs.

---

## Development Setup

### Prerequisites

- **Node.js** `24+`, **pnpm** `12+`, and **Rust** (`edition = "2024"`)
- **Windows:** [Microsoft C++ Build Tools](https://visualstudio.microsoft.com/visual-cpp-build-tools/) (_Desktop development with C++_) and WebView2
- **macOS:** Xcode Command Line Tools (`xcode-select --install`)
- **Linux (Debian/Ubuntu):** Tauri & Secret Service dev libraries:
  ```bash
  sudo apt-get install -y build-essential libgtk-3-dev libwebkit2gtk-4.1-dev \
    libayatana-appindicator3-dev librsvg2-dev libssl-dev libsecret-1-dev libxdo-dev pkg-config
  ```

### Run Locally

```bash
pnpm install
pnpm tauri dev
```

On Windows PowerShell (if `.ps1` execution policy is restricted), use `pnpm.cmd` and `npx.cmd`.

### Offline UI Development (Dev Simulator)

When running `pnpm dev` (browser) or `pnpm tauri dev` (desktop), `src/main.tsx` lazily mounts a dev-only **Dev Simulator** (`src/dev/`, organized into `ipc/`, `scenarios/`, `actions/`, `ui/`, and `__tests__/`). It mocks all 61 Tauri IPC commands in memory (including `adminpldt` vs. `admin` privilege modes) across 4 unified tabs—**Session** (privilege toggle, connect presets, Quick Navigation & Tools with full sub-tab jumps & `Open Global Search`, Console Theme), **Alerts** (Notification Center triggers across Network & Security / Device Activity / App & Sync, Synthetic Sound Preview for `Info`/`Warning`/`Critical`/`Restored`, Break-UI worst-case stress seed, mutation fault injection, Native OS Toast test), **Telemetry** (sparklines, PON optical, devices, Wi-Fi/RF, DHCP, Port Forwarding, URL Filter, Firewall/DMZ/UPnP/DDNS), and **System** (updater, local & router diagnostics, router syslog, OS notification permission presets, desktop & notification preference overrides)—so you can test every view without a live ZTE F670L router:

- **Strict Live vs. Demo Separation:** While connected to (or connecting to) a **real live router**, the Dev Simulator is completely hidden and disabled (the floating bottom-right `DEV` pill is unmounted, any open drawer auto-closes, and `Ctrl+Shift+D` is ignored). On the disconnected Connect screen, the bottom-right `DEV` pill (`right-4 bottom-12`, clearing the TopBar and footer; `Ctrl+Shift+D`, hidden under WebDriver/Playwright) lets you enter an unmistakable **`DEMO` sandbox session** (amber `DEMO` pill + `"Demo Session — Sandbox"` header banner with 1-click **Exit Demo**).
- **Zero Data Leak (`src/lib/storage-scope.ts`):** Entering Demo Session switches scoped storage (`notifications`, `notificationPrefs`, `deviceEvents`, `deviceLabels`, `knownMacs`, and `PREF_*`) to an ephemeral in-memory `Map` so real `window.localStorage` is never touched. Exiting Demo Session (or clicking **Disconnect**) wipes the demo map, restores real IPC, switches back to `"live"` scope, and rehydrates live state cleanly.
- **Zero Production Footprint:** The entire `src/dev/` module is gated behind `import.meta.env.DEV` and stripped from production builds.

### Git Hooks (Lefthook)

Running `pnpm install` automatically installs Git hooks from [`lefthook.yml`](lefthook.yml) via the `prepare` script:

- **`pre-commit` (parallel on staged files):** `oxlint --deny-warnings`, `tailwind-lint`, `oxfmt --check`, and `cargo fmt --check` (when `src-tauri/**/*.rs` changes).
- **`pre-push` (parallel):** `pnpm typecheck`, `pnpm test`, `cargo test`, and `cargo clippy --all-targets -- -D warnings`.

To bypass hooks for a single Git command (for example, a WIP commit), prefix with `LEFTHOOK=0`:

```bash
LEFTHOOK=0 git commit -m "chore: wip"
```

---

## Adding a New Router Adapter & Submitting Sanitized Captures

ZedDeck stays focused on **local ISP Fiber / GPON routers** and isolates all model-specific endpoints and parsers behind the `RouterAdapter` trait in `src-tauri/src/adapters/mod.rs` (see [docs/multi-router-v1.2.md](docs/multi-router-v1.2.md) for the `v1.2` scope, 3-family cap, and `RouterCapabilities` contract). Optional capabilities provide default `UnsupportedPrivilege` implementations so new adapters can start lean.

> **Policy:** No adapter ships without anonymized protocol fixtures and passing Rust unit tests. Never submit Telnet/SSH unlock exploits, factory-mode (`webFac`) tools, or `config.bin` patching workflows.

### Implementing an Adapter

1. Create a new module under `src-tauri/src/adapters/<vendor_family>/`.
2. Implement `RouterAdapter` returning the normalized models in `src-tauri/src/models.rs`.
3. Add anonymized fixture-driven unit tests (`cargo test`) covering login, status, devices, Wi-Fi, and error states.
4. Keep React components (`src/`) strictly router-agnostic.

### Submitting Sanitized Browser Captures (No Rust Required)

Help unlock non-PLDT **ZTE `V9+` Lua/XML** (`F670L`/`F670`/`F680`/`F6600P`), **Huawei (`HG8145V5`/`EG8145V5`)**, or **FiberHome (`HG6245D`/`AN5506`)** support by sharing redacted captures in a GitHub Issue:

1. Open your router's local web panel (`http://` or `https://` LAN gateway) with browser **DevTools → Network** open (**Preserve log** enabled).
2. Record the request URLs, HTTP methods, request form/JSON keys (not values), and raw response bodies for:
   - Login portal page + login request/response (note whether a custom login path is used)
   - Device info / status / WAN / PON optical page
   - Connected clients (Wi-Fi + LAN) and DHCP leases
   - Wi-Fi SSID settings (read-only capture is fine)
3. **Mandatory Redaction Checklist (Before Uploading Anything):**
   - Replace **all** passwords, Wi-Fi keys, DDNS passwords, PPPoE credentials, `login_token`, `_sessionTOKEN`, CSRF tokens, and `Cookie` / `Set-Cookie` (`SID`) headers with placeholders (`REDACTED`).
   - Replace real **MAC addresses** with documentation MACs (`AA:BB:CC:DD:EE:01`, etc.), real **serial numbers** with `ZTEG00000001`, real **public WAN IPv4/IPv6 addresses** with `198.51.100.10` / `2001:db8::1`, and personal **SSIDs / hostnames** with generic names (`Home-WiFi-5G`, `Device-1`).
   - Never attach raw `.har` files or `config.bin` backups directly without stripping secrets first.

---

## Verification Gate (Required Before Opening a PR)

GitHub Actions CI (`.github/workflows/ci.yml`) runs 5 parallel cached job groups (`frontend-quality`, `frontend-unit`, `frontend-build`, `frontend-e2e` on Ubuntu, and `rust-core` across `windows-latest`, `macos-latest`, and `ubuntu-latest`) with pnpm store, Playwright Chromium, and Cargo (`swatinem/rust-cache`) caching, aggregated by the `ci-pass` gate job.

Run all checks locally with **0 errors and 0 warnings** (for Playwright E2E, install Chromium once with `pnpm exec playwright install chromium`):

```bash
# Frontend quality, build & tests
pnpm typecheck
pnpm lint:all
pnpm format:check
pnpm test
pnpm test:coverage
pnpm test:e2e
pnpm build

# Backend (from src-tauri/)
cd src-tauri
cargo fmt --check
cargo check
cargo test
cargo clippy --all-targets -- -D warnings
```

---

## Release Signing, Checksums & VirusTotal Verification

Official GitHub Releases built by `.github/workflows/release.yml` package branded Windows WiX `.msi` and NSIS `.exe` installers (`src-tauri/icons/windows/*.bmp`), macOS `.dmg` + signed `.app.tar.gz` updater bundles (`--bundles dmg,app`), and Linux `.deb`/`.AppImage` bundles, signing updater artifacts and publishing `latest.json` across all three operating systems using Tauri's minisign updater keys stored exclusively in GitHub Actions secrets (`TAURI_SIGNING_PRIVATE_KEY`, optional `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`, and `ZEDDECK_UPDATER_PUBKEY`). Local/unsigned builds omit those secrets and remain cleanly unconfigured with zero update network requests.

After all platform builds finish, the `finalize-release` job automatically computes and uploads `SHA256SUMS.txt` for all release installers, updates the draft release notes idempotently with checksum verification commands, and—when the optional `VIRUSTOTAL_API_KEY` repository secret is configured—scans installer binaries via VirusTotal v3 (free-tier rate-limit paced, gracefully degrading on transient API errors) and publishes scan permalinks in the release notes and job summary.

For keypair generation commands, encrypted backup rules, proactive bridge-release rotation, emergency loss recovery, and `VIRUSTOTAL_API_KEY` secret configuration, see [docs/security.md — Section 5.1 (Minisign Updater Key Setup, Backup & Rotation)](docs/security.md#51-minisign-updater-key-setup-backup--rotation).

---

## Commit & Pull Request Style

- Use [Conventional Commits](https://www.conventionalcommits.org/) (`feat(scope): ...`, `fix(scope): ...`, `docs: ...`, `chore(scope): ...`).
- Keep PRs focused, apply DRY and SRP, and update relevant docs under `docs/` when changing protocol behavior, architecture, or UI flows.
- Respect trademark hygiene: keep vendor/ISP names (`ZTE`, `PLDT`, etc.) strictly in descriptive compatibility notes, never in brand identifiers.
