import type { ProjectLinkTarget } from "@/types/router";

export interface AppProjectLink {
	readonly target: ProjectLinkTarget;
	readonly url: string;
	readonly label: string;
	readonly inlineLabel?: string;
}

/**
 * Centralized application identity, compatibility metadata, connection defaults,
 * and allowlisted project links for ZedDeck.
 *
 * External link clicks in the Tauri desktop shell are still routed strictly
 * through the Rust `open_project_link` allowlist command (`src-tauri/src/commands.rs`).
 */
export const APP_CONFIG = {
	name: "ZedDeck",
	slug: "zeddeck",
	identifier: "com.zeddeck.desktop",
	tagline: "Your router, without the 2008 web panel.",
	subtitle: "Local Router Control Deck",
	description:
		"Inspect connected devices, configure Wi-Fi networks, and manage access rules directly over your local network.",
	compatibility: {
		defaultModel: "ZTE F670L",
		supportedFamily: "ZTE F670L & V9+",
		networkScope: "RFC1918 LAN",
		localOnlyLabel: "100% Local",
		localLanSummary: "100% Local LAN · Direct HTTP/HTTPS to gateway",
		disclaimer:
			"Open-source local tool for ZTE F670L & V9+ ISP routers. Not affiliated with ZTE Corporation or PLDT.",
	},
	defaults: {
		gatewayUrl: "https://192.168.1.1",
		gatewayHost: "192.168.1.1",
		username: "admin",
	},
	desktop: {
		autoRefreshIntervalMs: 15_000,
		autoRefreshSeconds: 15,
	},
	links: {
		github: {
			target: "github",
			url: "https://github.com/nmrisrl11/zeddeck",
			label: "Open Source",
			inlineLabel: "Open source on GitHub",
		},
		support: {
			target: "support",
			url: "https://buymeacoffee.com/nmrisrl11",
			label: "Buy me a coffee",
		},
	} satisfies Record<ProjectLinkTarget, AppProjectLink>,
} as const;

export const PROJECT_LINK_URLS: Readonly<Record<ProjectLinkTarget, string>> = {
	github: APP_CONFIG.links.github.url,
	support: APP_CONFIG.links.support.url,
};
