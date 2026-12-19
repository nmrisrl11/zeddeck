import { describe, expect, it } from "vitest";

import {
	DEFAULT_ZTE_LUA_CAPABILITIES,
	getRouterModelLabel,
	hasRouterCapability,
	resolveRouterCapabilities,
	type RouterCapabilityKey,
} from "@/lib/router-capabilities";
import type { RouterCapabilities, RouterInfo } from "@/types/router";

const ALL_CAPABILITY_KEYS: readonly RouterCapabilityKey[] = [
	"ponOptical",
	"dhcpStaticLeases",
	"wifiNetworks",
	"wifiRadioAdvanced",
	"wifiManualRf",
	"wifiNearbyScan",
	"wlanMacFilter",
	"scheduledBlocking",
	"portForwarding",
	"urlFilter",
	"routerSecurity",
	"ddns",
	"routerDiagnostics",
	"routerLogs",
	"adminPasswordChange",
	"reboot",
];

function makeRouterInfo(overrides?: Partial<RouterInfo>): RouterInfo {
	return {
		model: "ZTE F670L",
		gatewayUrl: "https://192.168.1.1",
		firmwareVersion: "V9.0.10P1N12",
		hardwareVersion: "V9.0",
		serialNumber: "ZTEGC1234567",
		...overrides,
	};
}

describe("DEFAULT_ZTE_LUA_CAPABILITIES", () => {
	it("exposes exact adapter identity and enables all 16 capability flags", () => {
		expect(DEFAULT_ZTE_LUA_CAPABILITIES.adapterId).toBe("zte_lua_v9");
		expect(DEFAULT_ZTE_LUA_CAPABILITIES.adapterLabel).toBe("ZTE Lua/XML (V9+)");
		expect(Object.isFrozen(DEFAULT_ZTE_LUA_CAPABILITIES)).toBe(true);

		for (const key of ALL_CAPABILITY_KEYS) {
			expect(DEFAULT_ZTE_LUA_CAPABILITIES[key], `expected ${key} to be true`).toBe(true);
		}
		expect(Object.keys(DEFAULT_ZTE_LUA_CAPABILITIES)).toHaveLength(18);
	});
});

describe("resolveRouterCapabilities & hasRouterCapability", () => {
	it("falls back to DEFAULT_ZTE_LUA_CAPABILITIES when router info or capabilities are omitted", () => {
		expect(resolveRouterCapabilities(null)).toBe(DEFAULT_ZTE_LUA_CAPABILITIES);
		expect(resolveRouterCapabilities(undefined)).toBe(DEFAULT_ZTE_LUA_CAPABILITIES);
		expect(resolveRouterCapabilities(makeRouterInfo())).toBe(DEFAULT_ZTE_LUA_CAPABILITIES);

		for (const key of ALL_CAPABILITY_KEYS) {
			expect(hasRouterCapability(null, key)).toBe(true);
			expect(hasRouterCapability(undefined, key)).toBe(true);
			expect(hasRouterCapability(makeRouterInfo(), key)).toBe(true);
		}
	});

	it("returns explicit router capabilities when provided and reflects disabled flags", () => {
		const restrictedCapabilities: RouterCapabilities = {
			...DEFAULT_ZTE_LUA_CAPABILITIES,
			adapterId: "huawei_hg8145v5",
			adapterLabel: "Huawei EchoLife",
			ponOptical: false,
			wifiNearbyScan: false,
			ddns: false,
			routerLogs: false,
		};
		const info = makeRouterInfo({
			model: "HG8145V5",
			capabilities: restrictedCapabilities,
		});

		expect(resolveRouterCapabilities(info)).toBe(restrictedCapabilities);
		expect(hasRouterCapability(info, "ponOptical")).toBe(false);
		expect(hasRouterCapability(info, "wifiNearbyScan")).toBe(false);
		expect(hasRouterCapability(info, "ddns")).toBe(false);
		expect(hasRouterCapability(info, "routerLogs")).toBe(false);
		expect(hasRouterCapability(info, "wifiNetworks")).toBe(true);
		expect(hasRouterCapability(info, "reboot")).toBe(true);
	});
});

describe("getRouterModelLabel", () => {
	it("returns trimmed router model when non-empty and falls back to 'Router' otherwise", () => {
		expect(getRouterModelLabel(makeRouterInfo({ model: "ZTE F670L" }))).toBe("ZTE F670L");
		expect(getRouterModelLabel(makeRouterInfo({ model: "  F6600P  " }))).toBe("F6600P");
		expect(getRouterModelLabel(makeRouterInfo({ model: "" }))).toBe("Router");
		expect(getRouterModelLabel(makeRouterInfo({ model: "   " }))).toBe("Router");
		expect(getRouterModelLabel(null)).toBe("Router");
		expect(getRouterModelLabel(undefined)).toBe("Router");
	});
});
