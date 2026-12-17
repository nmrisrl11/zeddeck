import { WORST_CASE_DEVICE_LABELS, WORST_CASE_DEVICES } from "@/dev/scenarios-stress";
import type { ConnectedDevice, DeviceInterface, RouterStatus } from "@/types/router";

export { WORST_CASE_DEVICE_LABELS, WORST_CASE_DEVICES };

export type DevicePresetId = "empty" | "typical" | "highDensity" | "worstCase";

interface WifiSeed {
	id: string;
	hostname: string;
	ipAddress: string;
	macAddress: string;
	band: "2.4G" | "5G";
	signal: number;
	tx: number;
	rx: number;
	ipv6?: string | null;
	connectTime?: string;
	linkSec?: number;
	rxBytes?: number;
	txBytes?: number;
}

function makeWifiDevice(seed: WifiSeed): ConnectedDevice {
	const is5g = seed.band === "5G";
	return {
		id: seed.id,
		hostname: seed.hostname,
		ipAddress: seed.ipAddress,
		ipv6Address: seed.ipv6 ?? null,
		macAddress: seed.macAddress,
		interface: is5g ? "wifi_5g" : "wifi_24g",
		ssidIndex: is5g ? 5 : 1,
		ssidName: is5g ? "ExampleNet_5G" : "ExampleNet",
		lanPort: null,
		active: true,
		signalStrength: seed.signal,
		txRateMbps: seed.tx,
		rxRateMbps: seed.rx,
		currentMode: is5g ? "802.11ac" : "802.11n",
		channelWidth: is5g ? "80MHz" : "20MHz",
		snr: 92 + seed.signal,
		noise: -92,
		mcs: is5g ? 8 : 5,
		connectTime: seed.connectTime ?? "2h 15m",
		linkTimeSeconds: seed.linkSec ?? 8_100,
		rxBytes: seed.rxBytes ?? 180_000_000,
		txBytes: seed.txBytes ?? 52_000_000,
		rxPackets: 145_000,
		txPackets: 46_000,
	};
}

/** Seven synthetic home devices using RFC 1918/3849 and LAA (`02:00:00:...`) addresses. */
export const TYPICAL_DEVICES: readonly ConnectedDevice[] = [
	makeWifiDevice({
		id: "sim-dev-1",
		hostname: "studio-laptop",
		ipAddress: "192.168.1.20",
		ipv6: "fe80::200:ff:fe00:11",
		macAddress: "02:00:00:00:01:11",
		band: "5G",
		signal: -52,
		tx: 866,
		rx: 780,
		connectTime: "3h 14m",
		linkSec: 11_640,
		rxBytes: 640_000_000,
		txBytes: 215_000_000,
	}),
	makeWifiDevice({
		id: "sim-dev-2",
		hostname: "living-room-tv",
		ipAddress: "192.168.1.21",
		ipv6: "2001:db8::21",
		macAddress: "02:00:00:00:01:12",
		band: "5G",
		signal: -61,
		tx: 585,
		rx: 520,
		connectTime: "6h 42m",
		linkSec: 24_120,
		rxBytes: 1_420_000_000,
		txBytes: 84_000_000,
	}),
	makeWifiDevice({
		id: "sim-dev-3",
		hostname: "pixel-handset",
		ipAddress: "192.168.1.24",
		macAddress: "02:00:00:00:01:13",
		band: "5G",
		signal: -58,
		tx: 433,
		rx: 390,
		connectTime: "1h 08m",
		linkSec: 4_080,
	}),
	makeWifiDevice({
		id: "sim-dev-4",
		hostname: "kitchen-speaker",
		ipAddress: "192.168.1.30",
		macAddress: "02:00:00:00:02:21",
		band: "2.4G",
		signal: -69,
		tx: 72,
		rx: 65,
		connectTime: "1d 4h",
		linkSec: 100_800,
		rxBytes: 68_000_000,
		txBytes: 18_000_000,
	}),
	makeWifiDevice({
		id: "sim-dev-5",
		hostname: "porch-camera",
		ipAddress: "192.168.1.33",
		macAddress: "02:00:00:00:02:22",
		band: "2.4G",
		signal: -76,
		tx: 54,
		rx: 48,
		connectTime: "3d 2h",
		linkSec: 266_400,
		rxBytes: 34_000_000,
		txBytes: 512_000_000,
	}),
	{
		id: "sim-dev-6",
		hostname: "desk-workstation",
		ipAddress: "192.168.1.40",
		ipv6Address: "2001:db8::40",
		macAddress: "02:00:00:00:03:31",
		interface: "lan",
		ssidIndex: null,
		ssidName: null,
		lanPort: "LAN1",
		active: true,
		signalStrength: null,
		txRateMbps: 1000,
		rxRateMbps: 1000,
	},
	{
		id: "sim-dev-7",
		hostname: "home-nas",
		ipAddress: "192.168.1.41",
		ipv6Address: null,
		macAddress: "02:00:00:00:03:32",
		interface: "lan",
		ssidIndex: null,
		ssidName: null,
		lanPort: "LAN3",
		active: true,
		signalStrength: null,
		txRateMbps: 1000,
		rxRateMbps: 1000,
	},
];

function createHighDensityDevices(count = 26): ConnectedDevice[] {
	const interfaces: readonly DeviceInterface[] = ["wifi_5g", "wifi_24g", "lan"];
	return Array.from({ length: count }, (_, i) => {
		const iface = interfaces[i % interfaces.length];
		const hex = (i + 1).toString(16).toUpperCase().padStart(2, "0");
		const mac = `02:00:00:00:D0:${hex}`;
		if (iface !== "lan") {
			return makeWifiDevice({
				id: `dense-${i + 1}`,
				hostname: `client-node-${String(i + 1).padStart(2, "0")}`,
				ipAddress: `192.168.1.${50 + i}`,
				ipv6: i % 3 === 0 ? `2001:db8::${50 + i}` : null,
				macAddress: mac,
				band: iface === "wifi_5g" ? "5G" : "2.4G",
				signal: -48 - (i % 34),
				tx: iface === "wifi_5g" ? 650 : 72,
				rx: iface === "wifi_5g" ? 585 : 65,
				rxBytes: (i + 1) * 18_500_000,
				txBytes: (i + 1) * 6_200_000,
			});
		}
		return {
			id: `dense-${i + 1}`,
			hostname: `client-node-${String(i + 1).padStart(2, "0")}`,
			ipAddress: `192.168.1.${50 + i}`,
			ipv6Address: i % 3 === 0 ? `2001:db8::${50 + i}` : null,
			macAddress: mac,
			interface: "lan",
			ssidIndex: null,
			ssidName: null,
			lanPort: `LAN${(i % 4) + 1}`,
			active: true,
			signalStrength: null,
			txRateMbps: 1000,
			rxRateMbps: 1000,
		};
	});
}

export function getDevicesForPreset(preset: DevicePresetId): ConnectedDevice[] {
	switch (preset) {
		case "empty":
			return [];
		case "typical":
			return TYPICAL_DEVICES.map((d) => ({ ...d }));
		case "highDensity":
			return createHighDensityDevices(26);
		case "worstCase":
			return WORST_CASE_DEVICES.map((d) => ({ ...d }));
	}
}

export function buildRouterStatus(
	devices: readonly ConnectedDevice[],
	overrides: Partial<
		Pick<RouterStatus, "uptimeSeconds" | "cpuUsagePercent" | "memoryUsagePercent">
	> = {},
): RouterStatus {
	let wifi24gCount = 0;
	let wifi5gCount = 0;
	let lanCount = 0;
	for (const d of devices) {
		if (d.interface === "wifi_24g") wifi24gCount += 1;
		else if (d.interface === "wifi_5g") wifi5gCount += 1;
		else lanCount += 1;
	}
	return {
		connected: true,
		uptimeSeconds: overrides.uptimeSeconds ?? 214_920,
		cpuUsagePercent: overrides.cpuUsagePercent ?? 14,
		memoryUsagePercent: overrides.memoryUsagePercent ?? 42,
		wifi24gCount,
		wifi5gCount,
		lanCount,
		totalDevices: devices.length,
		lastSyncedAt: Math.floor(Date.now() / 1000),
	};
}
