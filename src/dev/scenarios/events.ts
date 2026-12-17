import type { DeviceActivityEvent, DeviceEventType } from "@/lib/device-events";
import type { ConnectedDevice } from "@/types/router";

export const UNKNOWN_SAMPLE_DEVICES: readonly ConnectedDevice[] = [
	{
		id: "unknown-1",
		hostname: "guest-tablet-01",
		ipAddress: "192.168.1.151",
		ipv6Address: null,
		macAddress: "02:00:00:00:FA:01",
		interface: "wifi_5g",
		ssidIndex: 5,
		ssidName: "ExampleNet_5G",
		lanPort: null,
		active: true,
		signalStrength: -64,
		txRateMbps: 433,
		rxRateMbps: 390,
	},
	{
		id: "unknown-2",
		hostname: "",
		ipAddress: "192.168.1.152",
		ipv6Address: null,
		macAddress: "02:00:00:00:FA:02",
		interface: "wifi_24g",
		ssidIndex: 1,
		ssidName: "ExampleNet",
		lanPort: null,
		active: true,
		signalStrength: -73,
		txRateMbps: 72,
		rxRateMbps: 65,
	},
	{
		id: "unknown-3",
		hostname: "visitor-laptop",
		ipAddress: "192.168.1.153",
		ipv6Address: null,
		macAddress: "02:00:00:00:FA:03",
		interface: "wifi_5g",
		ssidIndex: 5,
		ssidName: "ExampleNet_5G",
		lanPort: null,
		active: true,
		signalStrength: -59,
		txRateMbps: 650,
		rxRateMbps: 585,
	},
];

export function createSampleDeviceEvents(now: number = Date.now()): DeviceActivityEvent[] {
	return [
		{
			id: `sim-evt-1-${now}`,
			type: "joined",
			timestamp: now - 120_000,
			macAddress: "02:00:00:00:01:13",
			hostname: "pixel-handset",
			ipAddress: "192.168.1.24",
			interface: "wifi_5g",
		},
		{
			id: `sim-evt-2-${now}`,
			type: "ip_changed",
			timestamp: now - 480_000,
			macAddress: "02:00:00:00:01:11",
			hostname: "studio-laptop",
			ipAddress: "192.168.1.20",
			previousIp: "192.168.1.18",
			interface: "wifi_5g",
		},
		{
			id: `sim-evt-3-${now}`,
			type: "left",
			timestamp: now - 960_000,
			macAddress: "02:00:00:00:02:29",
			hostname: "guest-ereader",
			ipAddress: "192.168.1.38",
			interface: "wifi_24g",
		},
	];
}

export function createSyntheticDeviceEvent(
	type: DeviceEventType,
	now: number = Date.now(),
	seq = 1,
): DeviceActivityEvent {
	const octet = 160 + (seq % 60);
	const hex = (seq % 250).toString(16).toUpperCase().padStart(2, "0");
	const base: DeviceActivityEvent = {
		id: `sim-${type}-${now}-${seq}`,
		type,
		timestamp: now,
		macAddress: `02:00:00:00:E1:${hex}`,
		hostname: type === "left" ? "guest-phone" : `sim-client-${seq}`,
		ipAddress: `192.168.1.${octet}`,
		interface: seq % 2 === 0 ? "wifi_24g" : "wifi_5g",
	};
	return type === "ip_changed" ? { ...base, previousIp: `192.168.1.${octet - 1}` } : base;
}
