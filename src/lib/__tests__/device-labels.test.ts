import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { DEFAULT_UNKNOWN_DEVICE_NAME, resolveDeviceDisplayName } from "@/lib/device-display";
import {
	getDeviceLabel,
	MAX_DEVICE_LABEL_LENGTH,
	normalizeMac,
	readDeviceLabels,
	removeDeviceLabel,
	setDeviceLabel,
	useDeviceLabels,
} from "@/lib/device-labels";
import { clearDemoStorage, setStorageScope } from "@/lib/storage-scope";

const STORAGE_KEY = "zeddeck.deviceLabels.v1";

describe("device-labels", () => {
	it("normalizes MAC addresses by trimming and uppercasing", () => {
		expect(normalizeMac("  aa:bb:cc:dd:ee:01  ")).toBe("AA:BB:CC:DD:EE:01");
		expect(normalizeMac("")).toBe("");
	});

	it("strips control characters, trims whitespace, clamps nicknames to 32 characters, and removes entries when cleared", () => {
		expect(MAX_DEVICE_LABEL_LENGTH).toBe(32);

		const overlong = `  ${"LivingRoomDisplay".repeat(4)}  `;
		setDeviceLabel("aa:bb:cc:dd:ee:01", overlong);

		const storedRaw = window.localStorage.getItem(STORAGE_KEY);
		expect(storedRaw).not.toBeNull();
		const parsed = JSON.parse(storedRaw ?? "{}") as Record<string, string>;
		expect(parsed["AA:BB:CC:DD:EE:01"]).toBe(overlong.trim().slice(0, MAX_DEVICE_LABEL_LENGTH));
		expect(parsed["AA:BB:CC:DD:EE:01"].length).toBe(MAX_DEVICE_LABEL_LENGTH);

		// Strips control characters on save
		setDeviceLabel("aa:bb:cc:dd:ee:01", "  Kids\nTablet\t\x00Pro  ");
		const sanitizedRaw = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "{}") as Record<
			string,
			string
		>;
		expect(sanitizedRaw["AA:BB:CC:DD:EE:01"]).toBe("KidsTabletPro");

		// Lookup is case-insensitive and ignores prototype keys
		expect(getDeviceLabel(sanitizedRaw, "aa:bb:cc:dd:ee:01")).toBe("KidsTabletPro");
		expect(getDeviceLabel(sanitizedRaw, "toString")).toBeUndefined();

		// Whitespace-only or control-only label removes the entry and clears localStorage when last entry is removed
		setDeviceLabel("AA:BB:CC:DD:EE:01", " \n\t  ");
		expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull();
	});

	it("ignores empty MAC keys safely", () => {
		setDeviceLabel("   ", "Ignored Device");
		expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull();
		removeDeviceLabel("   ");
		expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull();
	});

	it("recovers gracefully from corrupted or non-object localStorage JSON", () => {
		window.localStorage.setItem(STORAGE_KEY, "{not-valid-json");
		const { result, unmount } = renderHook(() => useDeviceLabels());
		expect(result.current.labels).toEqual({});
		unmount();

		window.localStorage.setItem(STORAGE_KEY, JSON.stringify(["array-not-object"]));
		const arrayHook = renderHook(() => useDeviceLabels());
		expect(arrayHook.result.current.labels).toEqual({});
		arrayHook.unmount();

		// Filters out non-string values and sanitizes valid entries (including stripping control chars)
		window.localStorage.setItem(
			STORAGE_KEY,
			JSON.stringify({
				"aa:bb:cc:dd:ee:02": "  Work\n Laptop  ",
				"aa:bb:cc:dd:ee:03": 12345,
				"aa:bb:cc:dd:ee:04": "   ",
			}),
		);
		const mixedHook = renderHook(() => useDeviceLabels());
		expect(mixedHook.result.current.labels).toEqual({
			"AA:BB:CC:DD:EE:02": "Work Laptop",
		});
		mixedHook.unmount();
	});

	it("updates useDeviceLabels() reactively on setLabel, removeLabel, and storage events", () => {
		const { result } = renderHook(() => useDeviceLabels());
		expect(result.current.labels).toEqual({});

		act(() => {
			result.current.setLabel("aa:bb:cc:dd:ee:10", "  Desk MacBook  ");
		});
		expect(result.current.labels).toEqual({ "AA:BB:CC:DD:EE:10": "Desk MacBook" });

		// Updating to an identical value is a no-op keeping snapshot identity stable
		const snapshotBefore = result.current.labels;
		act(() => {
			result.current.setLabel("AA:BB:CC:DD:EE:10", "Desk MacBook");
		});
		expect(result.current.labels).toBe(snapshotBefore);

		// Cross-tab storage event refreshes snapshot
		act(() => {
			window.localStorage.setItem(
				STORAGE_KEY,
				JSON.stringify({ "AA:BB:CC:DD:EE:11": "Kitchen Speaker" }),
			);
			window.dispatchEvent(new StorageEvent("storage", { key: STORAGE_KEY }));
		});
		expect(result.current.labels).toEqual({ "AA:BB:CC:DD:EE:11": "Kitchen Speaker" });

		// Removing via hook removes entry and updates state
		act(() => {
			result.current.removeLabel("aa:bb:cc:dd:ee:11");
		});
		expect(result.current.labels).toEqual({});
		expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull();
	});

	it("resolves device display names with nickname -> hostname -> Unknown Device precedence across scopes", () => {
		setStorageScope("live");
		window.localStorage.clear();
		clearDemoStorage();

		// 1. Saved nickname wins over router hostname (even when router reports "Unknown Device" or a hostname)
		setDeviceLabel("aa:bb:cc:dd:ee:21", "TV");
		setDeviceLabel("aa:bb:cc:dd:ee:22", "Ate Len");
		expect(readDeviceLabels()).toEqual({
			"AA:BB:CC:DD:EE:21": "TV",
			"AA:BB:CC:DD:EE:22": "Ate Len",
		});

		expect(
			resolveDeviceDisplayName({
				macAddress: "aa:bb:cc:dd:ee:21",
				hostname: "Unknown Device",
			}),
		).toBe("TV");
		expect(
			resolveDeviceDisplayName({
				macAddress: "AA:BB:CC:DD:EE:22",
				hostname: "Xiaomi-12-Pro",
			}),
		).toBe("Ate Len");

		// Explicit trimmed nickname overrides map lookup, while whitespace-only falls through
		expect(
			resolveDeviceDisplayName({
				macAddress: "AA:BB:CC:DD:EE:22",
				hostname: "Xiaomi-12-Pro",
				nickname: "  Living Room  ",
			}),
		).toBe("Living Room");
		expect(
			resolveDeviceDisplayName({
				macAddress: "AA:BB:CC:DD:EE:99",
				hostname: "  Xiaomi-12-Pro  ",
				nickname: "   ",
			}),
		).toBe("Xiaomi-12-Pro");

		// 2. Hostname fallback when no saved nickname exists
		expect(
			resolveDeviceDisplayName({
				macAddress: "AA:BB:CC:DD:EE:99",
				hostname: "Xiaomi-12-Pro",
			}),
		).toBe("Xiaomi-12-Pro");

		// 3. "Unknown Device" fallback when both nickname and hostname are blank/missing
		expect(
			resolveDeviceDisplayName({
				macAddress: "AA:BB:CC:DD:EE:99",
				hostname: "   ",
			}),
		).toBe(DEFAULT_UNKNOWN_DEVICE_NAME);
		expect(resolveDeviceDisplayName({ macAddress: "AA:BB:CC:DD:EE:99" })).toBe("Unknown Device");

		// 4. Demo scope stays isolated from live saved labels
		setStorageScope("demo");
		expect(
			resolveDeviceDisplayName({
				macAddress: "AA:BB:CC:DD:EE:21",
				hostname: "Xiaomi-12-Pro",
			}),
		).toBe("Xiaomi-12-Pro");
		setDeviceLabel("AA:BB:CC:DD:EE:21", "Demo TV");
		expect(
			resolveDeviceDisplayName({
				macAddress: "AA:BB:CC:DD:EE:21",
				hostname: "Xiaomi-12-Pro",
			}),
		).toBe("Demo TV");

		clearDemoStorage();
		setStorageScope("live");
		window.localStorage.clear();
	});
});
