import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import {
	getDeviceLabel,
	MAX_DEVICE_LABEL_LENGTH,
	normalizeMac,
	removeDeviceLabel,
	setDeviceLabel,
	useDeviceLabels,
} from "@/lib/device-labels";

const STORAGE_KEY = "zeddeck.deviceLabels.v1";

describe("device-labels", () => {
	it("normalizes MAC addresses by trimming and uppercasing", () => {
		expect(normalizeMac("  aa:bb:cc:dd:ee:01  ")).toBe("AA:BB:CC:DD:EE:01");
		expect(normalizeMac("")).toBe("");
	});

	it("trims whitespace, clamps nicknames to 48 characters, and removes entries when cleared", () => {
		const overlong = `  ${"LivingRoomDisplay".repeat(5)}  `;
		setDeviceLabel("aa:bb:cc:dd:ee:01", overlong);

		const storedRaw = window.localStorage.getItem(STORAGE_KEY);
		expect(storedRaw).not.toBeNull();
		const parsed = JSON.parse(storedRaw ?? "{}") as Record<string, string>;
		expect(parsed["AA:BB:CC:DD:EE:01"]).toBe(overlong.trim().slice(0, MAX_DEVICE_LABEL_LENGTH));
		expect(parsed["AA:BB:CC:DD:EE:01"].length).toBe(MAX_DEVICE_LABEL_LENGTH);

		// Lookup is case-insensitive and ignores prototype keys
		expect(getDeviceLabel(parsed, "aa:bb:cc:dd:ee:01")).toBe(parsed["AA:BB:CC:DD:EE:01"]);
		expect(getDeviceLabel(parsed, "toString")).toBeUndefined();

		// Whitespace-only label removes the entry and clears localStorage when last entry is removed
		setDeviceLabel("AA:BB:CC:DD:EE:01", "   ");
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

		// Filters out non-string values and sanitizes valid entries
		window.localStorage.setItem(
			STORAGE_KEY,
			JSON.stringify({
				"aa:bb:cc:dd:ee:02": "  Work Laptop  ",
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
});
