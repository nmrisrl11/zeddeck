/**
 * Pure TypeScript, zero-React single source of truth for ZedDeck Global Search
 * and typed deep-link navigation targets.
 *
 * Sub-tab union types mirror the exact Radix `<Tabs>` values in:
 * - `src/features/devices/devices-view.tsx`
 * - `src/features/wifi/wifi-view.tsx`
 * - `src/features/parental/parental-view.tsx`
 * - `src/features/system/system-view.tsx`
 */

import { getDeviceLabel, normalizeMac } from "@/lib/device-labels";
import type { RouterCapabilityKey } from "@/lib/router-capabilities";
import type {
	ConnectedDevice,
	DeviceInterface,
	RouterCapabilities,
	WifiNetwork,
} from "@/types/router";

export type NavView = "overview" | "devices" | "wifi" | "parental" | "system";
export type DevicesSubTab = "connected" | "dhcp";
export type WifiSubTab = "networks" | "advanced" | "scanner";
export type ParentalSubTab =
	| "wlan-mac"
	| "scheduled"
	| "port-forwarding"
	| "url-filter"
	| "security-upnp";
export type SystemSubTab = "general" | "diagnostics" | "logs" | "updates-backup";

export type NavigationTarget =
	| { readonly view: "overview" }
	| {
			readonly view: "devices";
			readonly tab?: DevicesSubTab;
			readonly deviceMac?: string;
			readonly bandFilter?: "all" | DeviceInterface;
	  }
	| { readonly view: "wifi"; readonly tab?: WifiSubTab }
	| { readonly view: "parental"; readonly tab?: ParentalSubTab }
	| { readonly view: "system"; readonly tab?: SystemSubTab };

export interface GlobalSearchSection {
	readonly id: string;
	readonly title: string;
	readonly description: string;
	readonly groupLabel: string;
	readonly target: NavigationTarget;
	readonly keywords: readonly string[];
	readonly requiresSuperadmin?: boolean;
	readonly requiredCapability?: RouterCapabilityKey;
	readonly requiredAnyCapabilities?: readonly RouterCapabilityKey[];
}

export type GlobalSearchActionId =
	| "refresh"
	| "toggle_theme"
	| "copy_wan_ip"
	| "open_notifications"
	| "check_updates"
	| "disconnect";

export interface GlobalSearchAction {
	readonly id: GlobalSearchActionId;
	readonly title: string;
	readonly description: string;
	readonly shortcut?: string;
	readonly keywords: readonly string[];
	readonly requiredCapability?: RouterCapabilityKey;
}

export type GlobalSearchGroupKey = "devices" | "wifi" | "sections" | "actions";

export interface GlobalSearchDeviceResult {
	readonly kind: "device";
	readonly id: string;
	readonly title: string;
	readonly subtitle: string;
	readonly badge: string;
	readonly device: ConnectedDevice;
	readonly nickname?: string;
	readonly target: Extract<NavigationTarget, { readonly view: "devices" }>;
	readonly score: number;
}

export interface GlobalSearchWifiResult {
	readonly kind: "wifi";
	readonly id: string;
	readonly title: string;
	readonly subtitle: string;
	readonly badge: string;
	readonly network: WifiNetwork;
	readonly target: Extract<NavigationTarget, { readonly view: "wifi" }>;
	readonly score: number;
}

export interface GlobalSearchSectionResult {
	readonly kind: "section";
	readonly id: string;
	readonly title: string;
	readonly subtitle: string;
	readonly badge: string;
	readonly section: GlobalSearchSection;
	readonly target: NavigationTarget;
	readonly score: number;
}

export interface GlobalSearchActionResult {
	readonly kind: "action";
	readonly id: string;
	readonly actionId: GlobalSearchActionId;
	readonly title: string;
	readonly subtitle: string;
	readonly shortcut?: string;
	readonly action: GlobalSearchAction;
	readonly score: number;
}

export type GlobalSearchResultItem =
	| GlobalSearchDeviceResult
	| GlobalSearchWifiResult
	| GlobalSearchSectionResult
	| GlobalSearchActionResult;

export interface GlobalSearchResultGroup {
	readonly key: GlobalSearchGroupKey;
	readonly label: string;
	readonly items: readonly GlobalSearchResultItem[];
}

export interface GlobalSearchContext {
	readonly devices: readonly ConnectedDevice[];
	readonly wifiNetworks: readonly WifiNetwork[];
	readonly deviceLabels?: Readonly<Record<string, string>>;
	readonly wanIp?: string | null;
	readonly capabilities?: RouterCapabilities | null;
	readonly routerModel?: string | null;
	readonly maxPerGroup?: number;
}

export const GLOBAL_SEARCH_SECTIONS: readonly GlobalSearchSection[] = [
	{
		id: "section-overview",
		title: "Overview",
		description: "Router health, CPU & memory sparklines, WAN uplink, and LAN ports",
		groupLabel: "Overview",
		target: { view: "overview" },
		keywords: [
			"dashboard",
			"home",
			"status",
			"health",
			"cpu",
			"memory",
			"ram",
			"uptime",
			"wan",
			"lan",
			"internet",
			"ip",
			"throughput",
			"traffic",
			"speed",
			"sparkline",
			"ethernet",
		],
	},
	{
		id: "section-overview-pon",
		title: "Fiber / PON Optical Signal",
		description: "Optical RX/TX power (dBm), ONT temperature, voltage, and LOS status",
		groupLabel: "Overview",
		target: { view: "overview" },
		keywords: [
			"fiber",
			"pon",
			"gpon",
			"optical",
			"ont",
			"dbm",
			"rx",
			"tx",
			"los",
			"laser",
			"signal",
			"attenuation",
			"temperature",
		],
		requiresSuperadmin: true,
		requiredCapability: "ponOptical",
	},
	{
		id: "section-devices-connected",
		title: "Connected Devices",
		description: "Active Wi-Fi & LAN clients, nicknames, Wake-on-LAN, and CSV/JSON export",
		groupLabel: "Devices",
		target: { view: "devices", tab: "connected" },
		keywords: [
			"clients",
			"hosts",
			"devices",
			"table",
			"nickname",
			"wol",
			"wake on lan",
			"export",
			"csv",
			"json",
			"activity",
			"joined",
			"left",
			"mac",
			"ip",
		],
	},
	{
		id: "section-devices-dhcp",
		title: "DHCP & Static Leases",
		description: "LAN IPv4 address pool, DNS servers, and static MAC-to-IP reservations",
		groupLabel: "Devices",
		target: { view: "devices", tab: "dhcp" },
		keywords: [
			"dhcp",
			"static",
			"lease",
			"leases",
			"reservation",
			"reserve",
			"pool",
			"subnet",
			"dns",
			"ipv4",
			"lan ip",
		],
		requiresSuperadmin: true,
		requiredCapability: "dhcpStaticLeases",
	},
	{
		id: "section-wifi-networks",
		title: "Wi-Fi Networks",
		description: "2.4 GHz & 5 GHz SSIDs, passphrases, VAP isolation, max clients, and QR codes",
		groupLabel: "Wi-Fi",
		target: { view: "wifi", tab: "networks" },
		keywords: [
			"wifi",
			"wireless",
			"ssid",
			"password",
			"passphrase",
			"wpa2",
			"wpa3",
			"qr",
			"2.4g",
			"5g",
			"hidden",
			"isolation",
			"vap",
			"guest",
			"max clients",
		],
		requiredCapability: "wifiNetworks",
	},
	{
		id: "section-wifi-advanced",
		title: "Radio & Advanced Wi-Fi",
		description: "RF channel & width, TX power, radio sleep schedule, Band Steering, and WPS",
		groupLabel: "Wi-Fi",
		target: { view: "wifi", tab: "advanced" },
		keywords: [
			"radio",
			"rf",
			"channel",
			"bandwidth",
			"tx power",
			"schedule",
			"timer",
			"sleep",
			"band steering",
			"rssi",
			"wps",
			"isolate",
			"dfs",
		],
		requiredCapability: "wifiRadioAdvanced",
		requiredAnyCapabilities: ["wifiRadioAdvanced", "wifiManualRf"],
	},
	{
		id: "section-wifi-scanner",
		title: "Nearby Wi-Fi Scan",
		description: "Survey surrounding 2.4 GHz & 5 GHz access points and channel congestion",
		groupLabel: "Wi-Fi",
		target: { view: "wifi", tab: "scanner" },
		keywords: [
			"scan",
			"scanner",
			"nearby",
			"surrounding",
			"interference",
			"congestion",
			"channels",
			"neighbors",
			"survey",
		],
		requiredCapability: "wifiNearbyScan",
	},
	{
		id: "section-parental-wlan-mac",
		title: "WLAN MAC Filter",
		description: "Per-SSID wireless MAC ban and allow access control lists",
		groupLabel: "Access Control",
		target: { view: "parental", tab: "wlan-mac" },
		keywords: [
			"mac",
			"filter",
			"acl",
			"block",
			"ban",
			"allow",
			"whitelist",
			"blacklist",
			"access control",
			"wlan",
		],
		requiredCapability: "wlanMacFilter",
	},
	{
		id: "section-parental-scheduled",
		title: "Scheduled Blocking",
		description: "Time-based internet access schedules and bedtime rules by device MAC",
		groupLabel: "Access Control",
		target: { view: "parental", tab: "scheduled" },
		keywords: [
			"parental",
			"schedule",
			"schedules",
			"bedtime",
			"timer",
			"block",
			"kids",
			"internet",
			"hours",
			"curfew",
		],
		requiredCapability: "scheduledBlocking",
	},
	{
		id: "section-parental-port-forwarding",
		title: "Port Forwarding (NAT)",
		description: "Forward external WAN TCP/UDP ports to internal LAN devices",
		groupLabel: "Access Control",
		target: { view: "parental", tab: "port-forwarding" },
		keywords: [
			"port",
			"forwarding",
			"nat",
			"tcp",
			"udp",
			"server",
			"gaming",
			"plex",
			"homelab",
			"mapping",
		],
		requiresSuperadmin: true,
		requiredCapability: "portForwarding",
	},
	{
		id: "section-parental-url-filter",
		title: "URL & Website Filter",
		description: "Router-level domain blacklist and whitelist filtering rules",
		groupLabel: "Access Control",
		target: { view: "parental", tab: "url-filter" },
		keywords: [
			"url",
			"website",
			"domain",
			"filter",
			"block site",
			"blacklist",
			"whitelist",
			"parental",
		],
		requiresSuperadmin: true,
		requiredCapability: "urlFilter",
	},
	{
		id: "section-parental-security-upnp",
		title: "Security, Firewall, DMZ, UPnP & DDNS",
		description: "SPI Firewall, Anti-DoS protection, DMZ host, UPnP IGD, and Dynamic DNS",
		groupLabel: "Access Control",
		target: { view: "parental", tab: "security-upnp" },
		keywords: [
			"security",
			"firewall",
			"spi",
			"dos",
			"anti-dos",
			"dmz",
			"upnp",
			"igd",
			"ddns",
			"dynamic dns",
			"no-ip",
			"dyndns",
		],
		requiresSuperadmin: true,
		requiredCapability: "routerSecurity",
		requiredAnyCapabilities: ["routerSecurity", "ddns"],
	},
	{
		id: "section-system-general",
		title: "System General & Preferences",
		description: "Hardware info, saved profiles, admin password, notifications & sound, and reboot",
		groupLabel: "System",
		target: { view: "system", tab: "general" },
		keywords: [
			"system",
			"general",
			"hardware",
			"firmware",
			"serial",
			"profile",
			"profiles",
			"admin",
			"password",
			"preferences",
			"settings",
			"notifications",
			"sound",
			"audio",
			"tray",
			"autostart",
			"polling",
			"reboot",
			"restart",
			"power",
		],
	},
	{
		id: "section-system-diagnostics",
		title: "Network Diagnostics",
		description: "Ping, DNS lookup, traceroute, and gateway latency from this PC or router",
		groupLabel: "System",
		target: { view: "system", tab: "diagnostics" },
		keywords: [
			"diagnostics",
			"ping",
			"traceroute",
			"tracert",
			"dns",
			"lookup",
			"latency",
			"jitter",
			"troubleshoot",
			"network test",
		],
	},
	{
		id: "section-system-logs",
		title: "Router Logs (Syslog)",
		description: "Inspect, filter, and copy recent router syslog messages",
		groupLabel: "System",
		target: { view: "system", tab: "logs" },
		keywords: ["logs", "syslog", "events", "kernel", "debug", "errors", "audit", "history"],
		requiresSuperadmin: true,
		requiredCapability: "routerLogs",
	},
	{
		id: "section-system-updates-backup",
		title: "Updates & Local Backup",
		description: "Check for ZedDeck releases and export or import local backup JSON",
		groupLabel: "System",
		target: { view: "system", tab: "updates-backup" },
		keywords: [
			"update",
			"updates",
			"version",
			"release",
			"backup",
			"restore",
			"export",
			"import",
			"json",
			"migrate",
		],
	},
];

/**
 * Safe quick actions exposed inside Global Search.
 * Destructive mutations (instant router reboot, instant device block) are
 * intentionally excluded and require explicit confirmation dialogs in their views.
 */
export const GLOBAL_SEARCH_ACTIONS: readonly GlobalSearchAction[] = [
	{
		id: "refresh",
		title: "Refresh Router Data",
		description: "Fetch fresh status, connected devices, and WAN/LAN telemetry",
		shortcut: "Ctrl+R",
		keywords: ["refresh", "sync", "reload", "poll", "fetch", "update"],
	},
	{
		id: "toggle_theme",
		title: "Switch Theme (Dark / Light)",
		description: "Toggle between Dark and Light console appearance",
		keywords: ["theme", "dark", "light", "mode", "appearance", "color"],
	},
	{
		id: "copy_wan_ip",
		title: "Copy WAN IP Address",
		description: "Copy the active public WAN IPv4 address to clipboard",
		keywords: ["copy", "wan", "ip", "public", "address", "clipboard", "external"],
	},
	{
		id: "open_notifications",
		title: "Open Notification Center",
		description: "Review recent router alerts, device events, and sound controls",
		keywords: ["notifications", "alerts", "bell", "inbox", "events", "unread", "sound"],
	},
	{
		id: "check_updates",
		title: "Check for App Updates",
		description: "Check GitHub Releases for a newer signed ZedDeck version",
		keywords: ["update", "check", "version", "release", "upgrade", "zeddeck"],
	},
	{
		id: "disconnect",
		title: "Disconnect from Router",
		description: "End the current router session and return to Connect",
		keywords: ["disconnect", "logout", "sign out", "exit", "switch router", "profile"],
	},
];

const DEFAULT_MAX_PER_GROUP = 8;
const EMPTY_QUERY_DEVICES_LIMIT = 5;
const EMPTY_QUERY_WIFI_LIMIT = 4;

function formatInterfaceBadge(iface: DeviceInterface): string {
	switch (iface) {
		case "wifi_5g":
			return "5 GHz";
		case "wifi_24g":
			return "2.4 GHz";
		case "lan":
			return "LAN";
	}
}

function getInterfaceSearchTokens(iface: DeviceInterface): readonly string[] {
	switch (iface) {
		case "wifi_5g":
			return ["5g", "5ghz", "5 ghz", "wifi", "wireless"];
		case "wifi_24g":
			return ["2.4g", "2.4ghz", "2.4 ghz", "24g", "wifi", "wireless"];
		case "lan":
			return ["lan", "ethernet", "wired"];
	}
}

interface WeightedField {
	readonly value: string;
	readonly weight: "primary" | "identifier" | "secondary";
}

function scoreTokenAgainstField(token: string, field: WeightedField): number {
	const value = field.value.trim().toLowerCase();
	if (value.length === 0) {
		return 0;
	}

	const isCompactIdentifier = field.weight === "identifier";
	const compactValue = isCompactIdentifier ? value.replace(/[:-]/g, "") : value;
	const compactToken = isCompactIdentifier ? token.replace(/[:-]/g, "") : token;

	if (
		value === token ||
		(isCompactIdentifier && compactToken.length >= 2 && compactValue === compactToken)
	) {
		if (field.weight === "primary") return 100;
		if (field.weight === "identifier") return 90;
		return 45;
	}
	if (
		value.startsWith(token) ||
		(isCompactIdentifier && compactToken.length >= 2 && compactValue.startsWith(compactToken))
	) {
		if (field.weight === "primary") return 65;
		if (field.weight === "identifier") return 55;
		return 30;
	}
	if (
		value.includes(token) ||
		(isCompactIdentifier && compactToken.length >= 2 && compactValue.includes(compactToken))
	) {
		if (field.weight === "primary") return 40;
		if (field.weight === "identifier") return 35;
		return 18;
	}
	return 0;
}

function scoreFields(tokens: readonly string[], fields: readonly WeightedField[]): number {
	if (tokens.length === 0) {
		return 1;
	}
	let total = 0;
	for (const token of tokens) {
		let bestForToken = 0;
		for (const field of fields) {
			const fieldScore = scoreTokenAgainstField(token, field);
			if (fieldScore > bestForToken) {
				bestForToken = fieldScore;
			}
		}
		if (bestForToken === 0) {
			return 0;
		}
		total += bestForToken;
	}
	return total;
}

function buildDeviceSubtitle(device: ConnectedDevice, nickname: string | undefined): string {
	const parts: string[] = [];
	const hostname = device.hostname.trim();
	if (nickname && hostname && nickname.toLowerCase() !== hostname.toLowerCase()) {
		parts.push(hostname);
	}
	if (device.ipAddress.trim()) {
		parts.push(device.ipAddress.trim());
	}
	if (device.macAddress.trim()) {
		parts.push(normalizeMac(device.macAddress));
	}
	const attachment = device.ssidName?.trim() || device.lanPort?.trim();
	if (attachment) {
		parts.push(attachment);
	}
	return parts.join(" · ");
}

function buildWifiSubtitle(network: WifiNetwork): string {
	const bandLabel = network.band === "5G" ? "5 GHz" : "2.4 GHz";
	const stateLabel = network.enabled ? "Enabled" : "Disabled";
	const hiddenLabel = network.hidden ? " · Hidden" : "";
	const security = network.securityMode.trim() || "WPA2-PSK";
	return `${bandLabel} · ${security} · ${stateLabel}${hiddenLabel}`;
}

function isSectionSupported(
	section: GlobalSearchSection,
	capabilities: RouterCapabilities | null | undefined,
): boolean {
	if (!capabilities) {
		return true;
	}
	if (section.requiredAnyCapabilities && section.requiredAnyCapabilities.length > 0) {
		return section.requiredAnyCapabilities.some((cap) => capabilities[cap]);
	}
	if (section.requiredCapability) {
		return capabilities[section.requiredCapability];
	}
	return true;
}

function isActionSupported(
	action: GlobalSearchAction,
	capabilities: RouterCapabilities | null | undefined,
): boolean {
	if (!capabilities || !action.requiredCapability) {
		return true;
	}
	return capabilities[action.requiredCapability];
}

function resolveSectionDisplay(
	section: GlobalSearchSection,
	capabilities: RouterCapabilities | null | undefined,
	routerModel: string | null | undefined,
): { title: string; subtitle: string; keywords: readonly string[] } {
	if (section.id === "section-wifi-advanced" && capabilities) {
		if (!capabilities.wifiManualRf && capabilities.wifiRadioAdvanced) {
			return {
				title: section.title,
				subtitle: "Radio power, sleep schedule, Band Steering, and WPS",
				keywords: section.keywords.filter(
					(kw) => !["rf", "channel", "bandwidth", "tx power", "dfs"].includes(kw),
				),
			};
		}
		if (capabilities.wifiManualRf && !capabilities.wifiRadioAdvanced) {
			return {
				title: "Manual Wi-Fi RF Tuning",
				subtitle: "Manual RF channel, channel width, and transmit power",
				keywords: ["radio", "rf", "channel", "bandwidth", "tx power", "dfs"],
			};
		}
	}

	if (section.id === "section-parental-security-upnp" && capabilities) {
		if (!capabilities.ddns && capabilities.routerSecurity) {
			return {
				title: "Security, Firewall, DMZ & UPnP",
				subtitle: "SPI Firewall, Anti-DoS protection, DMZ host, and UPnP IGD",
				keywords: section.keywords.filter(
					(kw) => !["ddns", "dynamic dns", "no-ip", "dyndns"].includes(kw),
				),
			};
		}
		if (capabilities.ddns && !capabilities.routerSecurity) {
			return {
				title: "Dynamic DNS (DDNS)",
				subtitle: "Configure router Dynamic DNS hostnames and credentials",
				keywords: ["ddns", "dynamic dns", "no-ip", "dyndns"],
			};
		}
	}

	if (section.id === "section-system-general" && capabilities) {
		const parts = ["Hardware info", "saved profiles"];
		const excludedKeywords = new Set<string>();
		if (capabilities.adminPasswordChange) {
			parts.push("admin password");
		} else {
			excludedKeywords.add("password");
		}
		parts.push("notifications & sound");
		if (capabilities.reboot) {
			parts.push("reboot");
		} else {
			excludedKeywords.add("reboot");
			excludedKeywords.add("restart");
			excludedKeywords.add("power");
		}
		const last = parts.pop();
		const subtitle = last ? `${parts.join(", ")}, and ${last}` : section.description;
		return {
			title: section.title,
			subtitle,
			keywords:
				excludedKeywords.size > 0
					? section.keywords.filter((kw) => !excludedKeywords.has(kw))
					: section.keywords,
		};
	}

	if (section.id === "section-system-diagnostics") {
		if (capabilities && !capabilities.routerDiagnostics) {
			return {
				title: section.title,
				subtitle: "Ping, DNS lookup, traceroute, and gateway latency from this PC",
				keywords: section.keywords,
			};
		}
		const trimmedModel = routerModel?.trim();
		if (trimmedModel && trimmedModel.toLowerCase() !== "router") {
			return {
				title: section.title,
				subtitle: `Ping, DNS lookup, traceroute, and gateway latency from this PC or ${trimmedModel}`,
				keywords: [...section.keywords, trimmedModel.toLowerCase()],
			};
		}
	}

	return {
		title: section.title,
		subtitle: section.description,
		keywords: section.keywords,
	};
}

/**
 * Pure ranked search across Connected Devices, Live Wi-Fi Networks,
 * Views & Sections, and Safe Quick Actions.
 */
export function searchGlobalIndex(
	query: string,
	context: GlobalSearchContext,
): GlobalSearchResultGroup[] {
	const normalizedQuery = query.trim().toLowerCase();
	const tokens = normalizedQuery.length > 0 ? normalizedQuery.split(/\s+/).filter(Boolean) : [];
	const isEmptyQuery = tokens.length === 0;
	const maxPerGroup = Math.max(1, Math.floor(context.maxPerGroup ?? DEFAULT_MAX_PER_GROUP));
	const labels = (context.deviceLabels ?? {}) as Record<string, string>;
	const capabilities = context.capabilities ?? null;
	const routerModel = context.routerModel ?? null;

	const deviceResults: GlobalSearchDeviceResult[] = [];
	for (const device of context.devices) {
		const normalizedMac = normalizeMac(device.macAddress);
		const nickname = getDeviceLabel(labels, device.macAddress);
		const displayTitle = nickname || device.hostname.trim() || normalizedMac || "Unnamed device";

		const fields: WeightedField[] = [
			...(nickname ? [{ value: nickname, weight: "primary" as const }] : []),
			{ value: device.hostname, weight: "primary" },
			{ value: device.ipAddress, weight: "identifier" },
			...(device.ipv6Address ? [{ value: device.ipv6Address, weight: "identifier" as const }] : []),
			{ value: normalizedMac, weight: "identifier" },
			...getInterfaceSearchTokens(device.interface).map((token) => ({
				value: token,
				weight: "secondary" as const,
			})),
			...(device.ssidName ? [{ value: device.ssidName, weight: "secondary" as const }] : []),
			...(device.lanPort ? [{ value: device.lanPort, weight: "secondary" as const }] : []),
		];

		const baseScore = scoreFields(tokens, fields);
		if (baseScore <= 0) {
			continue;
		}

		deviceResults.push({
			kind: "device",
			id: `device:${normalizedMac || device.id}`,
			title: displayTitle,
			subtitle: buildDeviceSubtitle(device, nickname),
			badge: formatInterfaceBadge(device.interface),
			device,
			...(nickname ? { nickname } : {}),
			target: {
				view: "devices",
				tab: "connected",
				...(normalizedMac ? { deviceMac: normalizedMac } : {}),
			},
			score: baseScore + (device.active ? 2 : 0),
		});
	}

	deviceResults.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title));

	const wifiResults: GlobalSearchWifiResult[] = [];
	if (!capabilities || capabilities.wifiNetworks) {
		for (const network of context.wifiNetworks) {
			const bandTokens =
				network.band === "5G"
					? ["5g", "5ghz", "5 ghz", "wifi", "ssid"]
					: ["2.4g", "2.4ghz", "2.4 ghz", "24g", "wifi", "ssid"];

			const fields: WeightedField[] = [
				{ value: network.ssid, weight: "primary" },
				...(network.alias ? [{ value: network.alias, weight: "secondary" as const }] : []),
				{ value: network.securityMode, weight: "secondary" },
				{ value: network.enabled ? "enabled" : "disabled", weight: "secondary" },
				...(network.hidden ? [{ value: "hidden", weight: "secondary" as const }] : []),
				...bandTokens.map((token) => ({ value: token, weight: "secondary" as const })),
			];

			const score = scoreFields(tokens, fields);
			if (score <= 0) {
				continue;
			}

			wifiResults.push({
				kind: "wifi",
				id: `wifi:${network.id}`,
				title: network.ssid || network.alias || network.id,
				subtitle: buildWifiSubtitle(network),
				badge: network.band === "5G" ? "5 GHz" : "2.4 GHz",
				network,
				target: { view: "wifi", tab: "networks" },
				score: score + (network.enabled ? 1 : 0),
			});
		}
	}

	wifiResults.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title));

	const sectionResults: GlobalSearchSectionResult[] = [];
	for (const section of GLOBAL_SEARCH_SECTIONS) {
		if (!isSectionSupported(section, capabilities)) {
			continue;
		}
		const resolved = resolveSectionDisplay(section, capabilities, routerModel);
		const fields: WeightedField[] = [
			{ value: resolved.title, weight: "primary" },
			{ value: section.groupLabel, weight: "secondary" },
			{ value: resolved.subtitle, weight: "secondary" },
			...resolved.keywords.map((kw) => ({ value: kw, weight: "secondary" as const })),
		];

		const score = scoreFields(tokens, fields);
		if (score <= 0) {
			continue;
		}

		sectionResults.push({
			kind: "section",
			id: section.id,
			title: resolved.title,
			subtitle: resolved.subtitle,
			badge: section.groupLabel,
			section,
			target: section.target,
			score,
		});
	}

	if (!isEmptyQuery) {
		sectionResults.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title));
	}

	const trimmedWanIp = typeof context.wanIp === "string" ? context.wanIp.trim() : undefined;
	const actionResults: GlobalSearchActionResult[] = [];
	for (const action of GLOBAL_SEARCH_ACTIONS) {
		if (!isActionSupported(action, capabilities)) {
			continue;
		}
		if (action.id === "copy_wan_ip" && context.wanIp !== undefined && !trimmedWanIp) {
			continue;
		}

		const subtitle =
			action.id === "copy_wan_ip" && trimmedWanIp
				? `Copy ${trimmedWanIp} to clipboard`
				: action.description;

		const fields: WeightedField[] = [
			{ value: action.title, weight: "primary" },
			{ value: subtitle, weight: "secondary" },
			...action.keywords.map((kw) => ({ value: kw, weight: "secondary" as const })),
		];

		const score = scoreFields(tokens, fields);
		if (score <= 0) {
			continue;
		}

		actionResults.push({
			kind: "action",
			id: `action:${action.id}`,
			actionId: action.id,
			title: action.title,
			subtitle,
			...(action.shortcut ? { shortcut: action.shortcut } : {}),
			action,
			score,
		});
	}

	if (!isEmptyQuery) {
		actionResults.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title));
	}

	const groups: GlobalSearchResultGroup[] = [];

	const deviceLimit = isEmptyQuery ? Math.min(EMPTY_QUERY_DEVICES_LIMIT, maxPerGroup) : maxPerGroup;
	const wifiLimit = isEmptyQuery ? Math.min(EMPTY_QUERY_WIFI_LIMIT, maxPerGroup) : maxPerGroup;
	const sectionLimit = isEmptyQuery ? GLOBAL_SEARCH_SECTIONS.length : maxPerGroup;

	if (isEmptyQuery) {
		if (sectionResults.length > 0) {
			groups.push({
				key: "sections",
				label: "Views & Sections",
				items: sectionResults.slice(0, sectionLimit),
			});
		}
		if (actionResults.length > 0) {
			groups.push({
				key: "actions",
				label: "Quick Actions",
				items: actionResults.slice(0, maxPerGroup),
			});
		}
		if (deviceResults.length > 0) {
			groups.push({
				key: "devices",
				label: "Connected Devices",
				items: deviceResults.slice(0, deviceLimit),
			});
		}
		if (wifiResults.length > 0) {
			groups.push({
				key: "wifi",
				label: "Wi-Fi Networks",
				items: wifiResults.slice(0, wifiLimit),
			});
		}
		return groups;
	}

	if (deviceResults.length > 0) {
		groups.push({
			key: "devices",
			label: "Connected Devices",
			items: deviceResults.slice(0, deviceLimit),
		});
	}
	if (wifiResults.length > 0) {
		groups.push({
			key: "wifi",
			label: "Wi-Fi Networks",
			items: wifiResults.slice(0, wifiLimit),
		});
	}
	if (sectionResults.length > 0) {
		groups.push({
			key: "sections",
			label: "Views & Sections",
			items: sectionResults.slice(0, sectionLimit),
		});
	}
	if (actionResults.length > 0) {
		groups.push({
			key: "actions",
			label: "Quick Actions",
			items: actionResults.slice(0, maxPerGroup),
		});
	}

	return groups;
}
