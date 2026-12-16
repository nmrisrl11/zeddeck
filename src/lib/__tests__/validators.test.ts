import { describe, expect, it } from "vitest";

import {
	validateAdminPasswordChange,
	validateGatewayUrl,
	validateMacAddress,
	validateParentalControlPayload,
	validateSsid,
	validateWifiUpdate,
	validateWlanMacFilterRule,
	validateWpaPassphrase,
} from "@/lib/validators";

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

describe("validateSsid", () => {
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
});

describe("validateWpaPassphrase", () => {
	it("accepts 8 to 63 printable ASCII characters including spaces", () => {
		expect(validateWpaPassphrase("12345678")).toEqual({ valid: true, value: "12345678" });
		expect(validateWpaPassphrase("Pass phrase !~#")).toEqual({
			valid: true,
			value: "Pass phrase !~#",
		});
		const max63 = "P".repeat(63);
		expect(validateWpaPassphrase(max63)).toEqual({ valid: true, value: max63 });
	});

	it("rejects passphrases shorter than 8, longer than 63, non-ASCII, or control characters", () => {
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

describe("validateParentalControlPayload", () => {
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

describe("validateAdminPasswordChange", () => {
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
