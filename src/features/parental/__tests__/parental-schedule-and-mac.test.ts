import { describe, expect, it } from "vitest";

import {
	ALL_DAYS_MASK,
	ALWAYS_END_TIME,
	ALWAYS_START_TIME,
	areParentalRulesEqual,
	buildDefaultRuleName,
	buildMacRuleMap,
	clampUtf8Bytes,
	formatDaysMask,
	formatRuleActionLabel,
	formatRuleCount,
	formatRuleSchedule,
	isAlwaysBlockSchedule,
	MAX_RULE_NAME_BYTES,
	PARENTAL_DAY_OPTIONS,
	toParentalControlPayload,
	WEEKDAYS_MASK,
	WEEKENDS_MASK,
} from "@/features/parental/scheduled-blocking/parental-schedule";
import {
	areWlanRulesEqual,
	buildActiveWlanBanRulesByMac,
	buildAllWlanRulesByMac,
	buildPairedRuleName,
	formatDeviceBlockTooltip,
	formatWlanFilterModeLabel,
	inferRuleBand,
	isDeviceBlockedByAny,
	partitionWlanPolicies,
} from "@/features/parental/mac-filter/wlan-mac-helpers";
import { getUtf8ByteLength } from "@/lib/validators";
import type {
	ParentalControlRule,
	WifiNetwork,
	WlanMacFilterPolicy,
	WlanMacFilterRule,
	WlanMacFilterState,
} from "@/types/router";

function makeParentalRule(overrides: Partial<ParentalControlRule> = {}): ParentalControlRule {
	return {
		id: "IGD.PC1",
		name: "Kids Tablet",
		macAddress: "AA:BB:CC:DD:EE:01",
		enabled: true,
		daysMask: ALL_DAYS_MASK,
		startTime: ALWAYS_START_TIME,
		endTime: ALWAYS_END_TIME,
		action: "block_internet",
		...overrides,
	};
}

describe("parental-schedule", () => {
	it("matches ZTE 7-day bitmask constants (Sun=64..Sat=1, Everyday=127, Weekdays=62, Weekends=65)", () => {
		const bitsByShort = Object.fromEntries(PARENTAL_DAY_OPTIONS.map((d) => [d.short, d.bit]));
		expect(bitsByShort).toEqual({
			Sun: 64,
			Mon: 32,
			Tue: 16,
			Wed: 8,
			Thu: 4,
			Fri: 2,
			Sat: 1,
		});

		const sumAll = PARENTAL_DAY_OPTIONS.reduce((acc, day) => acc | day.bit, 0);
		expect(sumAll).toBe(ALL_DAYS_MASK);
		expect(ALL_DAYS_MASK).toBe(127);
		expect(32 | 16 | 8 | 4 | 2).toBe(WEEKDAYS_MASK);
		expect(64 | 1).toBe(WEEKENDS_MASK);
	});

	it("formats preset and custom day masks and schedules cleanly", () => {
		expect(formatDaysMask(ALL_DAYS_MASK)).toBe("Daily");
		expect(formatDaysMask(WEEKDAYS_MASK)).toBe("Weekdays");
		expect(formatDaysMask(WEEKENDS_MASK)).toBe("Weekends");
		expect(formatDaysMask(32 | 8 | 2)).toBe("Mon, Wed, Fri");
		expect(formatDaysMask(0)).toBe("Custom");

		expect(isAlwaysBlockSchedule(127, "00:00", "23:59")).toBe(true);
		expect(isAlwaysBlockSchedule(62, "00:00", "23:59")).toBe(false);
		expect(isAlwaysBlockSchedule(127, "08:00", "23:59")).toBe(false);

		expect(
			formatRuleSchedule({ daysMask: ALL_DAYS_MASK, startTime: "00:00", endTime: "23:59" }),
		).toEqual({
			label: "Always (24/7)",
			timeRange: null,
			isAlways: true,
		});

		expect(
			formatRuleSchedule({ daysMask: WEEKDAYS_MASK, startTime: "21:00", endTime: "23:30" }),
		).toEqual({
			label: "Weekdays",
			timeRange: "21:00–23:30",
			isAlways: false,
		});

		expect(formatRuleActionLabel("block_internet")).toBe("Block Internet");
		expect(formatRuleActionLabel("url_blacklist")).toBe("URL Blacklist");
		expect(formatRuleActionLabel("url_whitelist")).toBe("URL Whitelist");
		expect(formatRuleCount(1)).toBe("1 rule");
		expect(formatRuleCount(3)).toBe("3 rules");
	});

	it("clamps UTF-8 strings cleanly on code-point boundaries and builds default rule names", () => {
		// 11 CJK characters (33 bytes) clamped to 32 bytes -> 10 CJK chars (30 bytes)
		const clampedCjk = clampUtf8Bytes("家长控制规则名称超长了", MAX_RULE_NAME_BYTES);
		expect(clampedCjk).toBe("家长控制规则名称超长");
		expect(getUtf8ByteLength(clampedCjk)).toBeLessThanOrEqual(MAX_RULE_NAME_BYTES);

		// Emoji (4 bytes each): 9 emoji (36 bytes) -> 8 emoji (32 bytes)
		const clampedEmoji = clampUtf8Bytes("📱".repeat(9), MAX_RULE_NAME_BYTES);
		expect(clampedEmoji).toBe("📱".repeat(8));
		expect(getUtf8ByteLength(clampedEmoji)).toBe(32);

		expect(
			buildDefaultRuleName(
				{ hostname: "android-tv", macAddress: "aa:bb:cc:dd:ee:01" },
				"  TV\nBox ",
			),
		).toBe("TV Box");
		expect(
			buildDefaultRuleName({ hostname: "   ", macAddress: "aa:bb:cc:dd:ee:01" }, undefined),
		).toBe("Device EE01");
		expect(buildDefaultRuleName({ hostname: "", macAddress: "" }, undefined)).toBe(
			"Blocked Device",
		);

		const rule = makeParentalRule();
		expect(toParentalControlPayload(rule, { enabled: false })).toEqual({
			id: rule.id,
			name: rule.name,
			macAddress: rule.macAddress,
			enabled: false,
			daysMask: rule.daysMask,
			startTime: rule.startTime,
			endTime: rule.endTime,
		});
	});

	it("indexes rules by normalized MAC prioritizing enabled internet-blocking rules", () => {
		const disabledUrl = makeParentalRule({
			id: "r1",
			macAddress: "aa:bb:cc:dd:ee:01",
			enabled: false,
			action: "url_blacklist",
		});
		const disabledBlock = makeParentalRule({
			id: "r2",
			macAddress: "AA:BB:CC:DD:EE:01",
			enabled: false,
			action: "block_internet",
		});
		const enabledUrl = makeParentalRule({
			id: "r3",
			macAddress: "aa:bb:cc:dd:ee:01",
			enabled: true,
			action: "url_whitelist",
		});
		const enabledBlock = makeParentalRule({
			id: "r4",
			macAddress: "AA:BB:CC:DD:EE:01",
			enabled: true,
			action: "block_internet",
		});

		const map = buildMacRuleMap([disabledUrl, disabledBlock, enabledUrl, enabledBlock]);
		expect(map.get("AA:BB:CC:DD:EE:01")?.id).toBe("r4");

		// Even when highest priority appears first, lower priority does not overwrite it
		const reverseMap = buildMacRuleMap([enabledBlock, enabledUrl, disabledBlock, disabledUrl]);
		expect(reverseMap.get("AA:BB:CC:DD:EE:01")?.id).toBe("r4");

		// Disabled block beats disabled URL rule
		const disabledMap = buildMacRuleMap([disabledUrl, disabledBlock]);
		expect(disabledMap.get("AA:BB:CC:DD:EE:01")?.id).toBe("r2");
	});

	it("detects schedule, action, enabled, and metadata changes in areParentalRulesEqual", () => {
		const base = makeParentalRule();
		const clone = makeParentalRule();

		expect(areParentalRulesEqual(undefined, undefined)).toBe(true);
		expect(areParentalRulesEqual(base, undefined)).toBe(false);
		expect(areParentalRulesEqual(base, clone)).toBe(true);
		expect(areParentalRulesEqual(base, { ...base, daysMask: WEEKDAYS_MASK })).toBe(false);
		expect(areParentalRulesEqual(base, { ...base, startTime: "08:00" })).toBe(false);
		expect(areParentalRulesEqual(base, { ...base, endTime: "22:00" })).toBe(false);
		expect(areParentalRulesEqual(base, { ...base, action: "url_blacklist" })).toBe(false);
		expect(areParentalRulesEqual(base, { ...base, enabled: false })).toBe(false);
		expect(areParentalRulesEqual(base, { ...base, name: "Renamed" })).toBe(false);
	});
});

describe("wlan-mac-helpers", () => {
	it("builds paired primary-band MAC rule names clamped strictly to 32 UTF-8 bytes", () => {
		expect(buildPairedRuleName("Kids iPad", "-A")).toBe("Kids iPad-A");
		expect(buildPairedRuleName("   ", "-B")).toBe("Device-B");

		const longAscii = "A".repeat(40);
		const pairedAscii = buildPairedRuleName(longAscii, "-A");
		expect(pairedAscii).toBe(`${"A".repeat(30)}-A`);
		expect(getUtf8ByteLength(pairedAscii)).toBe(32);

		// 12 CJK chars = 36 bytes -> clamped to 30 bytes (10 CJK chars) + "-B" (2 bytes) = 32 bytes
		const pairedCjk = buildPairedRuleName("家庭无线路由器过滤设备名", "-B");
		expect(pairedCjk).toBe("家庭无线路由器过滤设-B");
		expect(getUtf8ByteLength(pairedCjk)).toBe(32);

		// 10 4-byte emoji = 40 bytes -> clamped to 28 bytes (7 emoji) + "-A" (2 bytes) = 30 bytes
		const pairedEmoji = buildPairedRuleName("🎮".repeat(10), "-A");
		expect(pairedEmoji).toBe(`${"🎮".repeat(7)}-A`);
		expect(getUtf8ByteLength(pairedEmoji)).toBeLessThanOrEqual(MAX_RULE_NAME_BYTES);
	});

	it("partitions WLAN policies, infers rule bands, and maps active ban rules cleanly", () => {
		expect(formatWlanFilterModeLabel("disabled")).toBe("No Filter");
		expect(formatWlanFilterModeLabel("ban")).toBe("Black List");
		expect(formatWlanFilterModeLabel("allow")).toBe("White List");

		const policies: WlanMacFilterPolicy[] = [
			{ ssidId: "DEV.WIFI.AP1", alias: "SSID1", band: "2.4G", mode: "ban" },
			{ ssidId: "DEV.WIFI.AP2", alias: "SSID2", band: "2.4G", mode: "disabled" },
			{ ssidId: "DEV.WIFI.AP5", alias: "SSID5", band: "5G", mode: "allow" },
			{ ssidId: "DEV.WIFI.AP6", alias: "SSID6", band: "5G", mode: "disabled" },
		];
		const wifiNetworks: WifiNetwork[] = [
			{
				id: "DEV.WIFI.AP1",
				pskId: null,
				alias: "SSID1",
				band: "2.4G",
				ssid: "Home",
				enabled: true,
				securityMode: "WPA2-PSK",
				password: null,
				hidden: false,
			},
			{
				id: "DEV.WIFI.AP5",
				pskId: null,
				alias: "SSID5",
				band: "5G",
				ssid: "Home",
				enabled: true,
				securityMode: "WPA2-PSK",
				password: null,
				hidden: false,
			},
		];

		const partitioned = partitionWlanPolicies(policies, wifiNetworks);
		expect(partitioned.primary24g?.ssidId).toBe("DEV.WIFI.AP1");
		expect(partitioned.primary5g?.ssidId).toBe("DEV.WIFI.AP5");
		expect(partitioned.primary.map((p) => p.ssidId)).toEqual(["DEV.WIFI.AP1", "DEV.WIFI.AP5"]);
		expect(partitioned.secondary.map((p) => p.ssidId)).toEqual(["DEV.WIFI.AP2", "DEV.WIFI.AP6"]);

		const policyById = new Map(policies.map((p) => [p.ssidId, p]));
		expect(inferRuleBand({ ssidId: "DEV.WIFI.AP5", ssidAlias: "SSID5" }, policyById)).toBe("5G");
		expect(inferRuleBand({ ssidId: "UNKNOWN", ssidAlias: "SSID6" }, policyById)).toBe("5G");
		expect(inferRuleBand({ ssidId: "UNKNOWN", ssidAlias: "SSID2" }, policyById)).toBe("2.4G");

		const banRule: WlanMacFilterRule = {
			id: "ACL1",
			name: "Phone-A",
			ssidId: "DEV.WIFI.AP1",
			ssidAlias: "SSID1",
			macAddress: "aa:bb:cc:dd:ee:09",
		};
		const allowRule: WlanMacFilterRule = {
			id: "ACL2",
			name: "Phone-B",
			ssidId: "DEV.WIFI.AP5",
			ssidAlias: "SSID5",
			macAddress: "AA:BB:CC:DD:EE:09",
		};
		const state: WlanMacFilterState = { policies, rules: [banRule, allowRule] };

		// Only rules on "ban" policies count as active WLAN ban rules
		const activeBans = buildActiveWlanBanRulesByMac(state);
		expect(activeBans.get("AA:BB:CC:DD:EE:09")).toEqual([banRule]);

		const allRules = buildAllWlanRulesByMac(state);
		expect(allRules.get("AA:BB:CC:DD:EE:09")).toEqual([banRule, allowRule]);

		const enabledParental = makeParentalRule({ enabled: true });
		expect(isDeviceBlockedByAny(enabledParental, undefined)).toBe(true);
		expect(isDeviceBlockedByAny(undefined, [banRule])).toBe(true);
		expect(isDeviceBlockedByAny(makeParentalRule({ enabled: false }), [])).toBe(false);

		expect(formatDeviceBlockTooltip(enabledParental, [banRule])).toContain("Wi-Fi Blacklist");
		expect(formatDeviceBlockTooltip(undefined, [banRule])).toContain("Wi-Fi Blacklist");
		expect(formatDeviceBlockTooltip(enabledParental, undefined)).toContain("scheduled");
		expect(formatDeviceBlockTooltip(undefined, undefined)).toContain("Block device");

		expect(areWlanRulesEqual([banRule], [{ ...banRule }])).toBe(true);
		expect(areWlanRulesEqual([banRule], [{ ...banRule, name: "Changed" }])).toBe(false);
		expect(areWlanRulesEqual([banRule], [banRule, allowRule])).toBe(false);
	});
});
