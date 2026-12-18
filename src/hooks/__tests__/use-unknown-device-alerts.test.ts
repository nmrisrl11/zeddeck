import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mockTauriApi = vi.hoisted(() => ({
	isTauriRuntime: vi.fn(() => false),
	getNativeNotificationStatus: vi.fn(),
	sendNativeNotification: vi.fn(),
}));

vi.mock("@/lib/tauri-api", async (importOriginal) => {
	const actual = await importOriginal<typeof import("@/lib/tauri-api")>();
	return {
		...actual,
		...mockTauriApi,
	};
});

import {
	clearKnownMacs,
	KNOWN_MACS_STORAGE_KEY,
	readKnownMacs,
	sendDesktopNotification,
	useUnknownDeviceAlerts,
	writeKnownMacs,
} from "@/hooks/use-unknown-device-alerts";
import { useRouterStore } from "@/stores/router-store";
import type { ConnectedDevice, DashboardState, RouterInfo } from "@/types/router";

const sampleInfo: RouterInfo = {
	model: "F670L",
	gatewayUrl: "https://192.168.1.1",
	firmwareVersion: "V9.0.10P1N1",
	hardwareVersion: "V9.0",
	serialNumber: "TEST-SN-0002",
};

function makeDevice(macAddress: string, hostname: string): ConnectedDevice {
	return {
		id: `dev-${macAddress}`,
		hostname,
		ipAddress: "192.168.1.50",
		ipv6Address: null,
		macAddress,
		interface: "wifi_5g",
		ssidIndex: 5,
		ssidName: "ZedNet",
		lanPort: null,
		active: true,
		signalStrength: -60,
		txRateMbps: 433,
		rxRateMbps: 433,
	};
}

function makeDashboard(devices: ConnectedDevice[], lastSyncedAt: number): DashboardState {
	return {
		info: sampleInfo,
		status: {
			connected: true,
			uptimeSeconds: 3600,
			cpuUsagePercent: 10,
			memoryUsagePercent: 40,
			wifi24gCount: 0,
			wifi5gCount: devices.length,
			lanCount: 0,
			totalDevices: devices.length,
			lastSyncedAt,
		},
		devices,
		wifi: [],
		parentalControls: [],
	};
}

const originalNotificationDescriptor = Object.getOwnPropertyDescriptor(window, "Notification");

function mockNotificationClass(permission: NotificationPermission): ReturnType<typeof vi.fn> {
	const ctorSpy = vi.fn();

	class MockNotification {
		static permission: NotificationPermission = permission;
		static requestPermission = vi.fn().mockResolvedValue(permission);

		constructor(title: string, options?: NotificationOptions) {
			ctorSpy(title, options);
		}
	}

	Object.defineProperty(window, "Notification", {
		configurable: true,
		writable: true,
		value: MockNotification,
	});

	return ctorSpy;
}

beforeEach(() => {
	clearKnownMacs();
	window.localStorage.clear();
	vi.clearAllMocks();
	mockTauriApi.isTauriRuntime.mockReturnValue(false);
	useRouterStore.getState().rehydrateScopedState();
	useRouterStore.getState().clearNotifications();
	useRouterStore.setState({
		connection: { status: "idle" },
		dashboard: null,
		unknownDeviceAlerts: true,
	});
});

afterEach(() => {
	if (originalNotificationDescriptor) {
		Object.defineProperty(window, "Notification", originalNotificationDescriptor);
	} else {
		Reflect.deleteProperty(window, "Notification");
	}
});

describe("known MAC storage helpers", () => {
	it("normalizes, deduplicates, sorts, and handles corrupted localStorage JSON safely", () => {
		writeKnownMacs(["aa:bb:cc:dd:ee:02", "AA:BB:CC:DD:EE:01", "aa:bb:cc:dd:ee:02", "   "]);
		expect(window.localStorage.getItem(KNOWN_MACS_STORAGE_KEY)).toBe(
			JSON.stringify(["AA:BB:CC:DD:EE:01", "AA:BB:CC:DD:EE:02"]),
		);
		expect(Array.from(readKnownMacs())).toEqual(["AA:BB:CC:DD:EE:01", "AA:BB:CC:DD:EE:02"]);

		window.localStorage.setItem(KNOWN_MACS_STORAGE_KEY, "{broken-json");
		expect(readKnownMacs().size).toBe(0);

		window.localStorage.setItem(KNOWN_MACS_STORAGE_KEY, JSON.stringify({ not: "an-array" }));
		expect(readKnownMacs().size).toBe(0);

		writeKnownMacs([]);
		expect(window.localStorage.getItem(KNOWN_MACS_STORAGE_KEY)).toBeNull();
	});
});

describe("useUnknownDeviceAlerts", () => {
	it("silently seeds initial devices on connect and alerts only on brand-new MACs in subsequent polls", () => {
		const notificationSpy = mockNotificationClass("granted");
		const existingDevice = makeDevice("aa:bb:cc:dd:ee:01", "MainLaptop");

		useRouterStore.setState({
			connection: { status: "connected", info: sampleInfo },
			dashboard: makeDashboard([existingDevice], 1_700_000_000),
			unknownDeviceAlerts: true,
		});

		renderHook(() => useUnknownDeviceAlerts());

		// Initial connect seeds silently without raising a false alert
		expect(useRouterStore.getState().notifications).toEqual([]);
		expect(notificationSpy).not.toHaveBeenCalled();
		expect(Array.from(readKnownMacs())).toEqual(["AA:BB:CC:DD:EE:01"]);

		// Subsequent poll introduces one genuinely new MAC plus a duplicate casing of an existing MAC
		const intruderDevice = makeDevice("aa:bb:cc:dd:ee:99", "UnknownPhone");
		act(() => {
			useRouterStore.setState({
				dashboard: makeDashboard(
					[
						makeDevice("AA:BB:CC:DD:EE:01", "MainLaptop"),
						intruderDevice,
						makeDevice("AA:BB:CC:DD:EE:99", "UnknownPhoneDuplicate"),
					],
					1_700_000_010,
				),
			});
		});

		const unknownNotifications = useRouterStore
			.getState()
			.notifications.filter((n) => n.type === "unknown_device");
		expect(unknownNotifications).toHaveLength(1);
		expect(unknownNotifications[0]?.description).toContain("UnknownPhone");
		expect(unknownNotifications[0]?.target).toEqual({
			view: "devices",
			tab: "connected",
			deviceMac: "AA:BB:CC:DD:EE:99",
		});
		expect(Array.from(readKnownMacs())).toEqual(["AA:BB:CC:DD:EE:01", "AA:BB:CC:DD:EE:99"]);
		expect(notificationSpy).toHaveBeenCalledTimes(1);
		expect(notificationSpy).toHaveBeenCalledWith(
			"New device joined your network",
			expect.objectContaining({
				body: "UnknownPhone (aa:bb:cc:dd:ee:99)",
				tag: "zeddeck-unknown-device",
			}),
		);
	});

	it("does not record alerts or fire notifications when unknownDeviceAlerts is disabled", () => {
		const notificationSpy = mockNotificationClass("granted");
		const initialDevice = makeDevice("AA:BB:CC:DD:EE:01", "Desktop");

		useRouterStore.setState({
			connection: { status: "connected", info: sampleInfo },
			dashboard: makeDashboard([initialDevice], 1_700_000_000),
			unknownDeviceAlerts: false,
		});

		renderHook(() => useUnknownDeviceAlerts());

		act(() => {
			useRouterStore.setState({
				dashboard: makeDashboard(
					[initialDevice, makeDevice("AA:BB:CC:DD:EE:02", "GuestTablet")],
					1_700_000_010,
				),
			});
		});

		expect(useRouterStore.getState().notifications).toEqual([]);
		expect(notificationSpy).not.toHaveBeenCalled();
		expect(Array.from(readKnownMacs())).toEqual(["AA:BB:CC:DD:EE:01", "AA:BB:CC:DD:EE:02"]);
	});

	it("re-baselines cleanly on resetKnownDevices() and detects reappearing dropped devices", () => {
		const deviceA = makeDevice("AA:BB:CC:DD:EE:01", "DeviceA");
		const deviceB = makeDevice("AA:BB:CC:DD:EE:02", "DeviceB");

		useRouterStore.setState({
			connection: { status: "connected", info: sampleInfo },
			dashboard: makeDashboard([deviceA], 1_700_000_000),
			unknownDeviceAlerts: true,
		});

		renderHook(() => useUnknownDeviceAlerts());

		// DeviceB joins -> triggers alert
		act(() => {
			useRouterStore.setState({
				dashboard: makeDashboard([deviceA, deviceB], 1_700_000_010),
			});
		});
		expect(
			useRouterStore.getState().notifications.filter((n) => n.type === "unknown_device"),
		).toHaveLength(1);

		// DeviceB leaves, then user clicks resetKnownDevices() to re-baseline to currently connected devices ([deviceA])
		act(() => {
			useRouterStore.setState({
				dashboard: makeDashboard([deviceA], 1_700_000_020),
			});
			useRouterStore.getState().resetKnownDevices();
		});

		expect(Array.from(readKnownMacs())).toEqual(["AA:BB:CC:DD:EE:01"]);

		// DeviceB returns after re-baseline -> detected as unknown again
		act(() => {
			useRouterStore.setState({
				dashboard: makeDashboard([deviceA, deviceB], 1_700_000_030),
			});
		});
		expect(
			useRouterStore.getState().notifications.filter((n) => n.type === "unknown_device"),
		).toHaveLength(2);
	});

	it("uses Rust sendNativeNotification IPC inside Tauri runtime and falls back to browser Notification on failure", async () => {
		const notificationSpy = mockNotificationClass("granted");
		mockTauriApi.isTauriRuntime.mockReturnValue(true);
		mockTauriApi.sendNativeNotification.mockResolvedValueOnce(true);

		const sentNative = await sendDesktopNotification("WAN alert", "Connection restored");
		expect(sentNative).toBe(true);
		expect(mockTauriApi.sendNativeNotification).toHaveBeenCalledWith(
			"WAN alert",
			"Connection restored",
		);
		expect(notificationSpy).not.toHaveBeenCalled();

		// Graceful fallback when native IPC throws
		mockTauriApi.sendNativeNotification.mockRejectedValueOnce(new Error("native unavailable"));
		const sentFallback = await sendDesktopNotification("WAN alert", "Connection lost", "wan-tag");
		expect(sentFallback).toBe(true);
		expect(notificationSpy).toHaveBeenCalledWith(
			"WAN alert",
			expect.objectContaining({ body: "Connection lost", tag: "wan-tag" }),
		);
	});
});
