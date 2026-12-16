import type { DeviceInterface, WifiBand } from "@/types/router";

export interface DeviceInterfaceMeta {
	readonly label: string;
	readonly longLabel: string;
	readonly textClass: string;
	readonly badgeClass: string;
}

/**
 * Single source of truth for network interface band labels and semantic styling.
 */
export const DEVICE_INTERFACE_META: Readonly<Record<DeviceInterface, DeviceInterfaceMeta>> = {
	wifi_5g: {
		label: "5G",
		longLabel: "5 GHz Wi-Fi",
		textClass: "text-band-5g",
		badgeClass: "border-band-5g/30 bg-band-5g/12 text-band-5g",
	},
	wifi_24g: {
		label: "2.4G",
		longLabel: "2.4 GHz Wi-Fi",
		textClass: "text-band-24g",
		badgeClass: "border-band-24g/30 bg-band-24g/12 text-band-24g",
	},
	lan: {
		label: "LAN",
		longLabel: "Wired LAN",
		textClass: "text-band-lan",
		badgeClass: "border-band-lan/30 bg-band-lan/12 text-band-lan",
	},
};

export function getDeviceInterfaceMeta(iface: DeviceInterface): DeviceInterfaceMeta {
	return DEVICE_INTERFACE_META[iface];
}

/**
 * Maps Wi-Fi band identifiers (`2.4G` / `5G`) to the shared interface metadata.
 */
export const WIFI_BAND_META: Readonly<Record<WifiBand, DeviceInterfaceMeta>> = {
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
