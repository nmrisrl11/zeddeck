import { beforeEach, describe, expect, it } from "vitest";

import {
	appendNotification,
	createNotification,
	DEFAULT_NOTIFICATION_PREFS,
	formatDeviceNotificationDescription,
	getNotificationCategory,
	getNotificationSoundCue,
	isNotificationCategoryEnabled,
	isNotificationCategorySupported,
	markAllNotificationsAsRead,
	markNotificationReadById,
	MAX_NOTIFICATIONS,
	NOTIFICATION_PREFS_STORAGE_KEY,
	NOTIFICATIONS_STORAGE_KEY,
	readNotificationPrefs,
	readNotifications,
	resolveNotificationDescription,
	sanitizeNotificationPrefs,
	validateNotificationPrefs,
	writeNotificationPrefs,
	writeNotifications,
	type AppNotification,
} from "@/lib/notifications";
import { DEFAULT_ZTE_LUA_CAPABILITIES } from "@/lib/router-capabilities";
import { clearDemoStorage, setStorageScope } from "@/lib/storage-scope";

beforeEach(() => {
	clearDemoStorage();
	setStorageScope("live");
	window.localStorage.clear();
});

describe("notifications model & pure helpers", () => {
	it("maps every notification type to its category and acoustic sound cue", () => {
		expect(getNotificationCategory("unknown_device")).toBe("unknown_device");
		expect(getNotificationCategory("wan_offline")).toBe("wan");
		expect(getNotificationCategory("wan_restored")).toBe("wan");
		expect(getNotificationCategory("device_joined")).toBe("device_activity");
		expect(getNotificationCategory("device_left")).toBe("device_activity");
		expect(getNotificationCategory("device_ip_changed")).toBe("device_activity");
		expect(getNotificationCategory("app_update")).toBe("app_update");
		expect(getNotificationCategory("pon_los")).toBe("pon_los");
		expect(getNotificationCategory("sync_error")).toBe("sync_error");

		expect(getNotificationSoundCue("wan_offline")).toBe("critical");
		expect(getNotificationSoundCue("pon_los")).toBe("critical");
		expect(getNotificationSoundCue("unknown_device")).toBe("warning");
		expect(getNotificationSoundCue("sync_error")).toBe("warning");
		expect(getNotificationSoundCue("wan_restored")).toBe("restored");
		expect(getNotificationSoundCue("app_update")).toBe("info");
		expect(getNotificationSoundCue("device_joined")).toBe("info");
	});

	it("evaluates category preferences against DEFAULT_NOTIFICATION_PREFS", () => {
		expect(isNotificationCategoryEnabled("unknown_device", DEFAULT_NOTIFICATION_PREFS)).toBe(true);
		expect(isNotificationCategoryEnabled("wan", DEFAULT_NOTIFICATION_PREFS)).toBe(true);
		expect(isNotificationCategoryEnabled("pon_los", DEFAULT_NOTIFICATION_PREFS)).toBe(true);
		expect(isNotificationCategoryEnabled("app_update", DEFAULT_NOTIFICATION_PREFS)).toBe(true);
		expect(isNotificationCategoryEnabled("sync_error", DEFAULT_NOTIFICATION_PREFS)).toBe(true);
		expect(isNotificationCategoryEnabled("device_activity", DEFAULT_NOTIFICATION_PREFS)).toBe(
			false,
		);

		// Capability filtering for notification categories (ISP-agnostic)
		expect(isNotificationCategorySupported("pon_los", null)).toBe(true);
		expect(isNotificationCategorySupported("pon_los", DEFAULT_ZTE_LUA_CAPABILITIES)).toBe(true);
		expect(
			isNotificationCategorySupported("pon_los", {
				...DEFAULT_ZTE_LUA_CAPABILITIES,
				ponOptical: false,
			}),
		).toBe(false);
		expect(
			isNotificationCategorySupported("wan", {
				...DEFAULT_ZTE_LUA_CAPABILITIES,
				ponOptical: false,
			}),
		).toBe(true);
		expect(
			isNotificationCategorySupported("sync_error", {
				...DEFAULT_ZTE_LUA_CAPABILITIES,
				ponOptical: false,
			}),
		).toBe(true);
	});

	it("deduplicates by id, enforces MAX_NOTIFICATIONS cap, and marks notifications read", () => {
		let list: AppNotification[] = [];
		for (let idx = 0; idx < MAX_NOTIFICATIONS + 12; idx += 1) {
			list = appendNotification(
				list,
				createNotification({
					id: `notif-${idx}`,
					type: "device_joined",
					title: `Event ${idx}`,
					description: "Joined LAN",
					timestamp: 1_700_000_000_000 + idx,
				}),
			);
		}

		expect(list).toHaveLength(MAX_NOTIFICATIONS);
		expect(list[0]?.id).toBe(`notif-${MAX_NOTIFICATIONS + 11}`);

		// Updating an existing id deduplicates and promotes to top
		const deduped = appendNotification(
			list,
			createNotification({
				id: `notif-${MAX_NOTIFICATIONS + 5}`,
				type: "wan_offline",
				title: "Updated title",
				description: "Promoted",
				timestamp: 1_700_000_999_000,
			}),
		);
		expect(deduped).toHaveLength(MAX_NOTIFICATIONS);
		expect(deduped[0]?.id).toBe(`notif-${MAX_NOTIFICATIONS + 5}`);
		expect(deduped[0]?.title).toBe("Updated title");
		expect(deduped.filter((item) => item.id === `notif-${MAX_NOTIFICATIONS + 5}`)).toHaveLength(1);

		const readOne = markNotificationReadById(deduped, deduped[0].id);
		expect(readOne[0]?.read).toBe(true);
		expect(readOne[1]?.read).toBe(false);

		const readAll = markAllNotificationsAsRead(readOne);
		expect(readAll.every((item) => item.read)).toBe(true);
	});
});

describe("notifications scoped storage & preference validation", () => {
	it("persists notifications safely, strips invalid entries, and isolates demo vs live scopes", () => {
		const liveItem = createNotification({
			id: "live-1",
			type: "unknown_device",
			title: "New device\u0007 joined",
			description: "GuestPhone (aa:bb:cc:dd:ee:01)",
			timestamp: 1_700_000_000_000,
			target: { view: "devices", tab: "connected", deviceMac: "aa:bb:cc:dd:ee:01" },
		});
		writeNotifications([liveItem]);

		const loaded = readNotifications();
		expect(loaded).toHaveLength(1);
		expect(loaded[0]?.title).toBe("New device joined");
		expect(loaded[0]?.target).toEqual({
			view: "devices",
			tab: "connected",
			deviceMac: "AA:BB:CC:DD:EE:01",
		});

		// Corrupt storage entries are ignored gracefully
		window.localStorage.setItem(
			NOTIFICATIONS_STORAGE_KEY,
			JSON.stringify([{ broken: true }, loaded[0]]),
		);
		expect(readNotifications()).toHaveLength(1);

		window.localStorage.setItem(NOTIFICATIONS_STORAGE_KEY, "{invalid-json");
		expect(readNotifications()).toEqual([]);

		// Re-write live item, then switch to demo scope and confirm strict isolation
		writeNotifications([liveItem]);
		setStorageScope("demo");
		expect(readNotifications()).toEqual([]);
		writeNotifications([
			createNotification({
				id: "demo-only",
				type: "pon_los",
				title: "Demo LOS",
				description: "Synthetic fiber alarm",
			}),
		]);
		expect(readNotifications().map((n) => n.id)).toEqual(["demo-only"]);

		setStorageScope("live");
		expect(readNotifications().map((n) => n.id)).toEqual(["live-1"]);
		expect(window.localStorage.getItem(NOTIFICATIONS_STORAGE_KEY)).not.toContain("demo-only");
	});

	it("persists and strictly validates notification preferences", () => {
		expect(readNotificationPrefs()).toEqual(DEFAULT_NOTIFICATION_PREFS);

		const customPrefs = {
			...DEFAULT_NOTIFICATION_PREFS,
			soundStyle: "crisp" as const,
			soundVolume: "high" as const,
			notifyDeviceActivity: true,
		};
		writeNotificationPrefs(customPrefs);
		expect(readNotificationPrefs()).toEqual(customPrefs);
		expect(window.localStorage.getItem(NOTIFICATION_PREFS_STORAGE_KEY)).toContain('"crisp"');

		// Sanitizer falls back cleanly on malformed values
		expect(
			sanitizeNotificationPrefs({
				soundStyle: "invalid",
				soundVolume: 123,
				soundEnabled: false,
			}),
		).toEqual({
			...DEFAULT_NOTIFICATION_PREFS,
			soundEnabled: false,
		});

		// Strict validator rejects invalid enums or missing booleans
		expect(validateNotificationPrefs(customPrefs)).toEqual({ valid: true, value: customPrefs });
		expect(validateNotificationPrefs({ ...customPrefs, soundStyle: "retro" }).valid).toBe(false);
		expect(validateNotificationPrefs({ ...customPrefs, soundVolume: "max" }).valid).toBe(false);
		expect(validateNotificationPrefs({ ...customPrefs, soundEnabled: "yes" }).valid).toBe(false);
	});
});

describe("device notification description & nickname resolution", () => {
	it("formats device_joined, device_left, device_ip_changed, and unknown_device with nickname -> hostname -> Unknown Device precedence", () => {
		const labels = {
			"AA:BB:CC:DD:EE:01": "TV",
			"AA:BB:CC:DD:EE:02": "Kesh",
			"AA:BB:CC:DD:EE:03": "Ate Len",
		};

		// Saved nickname wins even when hostname is "Unknown Device" or a raw router hostname
		expect(
			formatDeviceNotificationDescription(
				"device_joined",
				{
					macAddress: "aa:bb:cc:dd:ee:02",
					hostname: "Unknown Device",
					interface: "wifi_24g",
				},
				labels,
			),
		).toBe("Kesh joined on 2.4 GHz Wi-Fi.");

		expect(
			formatDeviceNotificationDescription(
				"device_left",
				{
					macAddress: "AA:BB:CC:DD:EE:03",
					hostname: "Xiaomi-12-Pro",
					interface: "wifi_5g",
				},
				labels,
			),
		).toBe("Ate Len left the network.");

		expect(
			formatDeviceNotificationDescription(
				"device_ip_changed",
				{
					macAddress: "AA:BB:CC:DD:EE:01",
					hostname: "",
					previousIp: "192.168.1.10",
					ipAddress: "192.168.1.44",
				},
				labels,
			),
		).toBe("TV moved from 192.168.1.10 to 192.168.1.44.");

		expect(
			formatDeviceNotificationDescription(
				"unknown_device",
				{
					macAddress: "aa:bb:cc:dd:ee:01",
					hostname: "SmartTV",
				},
				labels,
			),
		).toBe("TV (AA:BB:CC:DD:EE:01)");

		expect(
			formatDeviceNotificationDescription(
				"unknown_device",
				{
					macAddress: "AA:BB:CC:DD:EE:01",
					hostname: "SmartTV",
					batchCount: 3,
				},
				labels,
			),
		).toBe("TV and 2 more");

		// Hostname fallback when no nickname is saved
		expect(
			formatDeviceNotificationDescription(
				"device_left",
				{
					macAddress: "AA:BB:CC:DD:EE:99",
					hostname: "  Xiaomi-12-Pro  ",
				},
				labels,
			),
		).toBe("Xiaomi-12-Pro left the network.");

		// "Unknown Device" fallback when neither nickname nor hostname is present
		expect(
			formatDeviceNotificationDescription(
				"device_joined",
				{
					macAddress: "AA:BB:CC:DD:EE:99",
					hostname: "   ",
					interface: "lan",
				},
				labels,
			),
		).toBe("Unknown Device joined on LAN.");

		expect(
			formatDeviceNotificationDescription(
				"unknown_device",
				{
					macAddress: "aa:bb:cc:dd:ee:99",
					hostname: "",
				},
				labels,
			),
		).toBe("Unknown Device (AA:BB:CC:DD:EE:99)");
	});

	it("reactively resolves renamed/cleared nicknames for structured notifications AND backward-compatible legacy notifications", () => {
		// Structured notification persisted with device metadata
		const structured = createNotification({
			id: "struct-1",
			type: "device_left",
			title: "Device disconnected",
			description: "Xiaomi-12-Pro left the network.",
			detail: "192.168.1.40 · aa:bb:cc:dd:ee:03",
			device: {
				macAddress: "aa:bb:cc:dd:ee:03",
				hostname: "Xiaomi-12-Pro\u0007",
				interface: "wifi_5g",
				ipAddress: "192.168.1.40",
			},
		});
		writeNotifications([structured]);
		const reloaded = readNotifications()[0];
		expect(reloaded?.device).toEqual({
			macAddress: "AA:BB:CC:DD:EE:03",
			hostname: "Xiaomi-12-Pro",
			interface: "wifi_5g",
			ipAddress: "192.168.1.40",
		});

		// Adding/renaming/removing a nickname updates the resolved description cleanly
		expect(resolveNotificationDescription(reloaded, { "AA:BB:CC:DD:EE:03": "Ate Len" })).toBe(
			"Ate Len left the network.",
		);
		expect(resolveNotificationDescription(reloaded, { "AA:BB:CC:DD:EE:03": "Len Phone" })).toBe(
			"Len Phone left the network.",
		);
		expect(resolveNotificationDescription(reloaded, {})).toBe("Xiaomi-12-Pro left the network.");

		// Legacy stored notifications (no `device` metadata) still resolve saved nicknames cleanly
		const legacyLeft = createNotification({
			id: "legacy-left",
			type: "device_left",
			title: "Device disconnected",
			description: "Unknown Device left the network.",
			detail: "192.168.1.12 · AA:BB:CC:DD:EE:01",
			target: { view: "devices", tab: "connected" },
		});
		expect(resolveNotificationDescription(legacyLeft, { "AA:BB:CC:DD:EE:01": "TV" })).toBe(
			"TV left the network.",
		);
		expect(resolveNotificationDescription(legacyLeft, {})).toBe("Unknown Device left the network.");

		const legacyJoined = createNotification({
			id: "legacy-joined",
			type: "device_joined",
			title: "Device connected",
			description: "Unknown Device joined on 2.4 GHz Wi-Fi.",
			detail: "192.168.1.13 · AA:BB:CC:DD:EE:02",
			target: { view: "devices", tab: "connected", deviceMac: "AA:BB:CC:DD:EE:02" },
		});
		expect(resolveNotificationDescription(legacyJoined, { "AA:BB:CC:DD:EE:02": "Kesh" })).toBe(
			"Kesh joined on 2.4 GHz Wi-Fi.",
		);

		const legacyUnknown = createNotification({
			id: "legacy-unknown",
			type: "unknown_device",
			title: "New device joined your network",
			description: "studio-laptop (02:00:00:00:00:11)",
			target: { view: "devices", tab: "connected", deviceMac: "02:00:00:00:00:11" },
		});
		expect(
			resolveNotificationDescription(legacyUnknown, { "02:00:00:00:00:11": "Work MacBook" }),
		).toBe("Work MacBook (02:00:00:00:00:11)");

		// Non-device notifications remain untouched
		const wanOffline = createNotification({
			id: "wan-1",
			type: "wan_offline",
			title: "WAN internet disconnected",
			description: "INTERNET lost its internet connection.",
		});
		expect(resolveNotificationDescription(wanOffline, { "AA:BB:CC:DD:EE:01": "TV" })).toBe(
			"INTERNET lost its internet connection.",
		);
	});
});
