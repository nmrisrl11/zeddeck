import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useTheme } from "@/hooks/use-theme";

import {
	clearKnownMacs,
	KNOWN_MACS_STORAGE_KEY,
	readKnownMacs,
	writeKnownMacs,
} from "@/hooks/use-unknown-device-alerts";
import {
	clearDeviceEvents,
	DEVICE_EVENTS_STORAGE_KEY,
	readDeviceEvents,
	writeDeviceEvents,
	type DeviceActivityEvent,
} from "@/lib/device-events";
import { setDeviceLabel, useDeviceLabels } from "@/lib/device-labels";
import {
	clearDemoStorage,
	getScopedStorageItem,
	getStorageScope,
	removeScopedStorageItem,
	setScopedStorageItem,
	setStorageScope,
	subscribeStorageScope,
} from "@/lib/storage-scope";

const LABELS_STORAGE_KEY = "zeddeck.deviceLabels.v1";

function makeEvent(id: string, macAddress: string, hostname: string): DeviceActivityEvent {
	return {
		id,
		type: "joined",
		timestamp: 1_700_000_000_000,
		macAddress,
		hostname,
		ipAddress: "192.168.1.50",
		interface: "wifi_5g",
	};
}

describe("storage-scope (live vs. demo isolation)", () => {
	beforeEach(() => {
		clearDemoStorage();
		setStorageScope("live");
		window.localStorage.clear();
	});

	afterEach(() => {
		clearDemoStorage();
		setStorageScope("live");
		window.localStorage.clear();
	});

	it("isolates demo reads, writes, removals, and clears from window.localStorage", () => {
		expect(getStorageScope()).toBe("live");

		setScopedStorageItem("zeddeck.test.key", "live-value");
		expect(window.localStorage.getItem("zeddeck.test.key")).toBe("live-value");
		expect(getScopedStorageItem("zeddeck.test.key")).toBe("live-value");

		const listener = vi.fn();
		const unsubscribe = subscribeStorageScope(listener);

		setStorageScope("demo");
		expect(getStorageScope()).toBe("demo");
		expect(listener).toHaveBeenCalledTimes(1);

		// Demo cannot read live localStorage
		expect(getScopedStorageItem("zeddeck.test.key")).toBeNull();

		// Demo writes and removals never touch window.localStorage
		setScopedStorageItem("zeddeck.test.key", "demo-value");
		setScopedStorageItem("zeddeck.demo.only", "sandbox");
		expect(getScopedStorageItem("zeddeck.test.key")).toBe("demo-value");
		expect(window.localStorage.getItem("zeddeck.test.key")).toBe("live-value");
		expect(window.localStorage.getItem("zeddeck.demo.only")).toBeNull();

		removeScopedStorageItem("zeddeck.test.key");
		expect(getScopedStorageItem("zeddeck.test.key")).toBeNull();
		expect(window.localStorage.getItem("zeddeck.test.key")).toBe("live-value");

		clearDemoStorage();
		expect(getScopedStorageItem("zeddeck.demo.only")).toBeNull();
		expect(listener).toHaveBeenCalledTimes(2);

		setStorageScope("live");
		expect(listener).toHaveBeenCalledTimes(3);
		expect(getScopedStorageItem("zeddeck.test.key")).toBe("live-value");

		unsubscribe();
		setStorageScope("demo");
		expect(listener).toHaveBeenCalledTimes(3);
	});

	it("keeps device events, nicknames, and known MACs 100% untouched in live localStorage across a demo session", () => {
		const liveEvent = makeEvent("live-1", "AA:BB:CC:DD:EE:01", "live-laptop");
		writeDeviceEvents([liveEvent]);
		setDeviceLabel("AA:BB:CC:DD:EE:01", "Work Laptop");
		writeKnownMacs(["AA:BB:CC:DD:EE:01"]);

		const liveRawSnapshot = {
			events: window.localStorage.getItem(DEVICE_EVENTS_STORAGE_KEY),
			labels: window.localStorage.getItem(LABELS_STORAGE_KEY),
			knownMacs: window.localStorage.getItem(KNOWN_MACS_STORAGE_KEY),
		};

		const { result } = renderHook(() => useDeviceLabels());
		expect(result.current.labels).toEqual({ "AA:BB:CC:DD:EE:01": "Work Laptop" });

		// Enter demo session and mutate every persisted domain
		act(() => {
			clearDemoStorage();
			setStorageScope("demo");
		});
		expect(result.current.labels).toEqual({});
		expect(readDeviceEvents()).toEqual([]);
		expect(Array.from(readKnownMacs())).toEqual([]);

		act(() => {
			writeDeviceEvents([
				makeEvent("demo-1", "DE:AD:BE:EF:00:01", "demo-tv"),
				makeEvent("demo-2", "DE:AD:BE:EF:00:02", "demo-phone"),
				makeEvent("demo-3", "DE:AD:BE:EF:00:03", "demo-tablet"),
			]);
			result.current.setLabel("DE:AD:BE:EF:00:01", "Demo TV");
			writeKnownMacs(["DE:AD:BE:EF:00:01", "DE:AD:BE:EF:00:02"]);
		});

		expect(readDeviceEvents()).toHaveLength(3);
		expect(result.current.labels).toEqual({ "DE:AD:BE:EF:00:01": "Demo TV" });
		expect(Array.from(readKnownMacs())).toEqual(["DE:AD:BE:EF:00:01", "DE:AD:BE:EF:00:02"]);

		// Clearing inside demo must NOT clear live localStorage
		act(() => {
			clearDeviceEvents();
			clearKnownMacs();
		});
		expect(window.localStorage.getItem(DEVICE_EVENTS_STORAGE_KEY)).toBe(liveRawSnapshot.events);
		expect(window.localStorage.getItem(LABELS_STORAGE_KEY)).toBe(liveRawSnapshot.labels);
		expect(window.localStorage.getItem(KNOWN_MACS_STORAGE_KEY)).toBe(liveRawSnapshot.knownMacs);

		// Exit demo back to live -> live data is completely preserved and React hook re-syncs
		act(() => {
			clearDemoStorage();
			setStorageScope("live");
		});
		expect(result.current.labels).toEqual({ "AA:BB:CC:DD:EE:01": "Work Laptop" });
		expect(readDeviceEvents()).toEqual([liveEvent]);
		expect(Array.from(readKnownMacs())).toEqual(["AA:BB:CC:DD:EE:01"]);
	});

	it("keeps zeddeck.theme.v1 untouched in live localStorage during demo mode and restores live theme on exit", () => {
		const { result } = renderHook(() => useTheme());

		act(() => {
			result.current.setTheme("dark");
		});
		expect(window.localStorage.getItem("zeddeck.theme.v1")).toBe("dark");
		expect(result.current.theme).toBe("dark");

		act(() => {
			setStorageScope("demo");
		});
		act(() => {
			result.current.setTheme("light");
		});

		// Theme updates visually in-memory without mutating live localStorage
		expect(result.current.theme).toBe("light");
		expect(window.localStorage.getItem("zeddeck.theme.v1")).toBe("dark");

		// Leaving demo restores the persisted live theme
		act(() => {
			setStorageScope("live");
		});
		expect(result.current.theme).toBe("dark");
		expect(window.localStorage.getItem("zeddeck.theme.v1")).toBe("dark");
	});
});
