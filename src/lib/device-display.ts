import { getDeviceLabel, readDeviceLabels } from "@/lib/device-labels";
import type { DeviceInterface, WifiBand } from "@/types/router";

export const DEFAULT_UNKNOWN_DEVICE_NAME = "Unknown Device";

export interface ResolveDeviceDisplayNameInput {
	readonly macAddress?: string | null;
	readonly hostname?: string | null;
	readonly nickname?: string | null;
	readonly labels?: Readonly<Record<string, string>>;
}

/**
 * Single DRY display-name resolver for network devices across notifications,
 * desktop toasts, and simulators:
 * 1. Explicit `nickname` or saved local nickname for `macAddress` (trimmed non-empty)
 * 2. Router-reported `hostname` (trimmed non-empty)
 * 3. `"Unknown Device"`
 */
export function resolveDeviceDisplayName(input: ResolveDeviceDisplayNameInput): string {
	const directNickname = input.nickname?.trim();
	if (directNickname) {
		return directNickname;
	}

	if (input.macAddress) {
		const labelMap = input.labels ?? readDeviceLabels();
		const savedNickname = getDeviceLabel(labelMap, input.macAddress)?.trim();
		if (savedNickname) {
			return savedNickname;
		}
	}

	const hostname = input.hostname?.trim();
	if (hostname) {
		return hostname;
	}

	return DEFAULT_UNKNOWN_DEVICE_NAME;
}

export interface DeviceInterfaceMeta {
	readonly label: string;
	readonly longLabel: string;
	readonly textClass: string;
	readonly badgeClass: string;
}

/**
 * Single source of truth for network interface band labels and calm,
 * low-noise metadata styling so read-only labels never compete with buttons.
 */
export const DEVICE_INTERFACE_META: Readonly<Record<DeviceInterface, DeviceInterfaceMeta>> = {
	wifi_5g: {
		label: "5G",
		longLabel: "5 GHz Wi-Fi",
		textClass: "text-muted-foreground",
		badgeClass: "border-border bg-muted/75 text-foreground/85",
	},
	wifi_24g: {
		label: "2.4G",
		longLabel: "2.4 GHz Wi-Fi",
		textClass: "text-muted-foreground",
		badgeClass: "border-border bg-muted/50 text-muted-foreground",
	},
	lan: {
		label: "LAN",
		longLabel: "Wired LAN",
		textClass: "text-muted-foreground",
		badgeClass: "border-border bg-transparent text-muted-foreground",
	},
};

export function getDeviceInterfaceMeta(iface: DeviceInterface): DeviceInterfaceMeta {
	return DEVICE_INTERFACE_META[iface];
}

/**
 * Maps Wi-Fi band identifiers (`2.4G` / `5G`) to the shared interface metadata.
 */
const WIFI_BAND_META: Readonly<Record<WifiBand, DeviceInterfaceMeta>> = {
	"2.4G": DEVICE_INTERFACE_META.wifi_24g,
	"5G": DEVICE_INTERFACE_META.wifi_5g,
};

export function getWifiBandMeta(band: WifiBand): DeviceInterfaceMeta {
	return WIFI_BAND_META[band];
}

export interface SignalStrengthDisplay {
	readonly text: string;
	readonly label: "Good" | "Fair" | "Weak";
}

/**
 * Formats a Wi-Fi RSSI reading (in dBm) with a human-readable quality label.
 */
export function formatSignalStrength(
	rssi: number | null | undefined,
): SignalStrengthDisplay | null {
	if (rssi === null || rssi === undefined || !Number.isFinite(rssi)) {
		return null;
	}

	const dbm = Math.round(rssi);
	const label: SignalStrengthDisplay["label"] = dbm >= -67 ? "Good" : dbm >= -75 ? "Fair" : "Weak";

	return {
		text: `${dbm} dBm`,
		label,
	};
}
