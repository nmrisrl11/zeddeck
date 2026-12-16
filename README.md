# ZedDeck

A lightweight, local-first desktop control center for **ZTE F670L** (PLDT) routers—built with **Tauri v2**, **React**, **Vite**, **TypeScript**, **Tailwind CSS v4**, and **shadcn/ui (Radix UI)**.

No cloud, no external server: ZedDeck talks directly to your router at `https://192.168.1.1` over your local network.

## Planned Features

- **Connected Devices:** View active Wi-Fi (2.4G / 5G) and LAN devices with IP, MAC, and hostname
- **Wi-Fi Management:** View and update SSIDs and Wi-Fi passwords
- **Quick Controls:** Router status, uptime, and one-click reboot
- **Local Credential Storage:** Securely store router credentials in the OS keychain

## Tech Stack

- **Desktop Runtime:** Tauri v2 (Rust)
- **Frontend:** React 19, Vite, TypeScript
- **UI & Styling:** Tailwind CSS v4, shadcn/ui, Radix UI, Lucide Icons

## Prerequisites

- [Node.js](https://nodejs.org/) & [pnpm](https://pnpm.io/)
- [Rust](https://www.rust-lang.org/tools/install)
- Windows: [Microsoft C++ Build Tools](https://visualstudio.microsoft.com/visual-cpp-build-tools/) (Desktop development with C++)

## Development

```bash
pnpm install
pnpm tauri dev
```

## License

MIT
