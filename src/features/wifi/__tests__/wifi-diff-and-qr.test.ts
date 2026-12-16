import { describe, expect, it } from "vitest";

import {
	computeWifiChanges,
	draftFromNetwork,
	evaluateWifiDraft,
	hasWifiChanges,
	parseWifiApIndex,
	partitionWifiNetworks,
	updateWifiOverrides,
} from "@/features/wifi/wifi-diff";
import {
	buildWifiQrFilename,
	buildWifiQrPayload,
	escapeWifiQrField,
	isOpenWifiSecurity,
} from "@/features/wifi/wifi-qr";
import type { WifiNetwork } from "@/types/router";

function makeWifiNetwork(overrides: Partial<WifiNetwork> = {}): WifiNetwork {
	return {
		id: "DEV.WIFI.AP1",
		pskId: "DEV.WIFI.AP1.PSK1",
		alias: "SSID1",
		band: "2.4G",
		ssid: "ZedHome_24G",
		enabled: true,
		securityMode: "WPA2-PSK",
		password: "InitialSecretPassword!",
		hidden: false,
		...overrides,
	};
}

describe("wifi-diff", () => {
	it("creates drafts from networks with null password normalized to empty string", () => {
		const openNet = makeWifiNetwork({ password: null, enabled: false, hidden: true });
		expect(draftFromNetwork(openNet)).toEqual({
			ssid: "ZedHome_24G",
			password: "",
			enabled: false,
			hidden: true,
		});
	});

	it("computes diffs across SSID, password, status, and visibility without ever exposing raw passwords", () => {
		const originalSecret = "OldWifiSecret!2025";
		const newSecret = "BrandNewWifiSecret!2026";
		const network = makeWifiNetwork({ password: originalSecret });

		const changes = computeWifiChanges(network, {
			ssid: "  ZedHome_Updated  ",
			password: newSecret,
			enabled: false,
			hidden: true,
		});

		expect(changes).toEqual([
			{ field: "SSID Name", before: "ZedHome_24G", after: "ZedHome_Updated" },
			{
				field: "Password",
				before: "Hidden",
				after: `Updated (${newSecret.length} chars)`,
			},
			{ field: "Network Status", before: "On", after: "Off" },
			{ field: "SSID Visibility", before: "Broadcast", after: "Hidden" },
		]);

		const serialized = JSON.stringify(changes);
		expect(serialized).not.toContain(originalSecret);
		expect(serialized).not.toContain(newSecret);

		// Singular character count grammar check
		const singleCharChanges = computeWifiChanges(network, {
			...draftFromNetwork(network),
			password: "x",
		});
		expect(singleCharChanges).toEqual([
			{ field: "Password", before: "Hidden", after: "Updated (1 char)" },
		]);
		expect(JSON.stringify(singleCharChanges)).not.toContain(originalSecret);
	});

	it("deletes reverted keys cleanly in updateWifiOverrides and tracks dirty state", () => {
		const network = makeWifiNetwork();

		const step1 = updateWifiOverrides({}, network, "ssid", "NewSsid");
		expect(step1).toEqual({ ssid: "NewSsid" });

		const step2 = updateWifiOverrides(step1, network, "hidden", true);
		expect(step2).toEqual({ ssid: "NewSsid", hidden: true });

		// Reverting ssid removes the key while preserving hidden
		const step3 = updateWifiOverrides(step2, network, "ssid", network.ssid);
		expect(step3).toEqual({ hidden: true });
		expect("ssid" in step3).toBe(false);

		// Reverting a key that was never overridden returns the exact same reference
		const step4 = updateWifiOverrides(step3, network, "enabled", network.enabled);
		expect(step4).toBe(step3);

		// Evaluating clean vs dirty drafts
		const cleanEval = evaluateWifiDraft(network, {});
		expect(cleanEval.isDirty).toBe(false);
		expect(cleanEval.changes).toEqual([]);
		expect(cleanEval.ssidError).toBeNull();
		expect(cleanEval.passwordError).toBeNull();

		const dirtyInvalid = evaluateWifiDraft(network, { password: "short" });
		expect(dirtyInvalid.isDirty).toBe(true);
		expect(hasWifiChanges(network, dirtyInvalid.draft)).toBe(true);
		expect(dirtyInvalid.passwordError).not.toBeNull();
		expect(dirtyInvalid.validatedPayload).toBeNull();
	});

	it("parses AP indices and partitions primary vs additional Wi-Fi slots accurately", () => {
		expect(parseWifiApIndex("DEV.WIFI.AP1")).toBe(1);
		expect(parseWifiApIndex("DEV.WIFI.AP5")).toBe(5);
		expect(parseWifiApIndex("AP8")).toBe(8);
		expect(parseWifiApIndex("DEV.WIFI.AP0")).toBeNull();
		expect(parseWifiApIndex("SSID1")).toBeNull();

		const ap1 = makeWifiNetwork({ id: "DEV.WIFI.AP1", alias: "SSID1", band: "2.4G", ssid: "Home" });
		const ap2Disabled = makeWifiNetwork({
			id: "DEV.WIFI.AP2",
			alias: "SSID2",
			band: "2.4G",
			ssid: "Guest24",
			enabled: false,
		});
		const ap3Enabled = makeWifiNetwork({
			id: "DEV.WIFI.AP3",
			alias: "SSID3",
			band: "2.4G",
			ssid: "IoT",
			enabled: true,
		});
		const ap5 = makeWifiNetwork({ id: "DEV.WIFI.AP5", alias: "SSID5", band: "5G", ssid: "Home" });
		const ap6Disabled = makeWifiNetwork({
			id: "DEV.WIFI.AP6",
			alias: "SSID6",
			band: "5G",
			ssid: "Guest5",
			enabled: false,
		});

		const partitioned = partitionWifiNetworks([ap2Disabled, ap6Disabled, ap3Enabled, ap5, ap1]);
		expect(partitioned.primary.map((n) => n.id)).toEqual([
			"DEV.WIFI.AP1",
			"DEV.WIFI.AP5",
			"DEV.WIFI.AP3",
		]);
		expect(partitioned.additional.map((n) => n.id)).toEqual(["DEV.WIFI.AP2", "DEV.WIFI.AP6"]);
		expect(partitioned.sharedPrimarySsid).toBe("Home");

		// Distinct SSIDs across primary bands yield null sharedPrimarySsid
		const distinct = partitionWifiNetworks([
			ap1,
			makeWifiNetwork({ id: "DEV.WIFI.AP5", alias: "SSID5", band: "5G", ssid: "Home_5G" }),
		]);
		expect(distinct.sharedPrimarySsid).toBeNull();
	});
});

describe("wifi-qr", () => {
	it('escapes all ZXing special characters (\\, ;, ,, :, ") in SSID and password', () => {
		expect(escapeWifiQrField(`a\\b;c,d:e"f`)).toBe(`a\\\\b\\;c\\,d\\:e\\"f`);

		const payload = buildWifiQrPayload({
			ssid: `  Cafe\\Wifi;2,4:"Pro"  `,
			password: `P\\a;s,s:w"ord`,
			securityMode: "WPA2-PSK",
			hidden: false,
		});

		expect(payload).toBe(
			`WIFI:T:WPA;S:Cafe\\\\Wifi\\;2\\,4\\:\\"Pro\\";P:P\\\\a\\;s\\,s\\:w\\"ord;H:false;;`,
		);
	});

	it("formats open (nopass) and hidden Wi-Fi QR payloads accurately", () => {
		expect(isOpenWifiSecurity("Open")).toBe(true);
		expect(isOpenWifiSecurity("NONE")).toBe(true);
		expect(isOpenWifiSecurity("nopass")).toBe(true);
		expect(isOpenWifiSecurity("WPA2-PSK")).toBe(false);

		expect(
			buildWifiQrPayload({
				ssid: "GuestLounge",
				password: "ignored-when-open-security",
				securityMode: "Open",
				hidden: true,
			}),
		).toBe("WIFI:T:nopass;S:GuestLounge;P:;H:true;;");

		// Empty/null password also emits nopass
		expect(
			buildWifiQrPayload({
				ssid: "Lobby",
				password: null,
				securityMode: "WPA2-PSK",
				hidden: false,
			}),
		).toBe("WIFI:T:nopass;S:Lobby;P:;H:false;;");
	});

	it("builds sanitized QR download filenames", () => {
		expect(buildWifiQrFilename("Home Wi-Fi (Main)!", "5G")).toBe(
			"zeddeck-wifi-Home-Wi-Fi-Main-5GHz.png",
		);
		expect(buildWifiQrFilename("!!!", "2.4G")).toBe("zeddeck-wifi-network-2.4GHz.png");
	});
});
