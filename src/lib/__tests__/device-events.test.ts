import { beforeEach, describe, expect, it } from "vitest";

import {
	appendDeviceEvents,
	clearDeviceEvents,
	createLocalBackup,
	DEVICE_EVENTS_STORAGE_KEY,
	diffConnectedDevices,
	escapeCsvCell,
	exportDevicesToCsv,
	exportDevicesToJson,
	LOCAL_BACKUP_VERSION,
	MAX_DEVICE_EVENTS,
	parseAndValidateLocalBackup,
	readDeviceEvents,
	serializeLocalBackup,
	writeDeviceEvents,
	type DeviceActivityEvent,
} from "@/lib/device-events";
import type { ConnectedDevice } from "@/types/router";

function makeDevice(overrides: Partial<ConnectedDevice> = {}): ConnectedDevice {
	return {
		id: "dev-1",
		hostname: "work-laptop",
		ipAddress: "192.168.1.20",
		ipv6Address: null,
		macAddress: "02:00:00:00:00:11",
		interface: "wifi_5g",
		ssidIndex: 5,
		ssidName: "HomeWiFi_5G",
		lanPort: null,
		active: true,
		signalStrength: -54,
		txRateMbps: 866,
		rxRateMbps: 780,
		...overrides,
	};
}

beforeEach(() => {
	window.localStorage.clear();
});

describe("diffConnectedDevices & device event storage", () => {
	it("detects joined, left, and ip_changed events keyed by normalized MAC", () => {
		const prev = [
			makeDevice({
				macAddress: "02:00:00:00:00:11",
				hostname: "laptop",
				ipAddress: "192.168.1.20",
			}),
			makeDevice({
				macAddress: "02:00:00:00:00:22",
				hostname: "tablet",
				ipAddress: "192.168.1.21",
				interface: "wifi_24g",
			}),
		];

		const next = [
			// Same MAC (lowercase), new IP -> ip_changed
			makeDevice({
				macAddress: "02:00:00:00:00:11",
				hostname: "laptop",
				ipAddress: "192.168.1.55",
			}),
			// Brand new MAC -> joined
			makeDevice({
				macAddress: "02:00:00:00:00:33",
				hostname: "nas-box",
				ipAddress: "192.168.1.90",
				interface: "lan",
			}),
		];

		const events = diffConnectedDevices(prev, next, 1_700_000_000_000);
		expect(events).toHaveLength(3);

		const ipChanged = events.find((e) => e.type === "ip_changed");
		expect(ipChanged).toMatchObject({
			type: "ip_changed",
			macAddress: "02:00:00:00:00:11",
			ipAddress: "192.168.1.55",
			previousIp: "192.168.1.20",
			timestamp: 1_700_000_000_000,
		});

		const joined = events.find((e) => e.type === "joined");
		expect(joined).toMatchObject({
			type: "joined",
			macAddress: "02:00:00:00:00:33",
			hostname: "nas-box",
			ipAddress: "192.168.1.90",
			interface: "lan",
		});

		const left = events.find((e) => e.type === "left");
		expect(left).toMatchObject({
			type: "left",
			macAddress: "02:00:00:00:00:22",
			hostname: "tablet",
			ipAddress: "192.168.1.21",
			interface: "wifi_24g",
		});
	});

	it("persists events bounded at MAX_DEVICE_EVENTS (100) and ignores corrupt localStorage entries", () => {
		const manyEvents: DeviceActivityEvent[] = Array.from({ length: 120 }, (_, index) => ({
			id: `ev-${index}`,
			type: "joined",
			timestamp: 1_700_000_000_000 + index,
			macAddress: `02:00:00:00:00:${String(index % 99).padStart(2, "0")}`,
			hostname: `host-${index}`,
			ipAddress: `192.168.1.${(index % 200) + 10}`,
			interface: "wifi_5g",
		}));

		const appended = appendDeviceEvents([], manyEvents);
		expect(appended).toHaveLength(MAX_DEVICE_EVENTS);

		writeDeviceEvents(manyEvents);
		const stored = readDeviceEvents();
		expect(stored).toHaveLength(MAX_DEVICE_EVENTS);
		expect(stored[0]?.id).toBe("ev-0");

		window.localStorage.setItem(DEVICE_EVENTS_STORAGE_KEY, "{invalid-json");
		expect(readDeviceEvents()).toEqual([]);

		window.localStorage.setItem(
			DEVICE_EVENTS_STORAGE_KEY,
			JSON.stringify([{ bad: true }, stored[0]]),
		);
		expect(readDeviceEvents()).toHaveLength(1);

		clearDeviceEvents();
		expect(window.localStorage.getItem(DEVICE_EVENTS_STORAGE_KEY)).toBeNull();
	});
});

describe("CSV & JSON device export", () => {
	it("escapes RFC-4180 delimiters and neutralizes CSV formula injection payloads", () => {
		expect(escapeCsvCell("plain")).toBe("plain");
		expect(escapeCsvCell("a,b")).toBe('"a,b"');
		expect(escapeCsvCell('say "hi"')).toBe('"say ""hi"""');
		expect(escapeCsvCell("=SUM(A1:A2)")).toBe("'=SUM(A1:A2)");
		expect(escapeCsvCell("+cmd|' /C calc'!A0")).toBe("'+cmd|' /C calc'!A0");
		expect(escapeCsvCell("-2+3+cmd|' /C calc'!A0")).toBe("'-2+3+cmd|' /C calc'!A0");
		expect(escapeCsvCell("@SUM(1+1)*cmd|' /C calc'!A0")).toBe("'@SUM(1+1)*cmd|' /C calc'!A0");
		expect(escapeCsvCell(" =1+1")).toBe("' =1+1");
		expect(escapeCsvCell("=1,2")).toBe('"\'=1,2"');
	});

	it("exports devices to RFC-4180 CSV with neutralized hostnames/nicknames and numeric signal preserved", () => {
		const devices = [
			makeDevice({
				hostname: '=HYPERLINK("http://evil")',
				macAddress: "02:00:00:00:00:11",
				signalStrength: -62,
			}),
		];

		const csv = exportDevicesToCsv(devices, {
			"02:00:00:00:00:11": "+Living, Room",
		});

		const lines = csv.split("\r\n");
		expect(lines).toHaveLength(2);
		expect(lines[0]).toContain("Nickname,Hostname,Interface");
		expect(lines[1]).toContain('"\'+Living, Room"');
		expect(lines[1]).toContain('"\'=HYPERLINK(""http://evil"")"');
		expect(lines[1]).toContain(",-62,");
	});

	it("exports devices to clean JSON including local nicknames", () => {
		const json = exportDevicesToJson(
			[makeDevice({ macAddress: "02:00:00:00:00:11", hostname: "studio" })],
			{ "02:00:00:00:00:11": "Workstation" },
			"2026-01-01T00:00:00.000Z",
		);
		const parsed = JSON.parse(json) as {
			exportedAt: string;
			count: number;
			devices: Array<{ nickname: string | null; hostname: string }>;
		};
		expect(parsed.exportedAt).toBe("2026-01-01T00:00:00.000Z");
		expect(parsed.count).toBe(1);
		expect(parsed.devices[0]?.nickname).toBe("Workstation");
		expect(parsed.devices[0]?.hostname).toBe("studio");
	});
});

describe("Local backup export & validated import", () => {
	it("round-trips a valid v1 backup, strips control chars, and normalizes MACs", () => {
		const backup = createLocalBackup({
			deviceLabels: {
				"02:00:00:00:00:aa": "  Desk\u0007 PC  ",
			},
			knownMacs: ["02:00:00:00:00:bb", "02:00:00:00:00:aa"],
			preferences: {
				theme: "light",
				pollingIntervalMs: 30_000,
				minimizeToTray: true,
				unknownDeviceAlerts: true,
				wanAlerts: true,
				autoCheckUpdates: false,
			},
			exportedAt: "2026-01-01T00:00:00.000Z",
		});

		const serialized = serializeLocalBackup(backup);
		const result = parseAndValidateLocalBackup(serialized);
		expect(result.valid).toBe(true);
		if (result.valid) {
			expect(result.value.version).toBe(LOCAL_BACKUP_VERSION);
			expect(result.value.deviceLabels).toEqual({ "02:00:00:00:00:AA": "Desk PC" });
			expect(result.value.knownMacs).toEqual(["02:00:00:00:00:AA", "02:00:00:00:00:BB"]);
			expect(result.value.preferences).toEqual({
				theme: "light",
				pollingIntervalMs: 30_000,
				minimizeToTray: true,
				unknownDeviceAlerts: true,
				wanAlerts: true,
				autoCheckUpdates: false,
			});
		}
	});

	it("rejects backups with secret fields, wrong version, invalid polling interval, bad MACs, or oversized payloads", () => {
		const baseValid = {
			version: 1,
			exportedAt: "2026-01-01T00:00:00.000Z",
			deviceLabels: {},
			knownMacs: [],
			preferences: {
				theme: "dark",
				pollingIntervalMs: 15_000,
				minimizeToTray: false,
				unknownDeviceAlerts: false,
				wanAlerts: false,
				autoCheckUpdates: false,
			},
		};

		// Rejects secret-looking keys
		const withPassword = parseAndValidateLocalBackup(
			JSON.stringify({ ...baseValid, password: "leaked" }),
		);
		expect(withPassword.valid).toBe(false);

		const withToken = parseAndValidateLocalBackup(
			JSON.stringify({
				...baseValid,
				preferences: { ...baseValid.preferences, sessionToken: "abc" },
			}),
		);
		expect(withToken.valid).toBe(false);

		const withNestedSecretObject = parseAndValidateLocalBackup(
			JSON.stringify({
				...baseValid,
				extra: { nested: { keyPassphrase: "secret" } },
			}),
		);
		expect(withNestedSecretObject.valid).toBe(false);

		const withNestedSecretArray = parseAndValidateLocalBackup(
			JSON.stringify({
				...baseValid,
				extra: [{ items: [{ login_token: "abc" }] }],
			}),
		);
		expect(withNestedSecretArray.valid).toBe(false);

		// Rejects unsupported version
		const badVersion = parseAndValidateLocalBackup(JSON.stringify({ ...baseValid, version: 2 }));
		expect(badVersion.valid).toBe(false);

		// Rejects unsupported polling interval
		const badInterval = parseAndValidateLocalBackup(
			JSON.stringify({
				...baseValid,
				preferences: { ...baseValid.preferences, pollingIntervalMs: 5_000 },
			}),
		);
		expect(badInterval.valid).toBe(false);

		// Rejects invalid MAC in knownMacs
		const badMac = parseAndValidateLocalBackup(
			JSON.stringify({ ...baseValid, knownMacs: ["not-a-mac"] }),
		);
		expect(badMac.valid).toBe(false);

		// Rejects oversized JSON (>256 KB)
		const huge = parseAndValidateLocalBackup(" ".repeat(300_000));
		expect(huge.valid).toBe(false);
	});

	it("round-trips optional notification preferences in v1 backups and rejects malformed notification prefs", () => {
		const backup = createLocalBackup({
			deviceLabels: {},
			knownMacs: [],
			preferences: {
				theme: "dark",
				pollingIntervalMs: 15_000,
				minimizeToTray: false,
				unknownDeviceAlerts: true,
				wanAlerts: true,
				autoCheckUpdates: false,
				notifications: {
					soundEnabled: true,
					soundVolume: "high",
					soundStyle: "soft",
					notifyUnknownDevice: true,
					notifyWan: true,
					notifyPonLos: true,
					notifyAppUpdate: false,
					notifySyncError: true,
					notifyDeviceActivity: true,
				},
			},
			exportedAt: "2026-01-01T00:00:00.000Z",
		});

		const validated = parseAndValidateLocalBackup(serializeLocalBackup(backup));
		expect(validated.valid).toBe(true);
		if (validated.valid) {
			expect(validated.value.preferences.notifications).toEqual({
				soundEnabled: true,
				soundVolume: "high",
				soundStyle: "soft",
				notifyUnknownDevice: true,
				notifyWan: true,
				notifyPonLos: true,
				notifyAppUpdate: false,
				notifySyncError: true,
				notifyDeviceActivity: true,
			});
		}

		// Invalid notification soundStyle is rejected
		const invalidStyle = parseAndValidateLocalBackup(
			JSON.stringify({
				...backup,
				preferences: {
					...backup.preferences,
					notifications: { ...backup.preferences.notifications, soundStyle: "retro" },
				},
			}),
		);
		expect(invalidStyle.valid).toBe(false);

		// Secret field nested inside notifications is rejected
		const secretInNotifications = parseAndValidateLocalBackup(
			JSON.stringify({
				...backup,
				preferences: {
					...backup.preferences,
					notifications: { ...backup.preferences.notifications, password: "leaked" },
				},
			}),
		);
		expect(secretInNotifications.valid).toBe(false);
	});
});
