import { describe, expect, it } from "vitest";

import {
	clampUtf8Bytes,
	countMacHexChars,
	formatMacAddressInput,
	getAdminPasswordChecks,
	getUtf8ByteLength,
	hasNonPrintableAscii,
	MAX_LOGIN_PATH_LENGTH,
	MAX_USERNAME_LENGTH,
	normalizeGatewayUrlInput,
	normalizeLoginPath,
	stripControlChars,
	validateAdminPassword,
	validateAdminPasswordChange,
	validateBandSteeringConfig,
	validateDdnsUpdatePayload,
	validateDhcpStaticLeasePayload,
	validateDiagnosticTarget,
	validateDmzPayload,
	validateFirewallConfigPayload,
	validateGatewayUrl,
	validateLoginPath,
	validateMacAddress,
	validateMaxClients,
	validateParentalControlPayload,
	validateParentalSchedule,
	validatePortForwardingLanIp,
	validatePortForwardingName,
	validatePortForwardingPayload,
	validatePortRange,
	validateProfileName,
	validateRemoteHostBounds,
	validateRssiLimit,
	validateRuleName,
	validateSsid,
	validateTimeHhmm,
	validateUpnpConfigPayload,
	validateUrlFilterRulePayload,
	validateUsername,
	validateWifiPassword,
	validateWifiRadioSchedule,
	validateWifiRfPayload,
	validateWifiUpdate,
	validateWlanMacFilterRule,
	validateWpaPassphrase,
} from "@/lib/validators";

describe("formatMacAddressInput & countMacHexChars", () => {
	it("auto-formats typed and pasted MAC inputs into uppercase colon pairs without trailing colons", () => {
		expect(formatMacAddressInput("")).toBe("");
		expect(formatMacAddressInput("a")).toBe("A");
		expect(formatMacAddressInput("aa")).toBe("AA");
		expect(formatMacAddressInput("aab")).toBe("AA:B");
		expect(formatMacAddressInput("aabb")).toBe("AA:BB");
		expect(formatMacAddressInput("aabbc")).toBe("AA:BB:C");
		expect(formatMacAddressInput("aabbccddeeff")).toBe("AA:BB:CC:DD:EE:FF");

		// Backspace from "AA:B" -> "AA:" cleanly collapses back to "AA"
		expect(formatMacAddressInput("AA:")).toBe("AA");
		expect(formatMacAddressInput("AA:BB:")).toBe("AA:BB");

		// Paste variants: dash-separated, Cisco dot-separated, spaces, non-hex noise, overlong
		expect(formatMacAddressInput("aa-bb-cc-dd-ee-ff")).toBe("AA:BB:CC:DD:EE:FF");
		expect(formatMacAddressInput("aabb.ccdd.eeff")).toBe("AA:BB:CC:DD:EE:FF");
		expect(formatMacAddressInput("  02 1a-2b:3c.4d 5e  ")).toBe("02:1A:2B:3C:4D:5E");
		expect(formatMacAddressInput("zz12g34!56")).toBe("12:34:56");
		expect(formatMacAddressInput("001122334455667788")).toBe("00:11:22:33:44:55");
	});

	it("counts hexadecimal characters accurately", () => {
		expect(countMacHexChars("")).toBe(0);
		expect(countMacHexChars("AA:BB:C")).toBe(5);
		expect(countMacHexChars("AA:BB:CC:DD:EE:FF")).toBe(12);
		expect(countMacHexChars("zz--::!!")).toBe(0);
		expect(countMacHexChars("aa-bb-cc-dd-ee-ff-00")).toBe(14);
	});
});

describe("normalizeGatewayUrlInput", () => {
	it("prefixes https:// for bare private RFC1918 IPv4 and loopback addresses with optional port", () => {
		expect(normalizeGatewayUrlInput("192.168.1.1")).toBe("https://192.168.1.1");
		expect(normalizeGatewayUrlInput("  192.168.0.254/  ")).toBe("https://192.168.0.254");
		expect(normalizeGatewayUrlInput("10.0.0.1:8443")).toBe("https://10.0.0.1:8443");
		expect(normalizeGatewayUrlInput("172.16.0.1")).toBe("https://172.16.0.1");
		expect(normalizeGatewayUrlInput("172.31.255.254")).toBe("https://172.31.255.254");
		expect(normalizeGatewayUrlInput("127.0.0.1:8080")).toBe("https://127.0.0.1:8080");
	});

	it("preserves explicit schemes and never auto-prefixes public IPs, invalid ports, or hostnames", () => {
		expect(normalizeGatewayUrlInput("  http://192.168.1.1///  ")).toBe("http://192.168.1.1");
		expect(normalizeGatewayUrlInput("https://192.168.1.1")).toBe("https://192.168.1.1");
		expect(normalizeGatewayUrlInput("")).toBe("");
		expect(normalizeGatewayUrlInput("8.8.8.8")).toBe("8.8.8.8");
		expect(normalizeGatewayUrlInput("172.32.0.1")).toBe("172.32.0.1");
		expect(normalizeGatewayUrlInput("192.168.1.1:99999")).toBe("192.168.1.1:99999");
		expect(normalizeGatewayUrlInput("192.168.1.1:0")).toBe("192.168.1.1:0");
		expect(normalizeGatewayUrlInput("router.local")).toBe("router.local");
	});
});

describe("stripControlChars, getUtf8ByteLength, clampUtf8Bytes, hasNonPrintableAscii", () => {
	it("strips Unicode control characters while preserving regular spaces and Unicode text", () => {
		expect(stripControlChars("Kids\nTablet\t1\x00\x7f")).toBe("KidsTablet1");
		expect(stripControlChars("  Home Wi-Fi 📶  ")).toBe("  Home Wi-Fi 📶  ");
	});

	it("clamps strings cleanly on UTF-8 code-point boundaries without trimming live spaces", () => {
		expect(clampUtf8Bytes("Hello ", 32)).toBe("Hello ");
		expect(clampUtf8Bytes("A".repeat(40), 32)).toBe("A".repeat(32));
		// 11 CJK chars (33 bytes) clamped to 32 bytes -> 10 CJK chars (30 bytes)
		const clampedCjk = clampUtf8Bytes("网络名称测试无线路由器", 32);
		expect(clampedCjk).toBe("网络名称测试无线路由");
		expect(getUtf8ByteLength(clampedCjk)).toBe(30);

		// 9 4-byte emoji (36 bytes) clamped to 32 bytes -> 8 emoji (32 bytes)
		const clampedEmoji = clampUtf8Bytes("📶".repeat(9), 32);
		expect(clampedEmoji).toBe("📶".repeat(8));
		expect(getUtf8ByteLength(clampedEmoji)).toBe(32);

		expect(clampUtf8Bytes("abc", 0)).toBe("");
	});

	it("detects non-printable ASCII and non-ASCII Unicode characters", () => {
		expect(hasNonPrintableAscii("")).toBe(false);
		expect(hasNonPrintableAscii("Pass phrase !~#09Az")).toBe(false);
		expect(hasNonPrintableAscii("päss")).toBe(true);
		expect(hasNonPrintableAscii("pass📶")).toBe(true);
		expect(hasNonPrintableAscii("pass\tword")).toBe(true);
		expect(hasNonPrintableAscii("pass\nword")).toBe(true);
		expect(hasNonPrintableAscii("pass\x7fword")).toBe(true);
	});
});

describe("validateGatewayUrl", () => {
	it("accepts RFC1918 private LAN addresses, loopback, custom ports, and normalizes trailing slashes", () => {
		expect(validateGatewayUrl("https://192.168.1.1")).toEqual({
			valid: true,
			value: "https://192.168.1.1",
		});
		expect(validateGatewayUrl("  http://192.168.0.254///  ")).toEqual({
			valid: true,
			value: "http://192.168.0.254",
		});
		expect(validateGatewayUrl("https://10.0.0.1:8443/")).toEqual({
			valid: true,
			value: "https://10.0.0.1:8443",
		});
		expect(validateGatewayUrl("http://172.16.0.1")).toEqual({
			valid: true,
			value: "http://172.16.0.1",
		});
		expect(validateGatewayUrl("https://172.31.255.254:8080")).toEqual({
			valid: true,
			value: "https://172.31.255.254:8080",
		});
		expect(validateGatewayUrl("http://127.0.0.1:3000/")).toEqual({
			valid: true,
			value: "http://127.0.0.1:3000",
		});
	});

	it("rejects empty, malformed, public IPs, out-of-range 172.x, domains, and non-loopback 127.x", () => {
		const rejectedInputs = [
			"",
			"   ",
			"not-a-url",
			"https://8.8.8.8",
			"https://1.1.1.1",
			"https://172.15.0.1",
			"https://172.32.0.1",
			"https://127.0.0.2",
			"https://example.com",
			"https://router.local",
			"https://localhost",
			"https://[::1]",
			"https://192.168.1.256",
		];

		for (const input of rejectedInputs) {
			const result = validateGatewayUrl(input);
			expect(result.valid, `expected "${input}" to be rejected`).toBe(false);
		}
	});

	it("rejects unsupported schemes, embedded credentials, paths, queries, and fragments", () => {
		const rejectedInputs = [
			"ftp://192.168.1.1",
			"javascript:alert(1)",
			"file:///192.168.1.1",
			"https://admin:pass@192.168.1.1",
			"https://admin@192.168.1.1",
			"https://192.168.1.1/login",
			"https://192.168.1.1?next=1",
			"https://192.168.1.1#top",
			"https://192.168.1.1/?",
			"https://192.168.1.1/#",
		];

		for (const input of rejectedInputs) {
			const result = validateGatewayUrl(input);
			expect(result.valid, `expected "${input}" to be rejected`).toBe(false);
		}
	});
});

describe("normalizeLoginPath & validateLoginPath", () => {
	it("normalizes empty, whitespace, root slash, and trailing slash paths cleanly", () => {
		expect(normalizeLoginPath(null)).toBeNull();
		expect(normalizeLoginPath(undefined)).toBeNull();
		expect(normalizeLoginPath("")).toBeNull();
		expect(normalizeLoginPath("   ")).toBeNull();
		expect(normalizeLoginPath("/")).toBeNull();
		expect(normalizeLoginPath("  /  ")).toBeNull();
		expect(normalizeLoginPath("/PLDTadminLogin")).toBe("/PLDTadminLogin");
		expect(normalizeLoginPath("  /PLDTadminLogin/  ")).toBe("/PLDTadminLogin");
		expect(normalizeLoginPath("/fh/")).toBe("/fh");
		expect(normalizeLoginPath("/isp/admin-1_v2/")).toBe("/isp/admin-1_v2");
		// Preserves duplicate slashes and control chars so validation rejects them instead of collapsing
		expect(normalizeLoginPath("//")).toBe("//");
		expect(normalizeLoginPath("/a//")).toBe("/a//");
		expect(normalizeLoginPath("/PLDTadminLogin\n")).toBe("/PLDTadminLogin\n");
		expect(normalizeLoginPath("\t")).toBe("\t");
	});

	it("accepts null, empty, root slash, and valid custom login portal paths up to 64 chars", () => {
		const validInputs: ReadonlyArray<string | null | undefined> = [
			null,
			undefined,
			"",
			"   ",
			"/",
			" / ",
			"/PLDTadminLogin",
			"/PLDTadminLogin/",
			"  /fh  ",
			"/isp/admin-1_v2",
			"/a/b/c",
			`/${"a".repeat(MAX_LOGIN_PATH_LENGTH - 1)}`,
			`/${"a".repeat(MAX_LOGIN_PATH_LENGTH - 1)}/`,
		];

		for (const input of validInputs) {
			expect(validateLoginPath(input), `expected ${String(input)} to be valid`).toBeNull();
		}
	});

	it("rejects paths without leading slash, >64 chars, traversal, duplicate slashes, query/fragment, whitespace, control chars, or disallowed characters", () => {
		const rejectedInputs = [
			"PLDTadminLogin",
			"fh/",
			`/${"a".repeat(MAX_LOGIN_PATH_LENGTH)}`,
			"/..",
			"/a/../b",
			"//",
			"///",
			"/a//b",
			"/PLDTadminLogin//",
			"/login?next=1",
			"/login#top",
			"/PLDT admin",
			"/PLDT\tadmin",
			"/PLDT\nadmin",
			"/PLDT\radmin",
			"/PLDTadminLogin\n",
			"/PLDTadminLogin\r",
			"\t/PLDTadminLogin",
			"\t",
			"\n",
			"/\n",
			"/PLDT\x00admin",
			"/PLDT\x7fadmin",
			"\x00",
			"/index.html",
			"/admin%20login",
			"/admin\\login",
			"/admin@isp",
			"/adminñ",
		];

		for (const input of rejectedInputs) {
			const error = validateLoginPath(input);
			expect(error, `expected "${input}" to be rejected`).not.toBeNull();
			expect(typeof error).toBe("string");
		}
	});
});

describe("validateUsername", () => {
	it("validates login usernames (1–64 chars, trimmed, no control chars)", () => {
		expect(validateUsername("  admin  ")).toEqual({ valid: true, value: "admin" });
		expect(validateUsername("a".repeat(MAX_USERNAME_LENGTH)).valid).toBe(true);
		expect(validateUsername("").valid).toBe(false);
		expect(validateUsername("   ").valid).toBe(false);
		expect(validateUsername("a".repeat(MAX_USERNAME_LENGTH + 1)).valid).toBe(false);
		expect(validateUsername("admin\n1").valid).toBe(false);
	});
});

describe("validateSsid & validateRuleName", () => {
	it("accepts valid ASCII and UTF-8 SSIDs up to 32 bytes and trims surrounding whitespace", () => {
		expect(validateSsid("  HomeWiFi-5G  ")).toEqual({ valid: true, value: "HomeWiFi-5G" });

		const exact32Ascii = "A".repeat(32);
		expect(validateSsid(exact32Ascii)).toEqual({ valid: true, value: exact32Ascii });

		// 10 CJK characters = 30 UTF-8 bytes (3 bytes each)
		const cjk30Bytes = "网络名称测试无线路由";
		expect(validateSsid(cjk30Bytes)).toEqual({ valid: true, value: cjk30Bytes });

		// 8 4-byte emoji = 32 UTF-8 bytes
		const emoji32Bytes = "📶".repeat(8);
		expect(validateSsid(emoji32Bytes)).toEqual({ valid: true, value: emoji32Bytes });
	});

	it("rejects empty/whitespace, >32 UTF-8 bytes (ASCII, CJK, emoji), and control characters", () => {
		expect(validateSsid("").valid).toBe(false);
		expect(validateSsid("    ").valid).toBe(false);
		expect(validateSsid("A".repeat(33)).valid).toBe(false);
		// 11 CJK chars = 33 UTF-8 bytes
		expect(validateSsid("网络名称测试无线路由器").valid).toBe(false);
		// 8 emoji (32 bytes) + 1 ASCII byte = 33 bytes
		expect(validateSsid(`${"📶".repeat(8)}a`).valid).toBe(false);
		// Control chars
		expect(validateSsid("Home\x00WiFi").valid).toBe(false);
		expect(validateSsid("Home\nWiFi").valid).toBe(false);
		expect(validateSsid("Home\tWiFi").valid).toBe(false);
	});

	it("validates rule names with the same 1–32 UTF-8 byte boundary", () => {
		expect(validateRuleName("  Kids Tablet  ")).toEqual({ valid: true, value: "Kids Tablet" });
		expect(validateRuleName("").valid).toBe(false);
		expect(validateRuleName("R".repeat(33)).valid).toBe(false);
		expect(validateRuleName("家长控制规则名称超长了").valid).toBe(false);
		expect(validateRuleName("Bad\nName").valid).toBe(false);
	});
});

describe("validateWpaPassphrase & validateWifiPassword", () => {
	it("accepts 8 to 63 printable ASCII characters including spaces", () => {
		expect(validateWpaPassphrase("12345678")).toEqual({ valid: true, value: "12345678" });
		expect(validateWifiPassword("Pass phrase !~#")).toEqual({
			valid: true,
			value: "Pass phrase !~#",
		});
		const max63 = "P".repeat(63);
		expect(validateWpaPassphrase(max63)).toEqual({ valid: true, value: max63 });
	});

	it("flags non-ASCII characters immediately even below 8 characters, and enforces 8–63 length", () => {
		const nonAsciiShort = validateWifiPassword("päss");
		expect(nonAsciiShort.valid).toBe(false);
		if (!nonAsciiShort.valid) {
			expect(nonAsciiShort.error).toContain("printable ASCII");
		}

		expect(validateWpaPassphrase("").valid).toBe(false);
		expect(validateWpaPassphrase("1234567").valid).toBe(false);
		expect(validateWpaPassphrase("P".repeat(64)).valid).toBe(false);
		expect(validateWpaPassphrase("passwörd123").valid).toBe(false);
		expect(validateWpaPassphrase("password📶1").valid).toBe(false);
		expect(validateWpaPassphrase("pass\tword1").valid).toBe(false);
		expect(validateWpaPassphrase("pass\nword1").valid).toBe(false);
		expect(validateWpaPassphrase("pass\x7fword1").valid).toBe(false);
	});
});

describe("validateWifiUpdate", () => {
	it("normalizes valid payload fields and propagates sub-validator errors", () => {
		expect(
			validateWifiUpdate({
				id: " DEV.WIFI.AP1 ",
				ssid: "  ZedNet  ",
				password: "TestPassword123",
				enabled: true,
				hidden: false,
			}),
		).toEqual({
			valid: true,
			value: {
				id: "DEV.WIFI.AP1",
				ssid: "ZedNet",
				password: "TestPassword123",
				enabled: true,
				hidden: false,
			},
		});

		expect(
			validateWifiUpdate({
				id: "   ",
				ssid: "ZedNet",
				password: "TestPassword123",
				enabled: true,
				hidden: false,
			}).valid,
		).toBe(false);

		expect(
			validateWifiUpdate({
				id: "DEV.WIFI.AP1",
				ssid: "",
				password: "TestPassword123",
				enabled: true,
				hidden: false,
			}).valid,
		).toBe(false);

		expect(
			validateWifiUpdate({
				id: "DEV.WIFI.AP1",
				ssid: "ZedNet",
				password: "short",
				enabled: true,
				hidden: false,
			}).valid,
		).toBe(false);
	});
});

describe("validateMacAddress", () => {
	it("normalizes colon and dash MAC formats to uppercase colon-separated form", () => {
		expect(validateMacAddress("aa:bb:cc:dd:ee:01")).toEqual({
			valid: true,
			value: "AA:BB:CC:DD:EE:01",
		});
		expect(validateMacAddress("  1a-2b-3c-4d-5e-6f  ")).toEqual({
			valid: true,
			value: "1A:2B:3C:4D:5E:6F",
		});
	});

	it("provides actionable messages for incomplete, invalid hex, all-zero, and broadcast MACs", () => {
		const incomplete = validateMacAddress("AA:BB:CC");
		expect(incomplete.valid).toBe(false);
		if (!incomplete.valid) {
			expect(incomplete.error).toContain("6 of 12");
		}

		const invalidHex = validateMacAddress("GG:BB:CC:DD:EE:01");
		expect(invalidHex.valid).toBe(false);
		if (!invalidHex.valid) {
			expect(invalidHex.error).toContain("hex");
		}

		const zero = validateMacAddress("00:00:00:00:00:00");
		expect(zero.valid).toBe(false);
		if (!zero.valid) {
			expect(zero.error).toContain("All-zero");
		}

		const broadcast = validateMacAddress("ff:ff:ff:ff:ff:ff");
		expect(broadcast.valid).toBe(false);
		if (!broadcast.valid) {
			expect(broadcast.error).toContain("Broadcast");
		}
	});

	it("rejects empty, zero, broadcast, mixed separators, and malformed MAC addresses", () => {
		const rejected = [
			"",
			"   ",
			"00:00:00:00:00:00",
			"00-00-00-00-00-00",
			"ff:ff:ff:ff:ff:ff",
			"FF-FF-FF-FF-FF-FF",
			"AA:BB-CC:DD:EE:01",
			"AABBCCDDEE01",
			"AA:BB:CC:DD:EE",
			"AA:BB:CC:DD:EE:01:02",
			"GG:BB:CC:DD:EE:01",
			"A:BB:CC:DD:EE:01",
		];

		for (const input of rejected) {
			expect(validateMacAddress(input).valid, `expected "${input}" to be rejected`).toBe(false);
		}
	});
});

describe("validateParentalSchedule & validateParentalControlPayload", () => {
	it("validates custom days mask and time range directly", () => {
		expect(validateParentalSchedule(62, "8:30", "21:00")).toEqual({
			valid: true,
			value: { daysMask: 62, startTime: "08:30", endTime: "21:00" },
		});
		expect(validateParentalSchedule(0, "08:00", "21:00").valid).toBe(false);
		expect(validateParentalSchedule(127, "22:00", "22:00").valid).toBe(false);
		expect(validateParentalSchedule(127, "22:00", "08:00").valid).toBe(false);
	});

	const validBase = {
		id: null,
		name: "  Kids Tablet  ",
		macAddress: "aa-bb-cc-dd-ee-01",
		enabled: true,
		daysMask: 127,
		startTime: "9:05",
		endTime: "21:30",
	};

	it("normalizes valid create and update payloads", () => {
		expect(validateParentalControlPayload(validBase)).toEqual({
			valid: true,
			value: {
				id: null,
				name: "Kids Tablet",
				macAddress: "AA:BB:CC:DD:EE:01",
				enabled: true,
				daysMask: 127,
				startTime: "09:05",
				endTime: "21:30",
			},
		});

		expect(validateParentalControlPayload({ ...validBase, id: "  IGD.PC1  " })).toEqual({
			valid: true,
			value: {
				id: "IGD.PC1",
				name: "Kids Tablet",
				macAddress: "AA:BB:CC:DD:EE:01",
				enabled: true,
				daysMask: 127,
				startTime: "09:05",
				endTime: "21:30",
			},
		});
	});

	it("rejects empty update ID, invalid name byte limits, invalid daysMask, and invalid time ranges", () => {
		expect(validateParentalControlPayload({ ...validBase, id: "   " }).valid).toBe(false);
		expect(validateParentalControlPayload({ ...validBase, name: "   " }).valid).toBe(false);
		expect(validateParentalControlPayload({ ...validBase, name: "X".repeat(33) }).valid).toBe(
			false,
		);
		// 11 CJK characters = 33 UTF-8 bytes
		expect(
			validateParentalControlPayload({ ...validBase, name: "家长控制规则名称超长了" }).valid,
		).toBe(false);
		expect(validateParentalControlPayload({ ...validBase, name: "Bad\nName" }).valid).toBe(false);
		expect(
			validateParentalControlPayload({ ...validBase, macAddress: "00:00:00:00:00:00" }).valid,
		).toBe(false);

		// daysMask bounds
		expect(validateParentalControlPayload({ ...validBase, daysMask: 0 }).valid).toBe(false);
		expect(validateParentalControlPayload({ ...validBase, daysMask: 128 }).valid).toBe(false);
		expect(validateParentalControlPayload({ ...validBase, daysMask: -1 }).valid).toBe(false);
		expect(validateParentalControlPayload({ ...validBase, daysMask: 1.5 }).valid).toBe(false);

		// startTime / endTime format & ordering
		expect(validateParentalControlPayload({ ...validBase, startTime: "24:00" }).valid).toBe(false);
		expect(validateParentalControlPayload({ ...validBase, endTime: "12:60" }).valid).toBe(false);
		expect(validateParentalControlPayload({ ...validBase, startTime: "invalid" }).valid).toBe(
			false,
		);
		expect(
			validateParentalControlPayload({ ...validBase, startTime: "12:00", endTime: "12:00" }).valid,
		).toBe(false);
		expect(
			validateParentalControlPayload({ ...validBase, startTime: "22:00", endTime: "06:00" }).valid,
		).toBe(false);
	});
});

describe("validateWlanMacFilterRule", () => {
	const validRule = {
		id: null,
		name: "  Guest Phone  ",
		ssidId: " DEV.WIFI.AP1 ",
		macAddress: "aa-bb-cc-dd-ee-02",
	};

	it("normalizes valid create and update MAC filter rules", () => {
		expect(validateWlanMacFilterRule(validRule)).toEqual({
			valid: true,
			value: {
				id: null,
				name: "Guest Phone",
				ssidId: "DEV.WIFI.AP1",
				macAddress: "AA:BB:CC:DD:EE:02",
			},
		});

		expect(validateWlanMacFilterRule({ ...validRule, id: "  DEV.WIFI.ACL1  " })).toEqual({
			valid: true,
			value: {
				id: "DEV.WIFI.ACL1",
				name: "Guest Phone",
				ssidId: "DEV.WIFI.AP1",
				macAddress: "AA:BB:CC:DD:EE:02",
			},
		});
	});

	it("rejects empty or '-1' update ID, overlong name bytes, invalid ssidId, and bad MACs", () => {
		expect(validateWlanMacFilterRule({ ...validRule, id: "" }).valid).toBe(false);
		expect(validateWlanMacFilterRule({ ...validRule, id: "-1" }).valid).toBe(false);
		expect(validateWlanMacFilterRule({ ...validRule, id: " -1 " }).valid).toBe(false);
		expect(validateWlanMacFilterRule({ ...validRule, name: "" }).valid).toBe(false);
		expect(validateWlanMacFilterRule({ ...validRule, name: "R".repeat(33) }).valid).toBe(false);
		expect(validateWlanMacFilterRule({ ...validRule, name: "Rule\x07" }).valid).toBe(false);
		expect(validateWlanMacFilterRule({ ...validRule, ssidId: "  " }).valid).toBe(false);
		expect(validateWlanMacFilterRule({ ...validRule, ssidId: "AP\n1" }).valid).toBe(false);
		expect(validateWlanMacFilterRule({ ...validRule, ssidId: "AP\x001" }).valid).toBe(false);
		expect(validateWlanMacFilterRule({ ...validRule, macAddress: "FF:FF:FF:FF:FF:FF" }).valid).toBe(
			false,
		);
	});
});

describe("getAdminPasswordChecks, validateAdminPassword & validateAdminPasswordChange", () => {
	it("computes live ZTE F670L admin password requirement checks accurately", () => {
		expect(getAdminPasswordChecks("Abcdef12", "OldPass1!", "Abcdef12")).toEqual({
			length: 8,
			byteLength: 8,
			hasMinLength: true,
			hasMaxLength: true,
			isPrintableAscii: true,
			categoryCount: 3,
			isLongPassphrase: false,
			meetsComplexity: true,
			differsFromCurrent: true,
			matchesConfirmation: true,
		});

		expect(getAdminPasswordChecks("alllowercasepass", "alllowercasepass", "other")).toEqual({
			length: 16,
			byteLength: 16,
			hasMinLength: true,
			hasMaxLength: true,
			isPrintableAscii: true,
			categoryCount: 1,
			isLongPassphrase: true,
			meetsComplexity: true,
			differsFromCurrent: false,
			matchesConfirmation: false,
		});

		const nonAscii = getAdminPasswordChecks("Abcdef12é");
		expect(nonAscii.isPrintableAscii).toBe(false);
	});

	it("validates single new admin password and never echoes secrets", () => {
		expect(validateAdminPassword("Abcdef12", "OldPass1!")).toEqual({
			valid: true,
			value: "Abcdef12",
		});

		const same = validateAdminPassword("SecretPass1!", "SecretPass1!");
		expect(same.valid).toBe(false);
		if (!same.valid) {
			expect(same.error).not.toContain("SecretPass1!");
		}
	});

	it("accepts strong 8-14 char passwords with >=3 character classes and >=15 char passphrases", () => {
		// 3 classes: Upper + Lower + Digit (8 chars)
		expect(
			validateAdminPasswordChange({
				currentPassword: "OldPassword1!",
				newPassword: "Abcdef12",
			}),
		).toEqual({
			valid: true,
			value: {
				currentPassword: "OldPassword1!",
				newPassword: "Abcdef12",
			},
		});

		// 3 classes: Lower + Digit + Punctuation (10 chars)
		expect(
			validateAdminPasswordChange({
				currentPassword: "OldPassword1!",
				newPassword: "abcdef12!@",
			}).valid,
		).toBe(true);

		// >=15 chars with only 1 class (lowercase) passes F670L ChkPass rule
		expect(
			validateAdminPasswordChange({
				currentPassword: "OldPassword1!",
				newPassword: "longsimplepassphrase",
			}).valid,
		).toBe(true);

		// Exact 63 chars
		expect(
			validateAdminPasswordChange({
				currentPassword: "OldPassword1!",
				newPassword: "a".repeat(63),
			}).valid,
		).toBe(true);
	});

	it("enforces all ZTE F670L password constraints and NEVER echoes passwords in errors", () => {
		const currentSecret = "CurrentSecretToken#99";
		const cases = [
			{ currentPassword: "", newPassword: "ValidPass123!" },
			{ currentPassword: currentSecret, newPassword: currentSecret },
			{ currentPassword: currentSecret, newPassword: "Ab1!567" }, // 7 chars (<8)
			{ currentPassword: currentSecret, newPassword: `${"A".repeat(64)}` }, // 64 chars (>63)
			{ currentPassword: currentSecret, newPassword: "Abcdef12é" }, // non-ASCII
			{ currentPassword: currentSecret, newPassword: "Abcdef12\t" }, // control char
			{ currentPassword: currentSecret, newPassword: "abcdefghij" }, // 10 chars, 1 class
			{ currentPassword: currentSecret, newPassword: "abcdef1234" }, // 10 chars, 2 classes
			{ currentPassword: currentSecret, newPassword: "ABCDEFGH123456" }, // 14 chars, 2 classes
		];

		for (const payload of cases) {
			const result = validateAdminPasswordChange(payload);
			expect(result.valid).toBe(false);
			if (!result.valid) {
				if (payload.currentPassword.length > 0) {
					expect(result.error).not.toContain(payload.currentPassword);
				}
				if (payload.newPassword.length > 0) {
					expect(result.error).not.toContain(payload.newPassword);
				}
			}
		}
	});
});

describe("Group 1 validators (profile name, Wi-Fi schedule, maxClients, RSSI, diagnostics)", () => {
	it("validates saved router profile names (1–40 chars, trimmed, no control chars)", () => {
		expect(validateProfileName("  Home Fiber  ")).toEqual({ valid: true, value: "Home Fiber" });
		expect(validateProfileName("P".repeat(40)).valid).toBe(true);
		expect(validateProfileName("").valid).toBe(false);
		expect(validateProfileName("   ").valid).toBe(false);
		expect(validateProfileName("P".repeat(41)).valid).toBe(false);
		expect(validateProfileName("Home\nRouter").valid).toBe(false);
	});

	it("validates 24-hour HH:MM times and Wi-Fi radio schedules (including overnight windows)", () => {
		expect(validateTimeHhmm("8:05")).toEqual({ valid: true, value: "08:05" });
		expect(validateTimeHhmm("23:59")).toEqual({ valid: true, value: "23:59" });
		expect(validateTimeHhmm("24:00").valid).toBe(false);
		expect(validateTimeHhmm("12:60").valid).toBe(false);

		// Overnight sleep schedule (23:00 -> 06:00) is allowed
		expect(
			validateWifiRadioSchedule({ enabled: true, startTime: "23:00", endTime: "6:00" }),
		).toEqual({
			valid: true,
			value: { enabled: true, startTime: "23:00", endTime: "06:00" },
		});

		// Identical start and end times rejected when enabled, allowed when disabled
		expect(
			validateWifiRadioSchedule({ enabled: true, startTime: "22:00", endTime: "22:00" }).valid,
		).toBe(false);
		expect(
			validateWifiRadioSchedule({ enabled: false, startTime: "22:00", endTime: "22:00" }).valid,
		).toBe(true);
	});

	it("validates Wi-Fi maxClients (1..=64) standalone and inside validateWifiUpdate", () => {
		expect(validateMaxClients(1)).toEqual({ valid: true, value: 1 });
		expect(validateMaxClients(64)).toEqual({ valid: true, value: 64 });
		expect(validateMaxClients(0).valid).toBe(false);
		expect(validateMaxClients(65).valid).toBe(false);
		expect(validateMaxClients(12.5).valid).toBe(false);

		expect(
			validateWifiUpdate({
				id: "DEV.WIFI.AP1",
				ssid: "HomeWiFi",
				password: "ValidPassword123",
				enabled: true,
				hidden: false,
				vapIsolationEnabled: true,
				maxClients: 24,
			}),
		).toEqual({
			valid: true,
			value: {
				id: "DEV.WIFI.AP1",
				ssid: "HomeWiFi",
				password: "ValidPassword123",
				enabled: true,
				hidden: false,
				vapIsolationEnabled: true,
				maxClients: 24,
			},
		});

		expect(
			validateWifiUpdate({
				id: "DEV.WIFI.AP1",
				ssid: "HomeWiFi",
				password: "ValidPassword123",
				enabled: true,
				hidden: false,
				maxClients: 99,
			}).valid,
		).toBe(false);
	});

	it("validates Band Steering RSSI thresholds (-95..=-30) and full config", () => {
		expect(validateRssiLimit(-95)).toEqual({ valid: true, value: -95 });
		expect(validateRssiLimit(-30)).toEqual({ valid: true, value: -30 });
		expect(validateRssiLimit(-96).valid).toBe(false);
		expect(validateRssiLimit(-29).valid).toBe(false);
		expect(validateRssiLimit(-65.5).valid).toBe(false);

		expect(
			validateBandSteeringConfig({
				enabled: true,
				loadBalanceEnabled: true,
				rssiLimit24g: -75,
				rssiLimit5g: -68,
			}),
		).toEqual({
			valid: true,
			value: {
				enabled: true,
				loadBalanceEnabled: true,
				rssiLimit24g: -75,
				rssiLimit5g: -68,
			},
		});

		expect(
			validateBandSteeringConfig({
				enabled: true,
				loadBalanceEnabled: false,
				rssiLimit24g: -100,
				rssiLimit5g: -70,
			}).valid,
		).toBe(false);
	});

	it("validates diagnostic targets (rejecting flags/shell injection)", () => {
		expect(validateDiagnosticTarget("ping", "1.1.1.1")).toEqual({ valid: true, value: "1.1.1.1" });
		expect(validateDiagnosticTarget("dnsLookup", "Example.COM")).toEqual({
			valid: true,
			value: "example.com",
		});
		expect(validateDiagnosticTarget("traceroute", "2001:4860:4860::8888")).toEqual({
			valid: true,
			value: "2001:4860:4860::8888",
		});
		expect(validateDiagnosticTarget("gatewayLatency", "https://192.168.1.1/")).toEqual({
			valid: true,
			value: "https://192.168.1.1",
		});

		// Rejects flag injection, shell metacharacters, spaces, malformed IPs, and public gateway URLs
		expect(validateDiagnosticTarget("ping", "-c 1 1.1.1.1").valid).toBe(false);
		expect(validateDiagnosticTarget("ping", "-n").valid).toBe(false);
		expect(validateDiagnosticTarget("ping", "1.1.1.1; whoami").valid).toBe(false);
		expect(validateDiagnosticTarget("ping", "1.1.1.1 && calc").valid).toBe(false);
		expect(validateDiagnosticTarget("ping", "999.999.999.999").valid).toBe(false);
		expect(validateDiagnosticTarget("ping", "bad\ntarget").valid).toBe(false);
		expect(validateDiagnosticTarget("gatewayLatency", "https://8.8.8.8").valid).toBe(false);
	});
});

describe("validatePortForwardingPayload & port forwarding validators", () => {
	it("validates rule names up to 64 UTF-8 bytes without control characters", () => {
		expect(validatePortForwardingName("  Minecraft Server  ")).toEqual({
			valid: true,
			value: "Minecraft Server",
		});
		expect(validatePortForwardingName("a".repeat(64)).valid).toBe(true);
		expect(validatePortForwardingName("a".repeat(65)).valid).toBe(false);
		expect(validatePortForwardingName("🔥".repeat(16)).valid).toBe(true);
		expect(validatePortForwardingName("🔥".repeat(17)).valid).toBe(false);
		expect(validatePortForwardingName("   ").valid).toBe(false);
		expect(validatePortForwardingName("Bad\nName").valid).toBe(false);
	});

	it("accepts RFC1918 LAN host IPs and rejects loopback, 0.0.0.0, broadcast, and public IPs", () => {
		expect(validatePortForwardingLanIp(" 192.168.1.50 ")).toEqual({
			valid: true,
			value: "192.168.1.50",
		});
		expect(validatePortForwardingLanIp("10.0.0.12")).toEqual({
			valid: true,
			value: "10.0.0.12",
		});
		expect(validatePortForwardingLanIp("172.16.4.20")).toEqual({
			valid: true,
			value: "172.16.4.20",
		});
		expect(validatePortForwardingLanIp("172.31.10.254")).toEqual({
			valid: true,
			value: "172.31.10.254",
		});

		const rejectedIps = [
			"",
			"   ",
			"0.0.0.0",
			"127.0.0.1",
			"127.0.1.1",
			"255.255.255.255",
			"192.168.1.0",
			"192.168.1.255",
			"10.0.0.0",
			"10.255.255.255",
			"172.16.0.0",
			"172.31.255.255",
			"172.15.0.1",
			"172.32.0.1",
			"100.64.0.10",
			"8.8.8.8",
			"192.168.1.256",
			"server.local",
			"::1",
		];
		for (const ip of rejectedIps) {
			expect(validatePortForwardingLanIp(ip).valid, `expected ${ip} to fail`).toBe(false);
		}
	});

	it("validates port ranges (1–65535 with start <= end) and remote host IPv4 bounds", () => {
		expect(validatePortRange(1, 65535)).toEqual({ valid: true, value: { start: 1, end: 65535 } });
		expect(validatePortRange(55555, 55555)).toEqual({
			valid: true,
			value: { start: 55555, end: 55555 },
		});
		expect(validatePortRange(0, 80).valid).toBe(false);
		expect(validatePortRange(80, 65536).valid).toBe(false);
		expect(validatePortRange(8080, 8000).valid).toBe(false);
		expect(validatePortRange(80.5, 80).valid).toBe(false);

		expect(validateRemoteHostBounds(undefined, undefined)).toEqual({
			valid: true,
			value: { start: "0.0.0.0", end: "0.0.0.0" },
		});
		expect(validateRemoteHostBounds("", null)).toEqual({
			valid: true,
			value: { start: "0.0.0.0", end: "0.0.0.0" },
		});
		expect(validateRemoteHostBounds("203.0.113.10", "")).toEqual({
			valid: true,
			value: { start: "203.0.113.10", end: "203.0.113.10" },
		});
		expect(validateRemoteHostBounds("203.0.113.10", "203.0.113.20")).toEqual({
			valid: true,
			value: { start: "203.0.113.10", end: "203.0.113.20" },
		});
		expect(validateRemoteHostBounds("203.0.113.20", "203.0.113.10").valid).toBe(false);
		expect(validateRemoteHostBounds("0.0.0.0", "203.0.113.10").valid).toBe(false);
		expect(validateRemoteHostBounds("203.0.113.10", "0.0.0.0").valid).toBe(false);
		expect(validateRemoteHostBounds("not-an-ip", "203.0.113.10").valid).toBe(false);
	});

	it("validates and normalizes full PortForwardingPayload objects", () => {
		const validRes = validatePortForwardingPayload({
			id: "  IGD.FWPM1  ",
			name: "  WireGuard VPN  ",
			enabled: true,
			protocol: "udp",
			internalClient: " 192.168.1.50 ",
			externalPortStart: 51820,
			externalPortEnd: 51820,
			internalPortStart: 51820,
			internalPortEnd: 51820,
		});
		expect(validRes).toEqual({
			valid: true,
			value: {
				id: "IGD.FWPM1",
				name: "WireGuard VPN",
				enabled: true,
				protocol: "udp",
				internalClient: "192.168.1.50",
				externalPortStart: 51820,
				externalPortEnd: 51820,
				internalPortStart: 51820,
				internalPortEnd: 51820,
				remoteHostStart: "0.0.0.0",
				remoteHostEnd: "0.0.0.0",
			},
		});

		expect(
			validatePortForwardingPayload({
				id: "-1",
				name: "Invalid ID",
				enabled: true,
				protocol: "tcp",
				internalClient: "192.168.1.50",
				externalPortStart: 80,
				externalPortEnd: 80,
				internalPortStart: 80,
				internalPortEnd: 80,
			}).valid,
		).toBe(false);

		expect(
			validatePortForwardingPayload({
				id: null,
				name: "Bad Ports",
				enabled: true,
				protocol: "both",
				internalClient: "192.168.1.50",
				externalPortStart: 9000,
				externalPortEnd: 8000,
				internalPortStart: 80,
				internalPortEnd: 80,
			}).valid,
		).toBe(false);
	});
});

describe("Group 2 Wave 1 validators (DHCP, Wi-Fi RF, DMZ, Firewall, UPnP)", () => {
	it("validates and normalizes DHCP static lease payloads", () => {
		expect(
			validateDhcpStaticLeasePayload({
				id: "  IGD.DHCPB1  ",
				name: "  Homelab NAS  ",
				macAddress: "aa-bb-cc-dd-ee-10",
				ipAddress: " 192.168.1.50 ",
			}),
		).toEqual({
			valid: true,
			value: {
				id: "IGD.DHCPB1",
				name: "Homelab NAS",
				macAddress: "AA:BB:CC:DD:EE:10",
				ipAddress: "192.168.1.50",
			},
		});

		expect(
			validateDhcpStaticLeasePayload({
				id: "-1",
				name: "NAS",
				macAddress: "AA:BB:CC:DD:EE:10",
				ipAddress: "192.168.1.50",
			}).valid,
		).toBe(false);
		expect(
			validateDhcpStaticLeasePayload({
				id: null,
				name: "NAS",
				macAddress: "00:00:00:00:00:00",
				ipAddress: "192.168.1.50",
			}).valid,
		).toBe(false);
		expect(
			validateDhcpStaticLeasePayload({
				id: null,
				name: "NAS",
				macAddress: "AA:BB:CC:DD:EE:10",
				ipAddress: "8.8.8.8",
			}).valid,
		).toBe(false);
	});

	it("validates Wi-Fi RF channel, bandwidth, and TX power payloads", () => {
		expect(
			validateWifiRfPayload({
				id: " DEV.WIFI.RD2 ",
				autoChannel: false,
				autoChannelSkipDfs: true,
				channel: " 36 ",
				bandwidth: " 80MHz ",
				txPowerPercent: 80,
			}),
		).toEqual({
			valid: true,
			value: {
				id: "DEV.WIFI.RD2",
				autoChannel: false,
				autoChannelSkipDfs: true,
				channel: "36",
				bandwidth: "80MHz",
				txPowerPercent: 80,
			},
		});

		expect(
			validateWifiRfPayload({
				id: "",
				autoChannel: true,
				autoChannelSkipDfs: false,
				channel: "Auto",
				bandwidth: "20MHz",
				txPowerPercent: 100,
			}).valid,
		).toBe(false);
		expect(
			validateWifiRfPayload({
				id: "DEV.WIFI.RD1",
				autoChannel: true,
				autoChannelSkipDfs: false,
				channel: "Auto",
				bandwidth: "20MHz",
				txPowerPercent: 0,
			}).valid,
		).toBe(false);
		expect(
			validateWifiRfPayload({
				id: "DEV.WIFI.RD1",
				autoChannel: true,
				autoChannelSkipDfs: false,
				channel: "Auto",
				bandwidth: "20MHz",
				txPowerPercent: 101,
			}).valid,
		).toBe(false);
	});

	it("validates DMZ, Firewall/Anti-DoS, and UPnP payloads against firmware bounds", () => {
		expect(validateDmzPayload({ enabled: false, internalClient: "  " })).toEqual({
			valid: true,
			value: { enabled: false, internalClient: "" },
		});
		expect(validateDmzPayload({ enabled: true, internalClient: "192.168.1.90" })).toEqual({
			valid: true,
			value: { enabled: true, internalClient: "192.168.1.90" },
		});
		expect(validateDmzPayload({ enabled: true, internalClient: "" }).valid).toBe(false);
		expect(validateDmzPayload({ enabled: true, internalClient: "127.0.0.1" }).valid).toBe(false);
		expect(validateDmzPayload({ enabled: false, internalClient: "8.8.8.8" }).valid).toBe(false);

		expect(
			validateFirewallConfigPayload({
				enabled: true,
				level: "medium",
				dosEnabled: true,
				dosThreshold: 100,
			}),
		).toEqual({
			valid: true,
			value: { enabled: true, level: "medium", dosEnabled: true, dosThreshold: 100 },
		});
		expect(
			validateFirewallConfigPayload({
				enabled: true,
				level: "high",
				dosEnabled: true,
				dosThreshold: 0,
			}).valid,
		).toBe(false);
		expect(
			validateFirewallConfigPayload({
				enabled: true,
				level: "high",
				dosEnabled: true,
				dosThreshold: 65_536,
			}).valid,
		).toBe(false);

		expect(
			validateUpnpConfigPayload({
				enabled: true,
				advertisementPeriodMinutes: 30,
				ttl: 4,
			}),
		).toEqual({
			valid: true,
			value: { enabled: true, advertisementPeriodMinutes: 30, ttl: 4 },
		});
		expect(
			validateUpnpConfigPayload({ enabled: true, advertisementPeriodMinutes: 3, ttl: 4 }).valid,
		).toBe(false);
		expect(
			validateUpnpConfigPayload({ enabled: true, advertisementPeriodMinutes: 1441, ttl: 4 }).valid,
		).toBe(false);
		expect(
			validateUpnpConfigPayload({ enabled: true, advertisementPeriodMinutes: 30, ttl: 0 }).valid,
		).toBe(false);
		expect(
			validateUpnpConfigPayload({ enabled: true, advertisementPeriodMinutes: 30, ttl: 256 }).valid,
		).toBe(false);
	});
});

describe("Group 2 Wave 2 validators (URL Filter & DDNS)", () => {
	it("validates URL filter rule payloads (1–32B name, 1–128 printable ASCII URL without spaces)", () => {
		expect(
			validateUrlFilterRulePayload({
				id: "  IGD.FWURL1  ",
				name: "  Social Media  ",
				url: "  example.com/feed  ",
			}),
		).toEqual({
			valid: true,
			value: {
				id: "IGD.FWURL1",
				name: "Social Media",
				url: "example.com/feed",
			},
		});

		expect(validateUrlFilterRulePayload({ id: "-1", name: "Test", url: "example.com" }).valid).toBe(
			false,
		);
		expect(validateUrlFilterRulePayload({ id: null, name: "", url: "example.com" }).valid).toBe(
			false,
		);
		expect(validateUrlFilterRulePayload({ id: null, name: "Test", url: "   " }).valid).toBe(false);
		expect(
			validateUrlFilterRulePayload({ id: null, name: "Test", url: "bad host.com" }).valid,
		).toBe(false);
		expect(
			validateUrlFilterRulePayload({ id: null, name: "Test", url: `${"a".repeat(125)}.com` }).valid,
		).toBe(false);
	});

	it("validates DDNS update payloads without echoing passwords in errors", () => {
		expect(
			validateDdnsUpdatePayload({
				enabled: true,
				provider: " No-IP ",
				username: " homelab ",
				password: "SecretDdnsPassword!",
				domainName: " MyHome.DDNS.NET ",
			}),
		).toEqual({
			valid: true,
			value: {
				enabled: true,
				provider: "No-IP",
				username: "homelab",
				password: "SecretDdnsPassword!",
				domainName: "myhome.ddns.net",
			},
		});

		expect(
			validateDdnsUpdatePayload({
				enabled: false,
				provider: "",
				username: "",
				password: "",
				domainName: "",
			}),
		).toEqual({
			valid: true,
			value: {
				enabled: false,
				provider: "",
				username: "",
				password: null,
				domainName: "",
			},
		});

		expect(
			validateDdnsUpdatePayload({
				enabled: true,
				provider: "",
				username: "user",
				domainName: "myhome.ddns.net",
			}).valid,
		).toBe(false);
		expect(
			validateDdnsUpdatePayload({
				enabled: true,
				provider: "No-IP",
				username: "user",
				domainName: "not a domain!",
			}).valid,
		).toBe(false);

		const badPass = "SecretNonAscii\u00e9Pass";
		const passRes = validateDdnsUpdatePayload({
			enabled: true,
			provider: "No-IP",
			username: "user",
			password: badPass,
			domainName: "myhome.ddns.net",
		});
		expect(passRes.valid).toBe(false);
		if (!passRes.valid) {
			expect(passRes.error).not.toContain(badPass);
		}
	});
});
