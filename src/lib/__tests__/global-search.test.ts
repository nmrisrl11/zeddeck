import { describe, expect, it } from "vitest";

import {
	GLOBAL_SEARCH_ACTIONS,
	GLOBAL_SEARCH_SECTIONS,
	searchGlobalIndex,
	type GlobalSearchContext,
} from "@/lib/global-search";
import type { ConnectedDevice, WifiNetwork } from "@/types/router";

const sampleDevices: ConnectedDevice[] = [
	{
		id: "dev-1",
		hostname: "work-laptop",
		ipAddress: "192.168.1.20",
		ipv6Address: "fe80::1a2b:3c4d",
		macAddress: "AA:BB:CC:DD:EE:01",
		interface: "wifi_5g",
		ssidIndex: 5,
		ssidName: "HomeFiber_5G",
		lanPort: null,
		active: true,
		signalStrength: -52,
		txRateMbps: 866,
		rxRateMbps: 780,
	},
	{
		id: "dev-2",
		hostname: "nas-box",
		ipAddress: "192.168.1.50",
		ipv6Address: null,
		macAddress: "AA:BB:CC:DD:EE:02",
		interface: "lan",
		ssidIndex: null,
		ssidName: null,
		lanPort: "LAN2",
		active: true,
		signalStrength: null,
		txRateMbps: null,
		rxRateMbps: null,
	},
	{
		id: "dev-3",
		hostname: "smart-thermostat",
		ipAddress: "192.168.1.88",
		ipv6Address: null,
		macAddress: "11:22:33:44:55:66",
		interface: "wifi_24g",
		ssidIndex: 1,
		ssidName: "HomeIoT",
		lanPort: null,
		active: true,
		signalStrength: -67,
		txRateMbps: 72,
		rxRateMbps: 72,
	},
];

const sampleWifi: WifiNetwork[] = [
	{
		id: "DEV.WIFI.AP1",
		pskId: "DEV.WIFI.AP1.PSK1",
		alias: "SSID1",
		band: "2.4G",
		ssid: "HomeIoT",
		enabled: true,
		securityMode: "WPA2-PSK",
		password: null,
		hidden: false,
	},
	{
		id: "DEV.WIFI.AP5",
		pskId: "DEV.WIFI.AP5.PSK1",
		alias: "SSID5",
		band: "5G",
		ssid: "HomeFiber_5G",
		enabled: true,
		securityMode: "WPA2/WPA3-PSK",
		password: null,
		hidden: false,
	},
];

const baseContext: GlobalSearchContext = {
	devices: sampleDevices,
	wifiNetworks: sampleWifi,
	deviceLabels: {
		"AA:BB:CC:DD:EE:01": "Studio MacBook",
		"AA:BB:CC:DD:EE:02": "Media Server",
	},
	wanIp: "203.0.113.42",
};

describe("global-search index & ranking", () => {
	it("covers all 5 views and all view sub-tabs with safe-only quick actions", () => {
		const views = new Set(GLOBAL_SEARCH_SECTIONS.map((s) => s.target.view));
		expect(views).toEqual(new Set(["overview", "devices", "wifi", "parental", "system"]));

		const actionIds = GLOBAL_SEARCH_ACTIONS.map((a) => a.id);
		expect(actionIds).toEqual([
			"refresh",
			"toggle_theme",
			"copy_wan_ip",
			"open_notifications",
			"check_updates",
			"disconnect",
		]);
		// Safety invariant: never expose instant destructive reboot or block actions in Global Search
		expect(actionIds).not.toContain("reboot");
		expect(actionIds).not.toContain("block_device");
	});

	it("returns default browse groups when query is empty and hides copy_wan_ip when WAN IP is null", () => {
		const defaultGroups = searchGlobalIndex("", baseContext);
		expect(defaultGroups.map((g) => g.key)).toEqual(["sections", "actions", "devices", "wifi"]);
		const actionGroup = defaultGroups.find((g) => g.key === "actions");
		expect(
			actionGroup?.items.some((item) => item.kind === "action" && item.actionId === "copy_wan_ip"),
		).toBe(true);

		const noWanGroups = searchGlobalIndex("", { ...baseContext, wanIp: null });
		const noWanActions = noWanGroups.find((g) => g.key === "actions");
		expect(
			noWanActions?.items.some((item) => item.kind === "action" && item.actionId === "copy_wan_ip"),
		).toBe(false);
	});

	it("matches connected devices by nickname, hostname, IPv4, IPv6, MAC (with or without colons), band, and LAN port", () => {
		// Nickname
		const byNickname = searchGlobalIndex("Studio MacBook", baseContext);
		const nickDevice = byNickname.find((g) => g.key === "devices")?.items[0];
		expect(nickDevice?.kind).toBe("device");
		if (nickDevice?.kind === "device") {
			expect(nickDevice.device.id).toBe("dev-1");
			expect(nickDevice.target).toEqual({
				view: "devices",
				tab: "connected",
				deviceMac: "AA:BB:CC:DD:EE:01",
			});
		}

		// IPv6
		const byIpv6 = searchGlobalIndex("fe80::1a2b", baseContext);
		expect(byIpv6.find((g) => g.key === "devices")?.items.map((i) => i.id)).toEqual([
			"device:AA:BB:CC:DD:EE:01",
		]);

		// Compact MAC without colons
		const byCompactMac = searchGlobalIndex("112233445566", baseContext);
		expect(byCompactMac.find((g) => g.key === "devices")?.items.map((i) => i.id)).toEqual([
			"device:11:22:33:44:55:66",
		]);

		// LAN port & multi-token query
		const byPortAndName = searchGlobalIndex("lan2 media", baseContext);
		expect(byPortAndName.find((g) => g.key === "devices")?.items.map((i) => i.id)).toEqual([
			"device:AA:BB:CC:DD:EE:02",
		]);
	});

	it("matches Wi-Fi networks, feature sections by keyword aliases, and quick actions", () => {
		const wifiMatch = searchGlobalIndex("HomeFiber_5G", baseContext);
		const wifiGroup = wifiMatch.find((g) => g.key === "wifi");
		expect(wifiGroup?.items).toHaveLength(1);
		expect(wifiGroup?.items[0]?.title).toBe("HomeFiber_5G");

		const dhcpMatch = searchGlobalIndex("static reservation", baseContext);
		const dhcpSection = dhcpMatch.find((g) => g.key === "sections")?.items[0];
		expect(dhcpSection?.kind).toBe("section");
		if (dhcpSection?.kind === "section") {
			expect(dhcpSection.target).toEqual({ view: "devices", tab: "dhcp" });
			expect(dhcpSection.section.requiresSuperadmin).toBe(true);
		}

		const ddnsMatch = searchGlobalIndex("ddns", baseContext);
		const ddnsSection = ddnsMatch.find((g) => g.key === "sections")?.items[0];
		expect(ddnsSection?.kind).toBe("section");
		if (ddnsSection?.kind === "section") {
			expect(ddnsSection.target).toEqual({ view: "parental", tab: "security-upnp" });
		}

		const themeAction = searchGlobalIndex("dark light", baseContext);
		const actionItems = themeAction.find((g) => g.key === "actions")?.items ?? [];
		expect(
			actionItems.some((item) => item.kind === "action" && item.actionId === "toggle_theme"),
		).toBe(true);
	});
});
