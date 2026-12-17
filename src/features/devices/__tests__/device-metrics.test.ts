import { describe, expect, it } from "vitest";

import {
	buildDeviceIdentityFields,
	buildDeviceLinkFields,
	buildDeviceTrafficFields,
	formatDeviceBytes,
	formatDevicePackets,
	formatLinkRateMbps,
	formatLocalDateStamp,
} from "@/features/devices/details/device-metrics";
import type { ConnectedDevice } from "@/types/router";

const SAMPLE_WIFI_DEVICE: ConnectedDevice = {
	id: "dev-1",
	hostname: "studio-laptop",
	ipAddress: "192.168.1.20",
	ipv6Address: "fe80::200:ff:fe00:11",
	macAddress: "02:00:00:00:00:11",
	interface: "wifi_5g",
	ssidIndex: 5,
	ssidName: "HomeWiFi_5G",
	lanPort: null,
	active: true,
	signalStrength: -54,
	txRateMbps: 866,
	rxRateMbps: 780,
	currentMode: "802.11ac",
	channelWidth: "80MHz",
	snr: 38,
	noise: -92,
	mcs: 9,
	connectTime: "2h 15m",
	linkTimeSeconds: 8_100,
	rxBytes: 420_000_000,
	txBytes: 185_000_000,
	rxPackets: 310_000,
	txPackets: 140_000,
};

describe("device-metrics", () => {
	it("formats byte counters, packets, link rates, and local date stamps cleanly", () => {
		expect(formatDeviceBytes(0)).toBe("0 B");
		expect(formatDeviceBytes(512)).toBe("512 B");
		expect(formatDeviceBytes(1_536)).toBe("1.5 KB");
		expect(formatDeviceBytes(420 * 1024 * 1024)).toBe("420 MB");
		expect(formatDeviceBytes(null)).toBeNull();
		expect(formatDeviceBytes(-10)).toBeNull();

		expect(formatDevicePackets(310_000)).toBe("310,000 pkts");
		expect(formatDevicePackets(null)).toBeNull();

		expect(formatLinkRateMbps(866)).toBe("866 Mbps");
		expect(formatLinkRateMbps(1000)).toBe("1 Gbps");
		expect(formatLinkRateMbps(0)).toBeNull();

		expect(formatLocalDateStamp(new Date(2026, 3, 7))).toBe("2026-04-07");
	});

	it("builds complete identity, link, and traffic detail fields for Wi-Fi clients", () => {
		const identity = buildDeviceIdentityFields(SAMPLE_WIFI_DEVICE, "Workstation Pro");
		expect(identity.find((f) => f.label === "Nickname")?.value).toBe("Workstation Pro");
		expect(identity.find((f) => f.label === "Interface")?.value).toBe("5 GHz Wi-Fi · HomeWiFi_5G");
		expect(identity.find((f) => f.label === "IPv4 Address")?.copyKey).toBe("ipv4");
		expect(identity.find((f) => f.label === "IPv6 Address")?.copyKey).toBe("ipv6");
		expect(identity.find((f) => f.label === "MAC Address")?.copyKey).toBe("mac");

		const link = buildDeviceLinkFields(SAMPLE_WIFI_DEVICE);
		expect(link.find((f) => f.label === "Signal (RSSI)")?.value).toBe("-54 dBm (Good)");
		expect(link.find((f) => f.label === "SNR")?.value).toBe("38 dB");
		expect(link.find((f) => f.label === "Noise Floor")?.value).toBe("-92 dBm");
		expect(link.find((f) => f.label === "Wi-Fi Standard")?.value).toBe("802.11ac · 80MHz · MCS 9");
		expect(link.find((f) => f.label === "TX / RX Link Rate")?.value).toBe(
			"866 Mbps ↑ / 780 Mbps ↓",
		);
		expect(link.find((f) => f.label === "Connected Time")?.value).toBe("2h 15m");
		expect(link.find((f) => f.label === "Link Uptime")?.value).toBe("2h 15m");

		const traffic = buildDeviceTrafficFields(SAMPLE_WIFI_DEVICE);
		expect(traffic).toHaveLength(2);
		expect(traffic[0].value).toContain("310,000 pkts");
		expect(traffic[1].value).toContain("140,000 pkts");
	});

	it("omits missing optional IPv6, radio, and traffic fields cleanly for minimal LAN devices", () => {
		const lanDevice: ConnectedDevice = {
			id: "dev-lan",
			hostname: "nas-box",
			ipAddress: "192.168.1.40",
			ipv6Address: null,
			macAddress: "02:00:00:00:00:40",
			interface: "lan",
			ssidIndex: null,
			ssidName: null,
			lanPort: "LAN1",
			active: true,
			signalStrength: null,
			txRateMbps: null,
			rxRateMbps: null,
		};

		const identity = buildDeviceIdentityFields(lanDevice, undefined);
		expect(identity.find((f) => f.label === "Nickname")?.value).toBe("Not set");
		expect(identity.find((f) => f.label === "Interface")?.value).toBe("Wired LAN · LAN1");
		expect(identity.find((f) => f.label === "IPv6 Address")).toBeUndefined();

		expect(buildDeviceLinkFields(lanDevice)).toEqual([]);
		expect(buildDeviceTrafficFields(lanDevice)).toEqual([]);
	});
});
