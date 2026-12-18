import { beforeEach, describe, expect, it } from "vitest";

import {
	appendNotification,
	createNotification,
	DEFAULT_NOTIFICATION_PREFS,
	getNotificationCategory,
	getNotificationSoundCue,
	isNotificationCategoryEnabled,
	markAllNotificationsAsRead,
	markNotificationReadById,
	MAX_NOTIFICATIONS,
	NOTIFICATION_PREFS_STORAGE_KEY,
	NOTIFICATIONS_STORAGE_KEY,
	readNotificationPrefs,
	readNotifications,
	sanitizeNotificationPrefs,
	validateNotificationPrefs,
	writeNotificationPrefs,
	writeNotifications,
	type AppNotification,
} from "@/lib/notifications";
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
