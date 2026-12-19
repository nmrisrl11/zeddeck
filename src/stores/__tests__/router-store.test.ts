import { beforeEach, describe, expect, it, vi } from "vitest";

import type {
	DashboardState,
	DdnsConfig,
	DhcpState,
	NetworkTelemetry,
	PonOpticalInfo,
	PortForwardingRule,
	RouterDiagnosticResult,
	RouterInfo,
	RouterLogState,
	RouterSecurityState,
	SavedProfile,
	UrlFilterState,
	WifiAdvancedSettings,
	WifiRadioRfConfig,
	WlanMacFilterState,
} from "@/types/router";

const mockApi = vi.hoisted(() => ({
	connectRouter: vi.fn(),
	connectSavedRouter: vi.fn(),
	connectSavedProfile: vi.fn(),
	disconnectRouter: vi.fn(),
	getSavedProfile: vi.fn(),
	getSavedProfiles: vi.fn(),
	saveRouterProfile: vi.fn(),
	deleteRouterProfile: vi.fn(),
	clearSavedProfile: vi.fn(),
	fetchDashboardState: vi.fn(),
	getWlanMacFilterState: vi.fn(),
	setWlanMacFilterPolicy: vi.fn(),
	saveWlanMacFilterRule: vi.fn(),
	deleteWlanMacFilterRule: vi.fn(),
	getPortForwardingRules: vi.fn(),
	savePortForwardingRule: vi.fn(),
	deletePortForwardingRule: vi.fn(),
	getDhcpState: vi.fn(),
	saveDhcpStaticLease: vi.fn(),
	deleteDhcpStaticLease: vi.fn(),
	getWifiRfConfigs: vi.fn(),
	updateWifiRfConfig: vi.fn(),
	getRouterSecurityState: vi.fn(),
	updateDmzConfig: vi.fn(),
	updateFirewallConfig: vi.fn(),
	updateUpnpConfig: vi.fn(),
	getUrlFilterState: vi.fn(),
	setUrlFilterPolicy: vi.fn(),
	saveUrlFilterRule: vi.fn(),
	deleteUrlFilterRule: vi.fn(),
	runRouterDiagnostic: vi.fn(),
	getRouterLogs: vi.fn(),
	getDdnsConfig: vi.fn(),
	updateDdnsConfig: vi.fn(),
	updateWifiNetwork: vi.fn(),
	getWifiAdvancedSettings: vi.fn(),
	setWifiRadioEnabled: vi.fn(),
	setWifiRadioSchedule: vi.fn(),
	setBandSteeringEnabled: vi.fn(),
	updateBandSteeringConfig: vi.fn(),
	setIsolateAllSsid: vi.fn(),
	setWpsEnabled: vi.fn(),
	triggerChannelRefresh: vi.fn(),
	scanSurroundingWifi: vi.fn(),
	getNetworkTelemetry: vi.fn(),
	getPonOpticalInfo: vi.fn(),
	changeAdminPassword: vi.fn(),
	saveParentalControl: vi.fn(),
	deleteParentalControl: vi.fn(),
	setMinimizeToTray: vi.fn(),
	getNativeNotificationStatus: vi.fn(),
	sendNativeNotification: vi.fn(),
	getAutostartEnabled: vi.fn(),
	setAutostartEnabled: vi.fn(),
	checkForAppUpdate: vi.fn(),
	installAppUpdate: vi.fn(),
	sendWakeOnLan: vi.fn(),
	runLocalDiagnostic: vi.fn(),
	rebootRouter: vi.fn(),
}));

vi.mock("@/lib/tauri-api", async (importOriginal) => {
	const actual = await importOriginal<typeof import("@/lib/tauri-api")>();
	return {
		...actual,
		...mockApi,
	};
});

import { readKnownMacs, writeKnownMacs } from "@/hooks/use-unknown-device-alerts";
import { writeDeviceEvents } from "@/lib/device-events";
import { setDeviceLabel } from "@/lib/device-labels";
import { DEFAULT_NOTIFICATION_PREFS, NOTIFICATIONS_STORAGE_KEY } from "@/lib/notifications";
import { DEFAULT_ZTE_LUA_CAPABILITIES } from "@/lib/router-capabilities";
import { clearDemoStorage, setStorageScope } from "@/lib/storage-scope";
import { RouterApiError } from "@/lib/tauri-api";
import {
	PREF_AUTO_CHECK_UPDATES_KEY,
	PREF_MINIMIZE_TO_TRAY_KEY,
	PREF_POLLING_INTERVAL_MS_KEY,
	PREF_UNKNOWN_DEVICE_ALERTS_KEY,
	PREF_WAN_ALERTS_KEY,
	REFRESH_THROTTLE_MS,
	useRouterStore,
} from "@/stores/router-store";

function createDeferred<T>() {
	let resolve!: (value: T | PromiseLike<T>) => void;
	let reject!: (reason?: unknown) => void;
	const promise = new Promise<T>((res, rej) => {
		resolve = res;
		reject = rej;
	});
	return { promise, resolve, reject };
}

const sampleInfo: RouterInfo = {
	model: "F670L",
	gatewayUrl: "https://192.168.1.1",
	firmwareVersion: "V9.0.10P1N1",
	hardwareVersion: "V9.0",
	serialNumber: "TEST-SN-0001",
};

const sampleDashboard: DashboardState = {
	info: sampleInfo,
	status: {
		connected: true,
		uptimeSeconds: 7200,
		cpuUsagePercent: 12,
		memoryUsagePercent: 44,
		wifi24gCount: 1,
		wifi5gCount: 1,
		lanCount: 0,
		totalDevices: 2,
		lastSyncedAt: 1_700_000_000,
	},
	devices: [
		{
			id: "dev-1",
			hostname: "work-laptop",
			ipAddress: "192.168.1.10",
			ipv6Address: null,
			macAddress: "AA:BB:CC:DD:EE:01",
			interface: "wifi_5g",
			ssidIndex: 5,
			ssidName: "ZedNet_5G",
			lanPort: null,
			active: true,
			signalStrength: -55,
			txRateMbps: 866,
			rxRateMbps: 866,
		},
	],
	wifi: [
		{
			id: "DEV.WIFI.AP1",
			pskId: "DEV.WIFI.AP1.PSK1",
			alias: "SSID1",
			band: "2.4G",
			ssid: "ZedNet",
			enabled: true,
			securityMode: "WPA2-PSK",
			password: null,
			hidden: false,
		},
	],
	parentalControls: [],
};

const sampleMacFilter: WlanMacFilterState = {
	policies: [{ ssidId: "DEV.WIFI.AP1", alias: "SSID1", band: "2.4G", mode: "ban" }],
	rules: [
		{
			id: "ACL1",
			name: "Blocked Guest",
			ssidId: "DEV.WIFI.AP1",
			ssidAlias: "SSID1",
			macAddress: "AA:BB:CC:DD:EE:99",
		},
	],
};

const sampleTelemetry: NetworkTelemetry = {
	wanConnections: [
		{
			id: "WAN1",
			name: "INTERNET",
			status: "Connected",
			ipAddress: "100.64.0.10",
			ipv6Address: null,
			gateway: "100.64.0.1",
			dnsServers: ["1.1.1.1"],
			uptimeSeconds: 7200,
			connectionType: "IPoE",
		},
	],
	lanPorts: [
		{
			id: "LAN1",
			name: "LAN1",
			linked: true,
			speedMbps: 1000,
			duplex: "Full",
			rxBytes: 1024,
			txBytes: 2048,
			rxPackets: 10,
			txPackets: 20,
		},
	],
};

const sampleWifiAdvanced: WifiAdvancedSettings = {
	radios: [
		{ id: "DEV.WIFI.RD1", band: "2.4G", enabled: true },
		{ id: "DEV.WIFI.RD2", band: "5G", enabled: true },
	],
	bandSteeringEnabled: true,
	ssidSyncEnabled: false,
	isolateAllSsid: false,
	wpsEnabled: false,
};

const sampleSavedProfile: SavedProfile = {
	gatewayUrl: "https://192.168.1.1",
	username: "admin",
	hasSavedPassword: true,
};

function setupHealthyConnectMocks(): void {
	mockApi.connectRouter.mockResolvedValue(sampleInfo);
	mockApi.connectSavedRouter.mockResolvedValue(sampleInfo);
	mockApi.disconnectRouter.mockResolvedValue(undefined);
	mockApi.getSavedProfile.mockResolvedValue(sampleSavedProfile);
	mockApi.getSavedProfiles.mockResolvedValue({
		activeProfileId: "profile-1",
		profiles: [
			{
				id: "profile-1",
				name: "Home Router",
				gatewayUrl: sampleSavedProfile.gatewayUrl,
				username: sampleSavedProfile.username,
				hasSavedPassword: sampleSavedProfile.hasSavedPassword,
				lastConnectedAt: 1_700_000_000,
			},
		],
	});
	mockApi.fetchDashboardState.mockResolvedValue(sampleDashboard);
	mockApi.getWlanMacFilterState.mockResolvedValue(sampleMacFilter);
	mockApi.getNetworkTelemetry.mockResolvedValue(sampleTelemetry);
	mockApi.getWifiAdvancedSettings.mockResolvedValue(sampleWifiAdvanced);
}

beforeEach(async () => {
	clearDemoStorage();
	setStorageScope("live");
	mockApi.disconnectRouter.mockResolvedValue(undefined);
	await useRouterStore.getState().disconnect();
	vi.clearAllMocks();
	useRouterStore.setState({
		savedProfile: null,
		savedProfileLoaded: false,
		savedProfiles: { activeProfileId: null, profiles: [] },
		savedProfilesLoaded: false,
		autoRefresh: true,
		pollingIntervalMs: 15_000,
		minimizeToTray: false,
		unknownDeviceAlerts: false,
		wanAlertsEnabled: false,
		autoCheckUpdates: false,
		deviceEvents: [],
		notifications: [],
		notificationPrefs: {
			...DEFAULT_NOTIFICATION_PREFS,
			notifyUnknownDevice: false,
			notifyWan: false,
		},
		devicesTab: "connected",
		wifiTab: "networks",
		parentalTab: "wlan-mac",
		systemTab: "general",
		inspectedDeviceMac: null,
		globalSearchOpen: false,
	});
	window.localStorage.clear();
});

describe("useRouterStore", () => {
	it("connects, syncs dashboard + MAC filter + telemetry + wifiAdvanced, and never persists admin passwords", async () => {
		setupHealthyConnectMocks();
		const adminPassword = "SuperSecretAdminLogin!2026";

		await useRouterStore.getState().connect({
			gateway: "https://192.168.1.1",
			username: "admin",
			password: adminPassword,
			save: true,
		});

		const state = useRouterStore.getState();
		expect(state.connection).toEqual({ status: "connected", info: sampleInfo });
		expect(state.dashboard).toEqual(sampleDashboard);
		expect(state.wlanMacFilter).toEqual(sampleMacFilter);
		expect(state.networkTelemetry).toEqual(sampleTelemetry);
		expect(state.wifiAdvanced).toEqual(sampleWifiAdvanced);
		expect(state.savedProfile).toEqual(sampleSavedProfile);
		expect(state.savedProfileLoaded).toBe(true);
		expect(state.isRefreshing).toBe(false);
		expect(state.refreshError).toBeNull();

		// Security invariant: admin password is NEVER stored in Zustand state or localStorage
		expect(JSON.stringify(state)).not.toContain(adminPassword);
		expect(JSON.stringify(window.localStorage)).not.toContain(adminPassword);
	});

	it("degrades WLAN MAC filter gracefully on unsupportedPrivilege during connectSaved", async () => {
		setupHealthyConnectMocks();
		mockApi.getWlanMacFilterState.mockRejectedValue(
			new RouterApiError("unsupportedPrivilege", "User account lacks ACL privileges."),
		);

		await useRouterStore.getState().connectSaved();

		const state = useRouterStore.getState();
		expect(mockApi.connectSavedRouter).toHaveBeenCalledTimes(1);
		expect(state.connection.status).toBe("connected");
		expect(state.wlanMacFilter).toEqual({ policies: [], rules: [] });
		expect(state.networkTelemetry).toEqual(sampleTelemetry);
		expect(state.wifiAdvanced).toEqual(sampleWifiAdvanced);
	});

	it("disconnect clears session slices and resets navigation/device filters", async () => {
		setupHealthyConnectMocks();
		await useRouterStore.getState().connectSaved();

		useRouterStore.getState().openDevicesWithBand("wifi_5g");
		expect(useRouterStore.getState().activeView).toBe("devices");
		expect(useRouterStore.getState().deviceBandFilter).toBe("wifi_5g");

		await useRouterStore.getState().disconnect();

		const state = useRouterStore.getState();
		expect(mockApi.disconnectRouter).toHaveBeenCalledTimes(1);
		expect(state.connection).toEqual({ status: "idle" });
		expect(state.dashboard).toBeNull();
		expect(state.wlanMacFilter).toBeNull();
		expect(state.networkTelemetry).toBeNull();
		expect(state.wifiAdvanced).toBeNull();
		expect(state.activeView).toBe("overview");
		expect(state.deviceBandFilter).toBe("all");
	});

	it("drops stale refreshDashboard responses that resolve after disconnect (race guard)", async () => {
		setupHealthyConnectMocks();
		await useRouterStore.getState().connectSaved();

		const deferredRefresh = createDeferred<DashboardState>();
		mockApi.fetchDashboardState.mockReturnValueOnce(deferredRefresh.promise);

		const refreshPromise = useRouterStore.getState().refreshDashboard();
		expect(useRouterStore.getState().isRefreshing).toBe(true);

		// User disconnects while refresh IPC is still in flight
		await useRouterStore.getState().disconnect();
		expect(useRouterStore.getState().connection).toEqual({ status: "idle" });

		// Now the stale refresh resolves — it MUST NOT resurrect the disconnected session
		deferredRefresh.resolve(sampleDashboard);
		await refreshPromise;

		const state = useRouterStore.getState();
		expect(state.connection).toEqual({ status: "idle" });
		expect(state.dashboard).toBeNull();
		expect(state.isRefreshing).toBe(false);
	});

	it("transitions connection to error and clears session state on sessionExpired", async () => {
		setupHealthyConnectMocks();
		await useRouterStore.getState().connectSaved();

		mockApi.fetchDashboardState.mockRejectedValueOnce(
			new RouterApiError("sessionExpired", "Router session timed out."),
		);

		await useRouterStore.getState().refreshDashboard();

		const state = useRouterStore.getState();
		expect(state.connection).toEqual({
			status: "error",
			error: {
				code: "sessionExpired",
				message: "Router session timed out.",
			},
		});
		expect(state.dashboard).toBeNull();
		expect(state.wlanMacFilter).toBeNull();
		expect(state.isRefreshing).toBe(false);
	});

	it("runs Wi-Fi, WLAN MAC filter, parental control, and admin password mutations safely", async () => {
		setupHealthyConnectMocks();
		await useRouterStore.getState().connectSaved();
		vi.clearAllMocks();
		setupHealthyConnectMocks();

		// 1. updateWifiNetwork calls API and refreshes dashboard
		mockApi.updateWifiNetwork.mockResolvedValueOnce(undefined);
		const wifiErr = await useRouterStore.getState().updateWifiNetwork({
			id: "DEV.WIFI.AP1",
			ssid: "ZedNet_Updated",
			password: "WifiUpdateSecret!2026",
			enabled: true,
			hidden: false,
		});
		expect(wifiErr).toBeNull();
		expect(mockApi.updateWifiNetwork).toHaveBeenCalledTimes(1);
		expect(mockApi.fetchDashboardState).toHaveBeenCalledTimes(1);

		// 2. saveWlanMacFilterRule calls API and refreshes WLAN MAC filter state
		mockApi.saveWlanMacFilterRule.mockResolvedValueOnce(undefined);
		const macErr = await useRouterStore.getState().saveWlanMacFilterRule({
			id: null,
			name: "Guest Phone",
			ssidId: "DEV.WIFI.AP1",
			macAddress: "AA:BB:CC:DD:EE:55",
		});
		expect(macErr).toBeNull();
		expect(mockApi.saveWlanMacFilterRule).toHaveBeenCalledTimes(1);
		expect(mockApi.getWlanMacFilterState).toHaveBeenCalled();

		// 3. saveParentalControl calls API and refreshes dashboard
		mockApi.saveParentalControl.mockResolvedValueOnce(undefined);
		const parentalErr = await useRouterStore.getState().saveParentalControl({
			id: null,
			name: "Bedtime",
			macAddress: "AA:BB:CC:DD:EE:01",
			enabled: true,
			daysMask: 127,
			startTime: "00:00",
			endTime: "23:59",
		});
		expect(parentalErr).toBeNull();
		expect(mockApi.saveParentalControl).toHaveBeenCalledTimes(1);
		expect(mockApi.fetchDashboardState).toHaveBeenCalledTimes(2);

		// 4. changeAdminPassword calls API and never leaves passwords in store or localStorage
		const currentAdminSecret = "CurrentAdminSecret!111";
		const nextAdminSecret = "NextAdminSecret!222";
		mockApi.changeAdminPassword.mockResolvedValueOnce(undefined);
		const adminErr = await useRouterStore.getState().changeAdminPassword({
			currentPassword: currentAdminSecret,
			newPassword: nextAdminSecret,
		});
		expect(adminErr).toBeNull();
		expect(mockApi.changeAdminPassword).toHaveBeenCalledWith({
			currentPassword: currentAdminSecret,
			newPassword: nextAdminSecret,
		});

		const serializedState = JSON.stringify(useRouterStore.getState());
		const serializedStorage = JSON.stringify(window.localStorage);
		expect(serializedState).not.toContain(currentAdminSecret);
		expect(serializedState).not.toContain(nextAdminSecret);
		expect(serializedStorage).not.toContain(currentAdminSecret);
		expect(serializedStorage).not.toContain(nextAdminSecret);

		// 5. Mutation hitting sessionExpired expires the active session cleanly
		mockApi.changeAdminPassword.mockRejectedValueOnce(
			new RouterApiError("sessionExpired", "Session expired during password change."),
		);
		const expiredErr = await useRouterStore.getState().changeAdminPassword({
			currentPassword: currentAdminSecret,
			newPassword: nextAdminSecret,
		});
		expect(expiredErr).toEqual({
			code: "sessionExpired",
			message: "Session expired during password change.",
		});
		expect(useRouterStore.getState().connection.status).toBe("error");
		expect(useRouterStore.getState().dashboard).toBeNull();
	});

	it("persists pollingIntervalMs, wanAlertsEnabled, and opt-in autoCheckUpdates preferences", async () => {
		expect(useRouterStore.getState().pollingIntervalMs).toBe(15_000);
		expect(useRouterStore.getState().autoCheckUpdates).toBe(false);

		useRouterStore.getState().setPollingIntervalMs(30_000);
		expect(useRouterStore.getState().pollingIntervalMs).toBe(30_000);
		expect(window.localStorage.getItem(PREF_POLLING_INTERVAL_MS_KEY)).toBe("30000");

		await useRouterStore.getState().setWanAlertsEnabled(true);
		expect(useRouterStore.getState().wanAlertsEnabled).toBe(true);
		expect(window.localStorage.getItem(PREF_WAN_ALERTS_KEY)).toBe("true");

		await useRouterStore.getState().setMinimizeToTray(true);
		expect(useRouterStore.getState().minimizeToTray).toBe(true);
		expect(window.localStorage.getItem(PREF_MINIMIZE_TO_TRAY_KEY)).toBe("true");

		await useRouterStore.getState().setUnknownDeviceAlerts(true);
		expect(useRouterStore.getState().unknownDeviceAlerts).toBe(true);
		expect(window.localStorage.getItem(PREF_UNKNOWN_DEVICE_ALERTS_KEY)).toBe("true");

		useRouterStore.getState().setAutoCheckUpdates(true);
		expect(useRouterStore.getState().autoCheckUpdates).toBe(true);
		expect(window.localStorage.getItem(PREF_AUTO_CHECK_UPDATES_KEY)).toBe("true");
	});

	it("coalesces rapid manual refreshDashboard calls within the 1.5s throttle guard", async () => {
		setupHealthyConnectMocks();
		let now = 50_000;
		const nowSpy = vi.spyOn(Date, "now").mockImplementation(() => now);

		try {
			await useRouterStore.getState().connectSaved();
			vi.clearAllMocks();
			setupHealthyConnectMocks();

			// First manual refresh runs
			await useRouterStore.getState().refreshDashboard();
			expect(mockApi.fetchDashboardState).toHaveBeenCalledTimes(1);

			// Second manual refresh 500ms later is throttled
			now += 500;
			await useRouterStore.getState().refreshDashboard();
			expect(mockApi.fetchDashboardState).toHaveBeenCalledTimes(1);

			// After 1.5s window elapses, refresh runs again
			now += REFRESH_THROTTLE_MS;
			await useRouterStore.getState().refreshDashboard();
			expect(mockApi.fetchDashboardState).toHaveBeenCalledTimes(2);
		} finally {
			nowSpy.mockRestore();
		}
	});

	it("tracks telemetry history, device activity events, and WAN online->offline->online alerts", async () => {
		setupHealthyConnectMocks();
		await useRouterStore.getState().setWanAlertsEnabled(true);

		let now = 100_000;
		const nowSpy = vi.spyOn(Date, "now").mockImplementation(() => now);

		try {
			await useRouterStore.getState().connectSaved();
			expect(useRouterStore.getState().telemetryHistory.cpuHistory).toEqual([12]);
			expect(useRouterStore.getState().notifications).toEqual([]);
			expect(useRouterStore.getState().deviceEvents).toEqual([]);

			// Next poll: WAN drops offline, LAN counters increase, new device joins
			now += 10_000;
			mockApi.fetchDashboardState.mockResolvedValueOnce({
				...sampleDashboard,
				status: { ...sampleDashboard.status, cpuUsagePercent: 28, memoryUsagePercent: 52 },
				devices: [
					...sampleDashboard.devices,
					{
						...sampleDashboard.devices[0],
						id: "dev-2",
						hostname: "new-phone",
						ipAddress: "192.168.1.99",
						macAddress: "AA:BB:CC:DD:EE:02",
					},
				],
			});
			mockApi.getNetworkTelemetry.mockResolvedValueOnce({
				wanConnections: [{ ...sampleTelemetry.wanConnections[0], status: "Disconnected" }],
				lanPorts: [
					{
						...sampleTelemetry.lanPorts[0],
						rxBytes: 11_024,
						txBytes: 7_048,
					},
				],
			});

			await useRouterStore.getState().refreshDashboard({ force: true });
			expect(useRouterStore.getState().telemetryHistory.cpuHistory).toEqual([12, 28]);
			expect(useRouterStore.getState().telemetryHistory.lanRxBpsHistory).toEqual([1_000]);
			expect(useRouterStore.getState().deviceEvents).toHaveLength(1);
			expect(useRouterStore.getState().deviceEvents[0]?.type).toBe("joined");
			expect(useRouterStore.getState().notifications[0]?.type).toBe("wan_offline");

			// Next poll: WAN recovers online
			now += 10_000;
			mockApi.fetchDashboardState.mockResolvedValueOnce(sampleDashboard);
			mockApi.getNetworkTelemetry.mockResolvedValueOnce(sampleTelemetry);
			await useRouterStore.getState().refreshDashboard({ force: true });
			expect(useRouterStore.getState().notifications[0]?.type).toBe("wan_restored");
		} finally {
			nowSpy.mockRestore();
		}
	});

	it("wires multi-profile, radio schedule, Band Steering config, WoL, diagnostics, autostart, notifications, and updater actions", async () => {
		setupHealthyConnectMocks();
		await useRouterStore.getState().connectSaved();

		mockApi.saveRouterProfile.mockResolvedValueOnce({
			id: "profile-2",
			name: "Office",
			gatewayUrl: "https://192.168.100.1",
			username: "admin",
			hasSavedPassword: true,
			lastConnectedAt: null,
		});
		expect(
			await useRouterStore.getState().saveRouterProfile({
				name: "Office",
				gatewayUrl: "https://192.168.100.1",
				username: "admin",
				password: "SecretPassword123",
				savePassword: true,
			}),
		).toBeNull();
		expect(mockApi.saveRouterProfile).toHaveBeenCalledTimes(1);

		mockApi.setWifiRadioSchedule.mockResolvedValueOnce(undefined);
		expect(
			await useRouterStore.getState().setWifiRadioSchedule({
				enabled: true,
				startTime: "23:00",
				endTime: "06:00",
			}),
		).toBeNull();
		expect(mockApi.setWifiRadioSchedule).toHaveBeenCalledTimes(1);

		mockApi.updateBandSteeringConfig.mockResolvedValueOnce(undefined);
		expect(
			await useRouterStore.getState().updateBandSteeringConfig({
				enabled: true,
				loadBalanceEnabled: true,
				rssiLimit24g: -75,
				rssiLimit5g: -68,
			}),
		).toBeNull();
		expect(mockApi.updateBandSteeringConfig).toHaveBeenCalledTimes(1);

		mockApi.sendWakeOnLan.mockResolvedValueOnce({
			macAddress: "AA:BB:CC:DD:EE:01",
			broadcastAddress: "255.255.255.255",
			sentAt: 1_700_000_000_000,
		});
		const wolRes = await useRouterStore.getState().sendWakeOnLan("AA:BB:CC:DD:EE:01");
		expect(wolRes.error).toBeNull();
		expect(wolRes.result?.macAddress).toBe("AA:BB:CC:DD:EE:01");

		mockApi.runLocalDiagnostic.mockResolvedValueOnce({
			kind: "ping",
			target: "1.1.1.1",
			success: true,
			summary: "4/4 replies",
			output: "PING 1.1.1.1",
			latencyMs: 3.2,
			ranAt: 1_700_000_000_000,
		});
		expect(
			await useRouterStore.getState().runLocalDiagnostic({ kind: "ping", target: "1.1.1.1" }),
		).toBeNull();
		expect(useRouterStore.getState().diagnosticResult?.success).toBe(true);

		mockApi.setAutostartEnabled.mockResolvedValueOnce(true);
		expect(await useRouterStore.getState().setAutostartEnabled(true)).toBeNull();
		expect(useRouterStore.getState().autostartEnabled).toBe(true);

		mockApi.getNativeNotificationStatus.mockResolvedValueOnce({
			supported: true,
			permission: "granted",
		});
		await useRouterStore.getState().loadNativeNotificationStatus();
		expect(useRouterStore.getState().notificationStatus).toEqual({
			supported: true,
			permission: "granted",
		});

		mockApi.checkForAppUpdate.mockResolvedValueOnce({
			configured: true,
			updateAvailable: true,
			currentVersion: "1.0.0",
			latestVersion: "1.1.0",
			releaseNotes: "Group 1 updates",
			pubDate: "2026-12-16T00:00:00Z",
			message: "Update available",
		});
		expect(await useRouterStore.getState().checkForAppUpdate()).toBeNull();
		expect(useRouterStore.getState().appUpdateStatus?.updateAvailable).toBe(true);

		mockApi.installAppUpdate.mockResolvedValueOnce(undefined);
		expect(await useRouterStore.getState().installAppUpdate()).toBeNull();
		expect(mockApi.installAppUpdate).toHaveBeenCalledTimes(1);
	});

	it("loads, mutates, handles unsupportedPrivilege cleanly, and guards stale port forwarding requests", async () => {
		setupHealthyConnectMocks();
		await useRouterStore.getState().connect({
			gateway: "https://192.168.1.1",
			username: "adminpldt",
			password: "SuperSecretPassword123!",
			save: false,
		});

		const sampleRule: PortForwardingRule = {
			id: "IGD.FWPM1",
			name: "Home Server",
			enabled: true,
			protocol: "both",
			internalClient: "192.168.1.50",
			externalPortStart: 8443,
			externalPortEnd: 8443,
			internalPortStart: 443,
			internalPortEnd: 443,
			remoteHostStart: "0.0.0.0",
			remoteHostEnd: "0.0.0.0",
			allInterface: true,
			interfaceId: null,
		};

		// Initial load deduplicates concurrent in-flight requests and transitions idle -> loading -> ready
		const deferredRules = createDeferred<PortForwardingRule[]>();
		mockApi.getPortForwardingRules.mockReturnValueOnce(deferredRules.promise);
		const loadPromise = useRouterStore.getState().refreshPortForwardingRules();
		const dedupedPromise = useRouterStore.getState().refreshPortForwardingRules();
		expect(useRouterStore.getState().portForwardingStatus).toBe("loading");
		expect(useRouterStore.getState().isRefreshingPortForwarding).toBe(true);
		expect(mockApi.getPortForwardingRules).toHaveBeenCalledTimes(1);

		deferredRules.resolve([sampleRule]);
		expect(await Promise.all([loadPromise, dedupedPromise])).toEqual([null, null]);
		expect(useRouterStore.getState().portForwardingStatus).toBe("ready");
		expect(useRouterStore.getState().isRefreshingPortForwarding).toBe(false);
		expect(useRouterStore.getState().portForwardingRules).toEqual([sampleRule]);

		// Save + delete trigger forced refresh cleanly
		mockApi.savePortForwardingRule.mockResolvedValueOnce(undefined);
		mockApi.getPortForwardingRules.mockResolvedValueOnce([{ ...sampleRule, enabled: false }]);
		const saveErr = await useRouterStore.getState().savePortForwardingRule({
			id: sampleRule.id,
			name: sampleRule.name,
			enabled: false,
			protocol: sampleRule.protocol,
			internalClient: sampleRule.internalClient,
			externalPortStart: sampleRule.externalPortStart,
			externalPortEnd: sampleRule.externalPortEnd,
			internalPortStart: sampleRule.internalPortStart,
			internalPortEnd: sampleRule.internalPortEnd,
			remoteHostStart: "0.0.0.0",
			remoteHostEnd: "0.0.0.0",
		});
		expect(saveErr).toBeNull();
		expect(useRouterStore.getState().portForwardingRules[0]?.enabled).toBe(false);

		mockApi.deletePortForwardingRule.mockResolvedValueOnce(undefined);
		mockApi.getPortForwardingRules.mockResolvedValueOnce([]);
		expect(await useRouterStore.getState().deletePortForwardingRule(sampleRule.id)).toBeNull();
		expect(useRouterStore.getState().portForwardingRules).toEqual([]);

		// Standard `admin` unsupportedPrivilege transitions cleanly to "unsupported" and caches across non-forced refreshes
		mockApi.getPortForwardingRules.mockRejectedValueOnce(
			new RouterApiError("unsupportedPrivilege", "Requires adminpldt superadmin session."),
		);
		expect(await useRouterStore.getState().refreshPortForwardingRules({ force: true })).toBeNull();
		expect(useRouterStore.getState().portForwardingStatus).toBe("unsupported");
		expect(useRouterStore.getState().portForwardingError).toBeNull();
		expect(useRouterStore.getState().portForwardingRules).toEqual([]);

		const callsAfterUnsupported = mockApi.getPortForwardingRules.mock.calls.length;
		expect(await useRouterStore.getState().refreshPortForwardingRules({ silent: true })).toBeNull();
		expect(mockApi.getPortForwardingRules).toHaveBeenCalledTimes(callsAfterUnsupported);

		// rehydrateScopedState resets port forwarding slice cleanly
		useRouterStore.getState().rehydrateScopedState();
		expect(useRouterStore.getState().portForwardingStatus).toBe("idle");
		expect(useRouterStore.getState().portForwardingRules).toEqual([]);

		// Stale async response after disconnect is ignored and session resets to idle
		const staleRequest = createDeferred<PortForwardingRule[]>();
		mockApi.getPortForwardingRules.mockReturnValueOnce(staleRequest.promise);
		const stalePromise = useRouterStore.getState().refreshPortForwardingRules({ force: true });

		await useRouterStore.getState().disconnect();
		expect(useRouterStore.getState().portForwardingStatus).toBe("idle");
		expect(useRouterStore.getState().portForwardingRules).toEqual([]);
		expect(useRouterStore.getState().portForwardingError).toBeNull();

		staleRequest.resolve([sampleRule]);
		await stalePromise;
		expect(useRouterStore.getState().portForwardingStatus).toBe("idle");
		expect(useRouterStore.getState().portForwardingRules).toEqual([]);
	});

	it("preserves live activity, nicknames, known MACs, and preferences untouched across a demo session lifecycle", async () => {
		setupHealthyConnectMocks();

		// 1. Live session writes real activity, preferences, nickname, and known MAC
		const liveEvent = {
			id: "live-evt-1",
			type: "joined" as const,
			timestamp: 1_700_000_001_000,
			macAddress: "AA:BB:CC:DD:EE:01",
			hostname: "work-laptop",
			ipAddress: "192.168.1.10",
			interface: "wifi_5g" as const,
		};
		writeDeviceEvents([liveEvent]);
		setDeviceLabel("AA:BB:CC:DD:EE:01", "Real Work Laptop");
		writeKnownMacs(["AA:BB:CC:DD:EE:01"]);
		useRouterStore.getState().setPollingIntervalMs(30_000);
		await useRouterStore.getState().setUnknownDeviceAlerts(false);
		useRouterStore.getState().pushNotification({
			id: "live-notif-1",
			type: "sync_error",
			title: "Live sync warning",
			description: "Temporary timeout",
		});
		useRouterStore.getState().rehydrateScopedState();

		await useRouterStore.getState().connect({
			gateway: "https://192.168.1.1",
			username: "admin",
			password: "LivePassword123!",
			save: false,
		});
		expect(useRouterStore.getState().deviceEvents).toEqual([liveEvent]);
		await useRouterStore.getState().disconnect();

		// 2. Enter Demo Session: switch to demo scope and mutate all stores/persisted domains
		clearDemoStorage();
		setStorageScope("demo");
		useRouterStore.getState().rehydrateScopedState();
		expect(useRouterStore.getState().deviceEvents).toEqual([]);
		expect(useRouterStore.getState().pollingIntervalMs).toBe(15_000);
		expect(useRouterStore.getState().unknownDeviceAlerts).toBe(true);
		expect(useRouterStore.getState().notifications).toEqual([]);

		const demoEvents = [
			{
				id: "demo-evt-1",
				type: "joined" as const,
				timestamp: 1_700_000_010_000,
				macAddress: "02:DE:00:00:00:01",
				hostname: "demo-phone",
				ipAddress: "192.168.1.201",
				interface: "wifi_5g" as const,
			},
			{
				id: "demo-evt-2",
				type: "left" as const,
				timestamp: 1_700_000_020_000,
				macAddress: "02:DE:00:00:00:02",
				hostname: "demo-tv",
				ipAddress: "192.168.1.202",
				interface: "wifi_24g" as const,
			},
			{
				id: "demo-evt-3",
				type: "ip_changed" as const,
				timestamp: 1_700_000_030_000,
				macAddress: "02:DE:00:00:00:03",
				hostname: "demo-nas",
				ipAddress: "192.168.1.205",
				previousIp: "192.168.1.203",
				interface: "lan" as const,
			},
		];
		writeDeviceEvents(demoEvents);
		useRouterStore.getState().rehydrateScopedState();
		expect(useRouterStore.getState().deviceEvents).toHaveLength(3);

		useRouterStore.getState().setPollingIntervalMs(60_000);
		setDeviceLabel("02:DE:00:00:00:01", "Demo Phone");
		writeKnownMacs(["02:DE:00:00:00:01"]);
		useRouterStore.getState().recordUnknownDevices(sampleDashboard.devices);

		// Simulate an in-flight slow demo refresh when exiting Demo Session
		useRouterStore.setState({ connection: { status: "connected", info: sampleInfo } });
		const delayedDemoRefresh = createDeferred<DashboardState>();
		mockApi.fetchDashboardState.mockReturnValueOnce(delayedDemoRefresh.promise);
		const inFlightDemoRefresh = useRouterStore.getState().refreshDashboard({ force: true });

		// 3. Exit Demo Session back to Live while delayed refresh is still in flight
		clearDemoStorage();
		setStorageScope("live");
		useRouterStore.setState({ connection: { status: "idle" }, dashboard: null });
		useRouterStore.getState().rehydrateScopedState();

		// Late demo refresh resolving after scope switch must NOT resurrect demo session or pollute live storage
		delayedDemoRefresh.resolve({
			...sampleDashboard,
			devices: [
				{
					...sampleDashboard.devices[0],
					id: "demo-ghost",
					hostname: "ghost-demo-device",
					macAddress: "02:DE:00:00:00:99",
				},
			],
		});
		await inFlightDemoRefresh;

		// 4. Verify live session sees ONLY original live data and ZERO demo leakage
		const restored = useRouterStore.getState();
		expect(restored.connection.status).toBe("idle");
		expect(restored.dashboard).toBeNull();
		expect(restored.isRefreshing).toBe(false);
		expect(restored.deviceEvents).toEqual([liveEvent]);
		expect(restored.pollingIntervalMs).toBe(30_000);
		expect(restored.unknownDeviceAlerts).toBe(false);
		expect(restored.notificationPrefs.notifyUnknownDevice).toBe(false);
		expect(restored.notifications.map((n) => n.id)).toEqual(["live-notif-1"]);
		expect(restored.telemetryHistory.cpuHistory).toEqual([]);
		expect(restored.savedProfilesLoaded).toBe(false);
		expect(Array.from(readKnownMacs())).toEqual(["AA:BB:CC:DD:EE:01"]);
		expect(window.localStorage.getItem("zeddeck.deviceEvents.v1")).not.toContain("demo-evt");
		expect(window.localStorage.getItem("zeddeck.deviceLabels.v1")).not.toContain("Demo Phone");
		expect(window.localStorage.getItem(NOTIFICATIONS_STORAGE_KEY)).toContain("live-notif-1");
	});

	it("loads PON optical info, caches unsupportedPrivilege across silent refreshes, and resets on disconnect/rehydrate", async () => {
		setupHealthyConnectMocks();
		await useRouterStore.getState().connect({
			gateway: "https://192.168.1.1",
			username: "adminpldt",
			password: "SuperSecretPassword123!",
			save: false,
		});

		const sampleOptical: PonOpticalInfo = {
			rxPowerDbm: -21.42,
			txPowerDbm: 2.31,
			temperatureC: 44.8,
			voltageMv: 3260,
			biasCurrentMa: 13.8,
			losActive: false,
			onuId: 12,
			regStatusCode: 5,
			ponUptimeSeconds: 345_600,
		};

		// Deduplicates concurrent in-flight requests and transitions idle -> loading -> ready
		const deferred = createDeferred<PonOpticalInfo>();
		mockApi.getPonOpticalInfo.mockReturnValueOnce(deferred.promise);
		const p1 = useRouterStore.getState().refreshPonOpticalInfo();
		const p2 = useRouterStore.getState().refreshPonOpticalInfo();
		expect(useRouterStore.getState().ponOpticalStatus).toBe("loading");
		expect(useRouterStore.getState().isRefreshingPonOptical).toBe(true);
		expect(mockApi.getPonOpticalInfo).toHaveBeenCalledTimes(1);

		deferred.resolve(sampleOptical);
		await Promise.all([p1, p2]);
		expect(useRouterStore.getState().ponOpticalStatus).toBe("ready");
		expect(useRouterStore.getState().isRefreshingPonOptical).toBe(false);
		expect(useRouterStore.getState().ponOpticalInfo).toEqual(sampleOptical);

		// Session-level unsupportedPrivilege caching skips subsequent silent/auto refreshes
		mockApi.getPonOpticalInfo.mockRejectedValueOnce(
			new RouterApiError("unsupportedPrivilege", "Requires adminpldt superadmin session."),
		);
		await useRouterStore.getState().refreshPonOpticalInfo({ force: true });
		expect(useRouterStore.getState().ponOpticalStatus).toBe("unsupported");
		expect(useRouterStore.getState().ponOpticalInfo).toBeNull();
		expect(useRouterStore.getState().ponOpticalError).toBeNull();
		expect(mockApi.getPonOpticalInfo).toHaveBeenCalledTimes(2);

		await useRouterStore.getState().refreshPonOpticalInfo({ silent: true });
		await useRouterStore.getState().refreshPonOpticalInfo();
		expect(mockApi.getPonOpticalInfo).toHaveBeenCalledTimes(2);

		// Disconnect & rehydrateScopedState reset PON state and ignore stale in-flight responses
		const staleDeferred = createDeferred<PonOpticalInfo>();
		mockApi.getPonOpticalInfo.mockReturnValueOnce(staleDeferred.promise);
		const stalePromise = useRouterStore.getState().refreshPonOpticalInfo({ force: true });

		useRouterStore.getState().rehydrateScopedState();
		expect(useRouterStore.getState().ponOpticalStatus).toBe("idle");
		expect(useRouterStore.getState().ponOpticalInfo).toBeNull();
		expect(useRouterStore.getState().isRefreshingPonOptical).toBe(false);

		staleDeferred.resolve(sampleOptical);
		await stalePromise;
		expect(useRouterStore.getState().ponOpticalStatus).toBe("idle");
		expect(useRouterStore.getState().ponOpticalInfo).toBeNull();

		await useRouterStore.getState().disconnect();
		expect(useRouterStore.getState().ponOpticalStatus).toBe("idle");
		expect(useRouterStore.getState().ponOpticalInfo).toBeNull();
	});

	it("manages Group 2 Wave 1 DHCP, Wi-Fi RF, and Security/UPnP slices with unsupported caching and clean resets", async () => {
		setupHealthyConnectMocks();
		await useRouterStore.getState().connect({
			gateway: "https://192.168.1.1",
			username: "adminpldt",
			password: "SuperSecretPassword123!",
			save: false,
		});

		const sampleDhcp: DhcpState = {
			pool: {
				enabled: true,
				routerIp: "192.168.1.1",
				subnetMask: "255.255.255.0",
				minAddress: "192.168.1.2",
				maxAddress: "192.168.1.254",
				leaseTimeSeconds: 86_400,
				dnsServer1: "1.1.1.1",
				dnsServer2: "1.0.0.1",
				dnsServerSource: "ISP",
			},
			staticLeases: [
				{
					id: "IGD.DHCPB1",
					name: "Homelab",
					macAddress: "AA:BB:CC:DD:EE:01",
					ipAddress: "192.168.1.50",
				},
			],
		};
		const sampleRf: WifiRadioRfConfig[] = [
			{
				id: "DEV.WIFI.RD2",
				band: "5G",
				autoChannel: false,
				autoChannelSkipDfs: true,
				channel: "36",
				availableChannels: ["36", "40", "44", "48"],
				bandwidth: "80MHz",
				txPowerPercent: 100,
				standard: "802.11ac",
			},
		];
		const sampleSecurity: RouterSecurityState = {
			dmz: { enabled: false, internalClient: "", wanInterface: "IGD.WD1.WCD1.WCIP1" },
			firewall: { enabled: true, level: "medium", dosEnabled: true, dosThreshold: 100 },
			upnp: { enabled: true, advertisementPeriodMinutes: 30, ttl: 4 },
		};

		mockApi.getDhcpState.mockResolvedValueOnce(sampleDhcp);
		expect(await useRouterStore.getState().refreshDhcpState()).toBeNull();
		expect(useRouterStore.getState().dhcpStatus).toBe("ready");
		expect(useRouterStore.getState().dhcpState).toEqual(sampleDhcp);

		mockApi.saveDhcpStaticLease.mockResolvedValueOnce(undefined);
		mockApi.getDhcpState.mockResolvedValueOnce(sampleDhcp);
		expect(
			await useRouterStore.getState().saveDhcpStaticLease({
				id: null,
				name: "Printer",
				macAddress: "AA:BB:CC:DD:EE:02",
				ipAddress: "192.168.1.60",
			}),
		).toBeNull();

		mockApi.deleteDhcpStaticLease.mockResolvedValueOnce(undefined);
		mockApi.getDhcpState.mockResolvedValueOnce({ ...sampleDhcp, staticLeases: [] });
		expect(await useRouterStore.getState().deleteDhcpStaticLease("IGD.DHCPB1")).toBeNull();
		expect(useRouterStore.getState().dhcpState?.staticLeases).toEqual([]);

		mockApi.getWifiRfConfigs.mockResolvedValueOnce(sampleRf);
		expect(await useRouterStore.getState().refreshWifiRfConfigs()).toBeNull();
		expect(useRouterStore.getState().wifiRfStatus).toBe("ready");
		expect(useRouterStore.getState().wifiRfConfigs).toEqual(sampleRf);

		mockApi.updateWifiRfConfig.mockResolvedValueOnce(undefined);
		mockApi.getWifiRfConfigs.mockResolvedValueOnce([{ ...sampleRf[0], txPowerPercent: 80 }]);
		expect(
			await useRouterStore.getState().updateWifiRfConfig({
				id: "DEV.WIFI.RD2",
				autoChannel: false,
				autoChannelSkipDfs: true,
				channel: "36",
				bandwidth: "80MHz",
				txPowerPercent: 80,
			}),
		).toBeNull();
		expect(useRouterStore.getState().wifiRfConfigs[0]?.txPowerPercent).toBe(80);

		mockApi.getRouterSecurityState.mockResolvedValueOnce(sampleSecurity);
		expect(await useRouterStore.getState().refreshSecurityState()).toBeNull();
		expect(useRouterStore.getState().securityStatus).toBe("ready");

		mockApi.updateDmzConfig.mockResolvedValueOnce(undefined);
		mockApi.getRouterSecurityState.mockResolvedValueOnce({
			...sampleSecurity,
			dmz: { ...sampleSecurity.dmz, enabled: true, internalClient: "192.168.1.90" },
		});
		expect(
			await useRouterStore.getState().updateDmzConfig({
				enabled: true,
				internalClient: "192.168.1.90",
			}),
		).toBeNull();
		expect(useRouterStore.getState().securityState?.dmz.enabled).toBe(true);

		mockApi.updateFirewallConfig.mockResolvedValueOnce(undefined);
		mockApi.getRouterSecurityState.mockResolvedValueOnce({
			...sampleSecurity,
			firewall: { ...sampleSecurity.firewall, level: "high" },
		});
		expect(
			await useRouterStore.getState().updateFirewallConfig({
				enabled: true,
				level: "high",
				dosEnabled: true,
				dosThreshold: 100,
			}),
		).toBeNull();

		mockApi.updateUpnpConfig.mockResolvedValueOnce(undefined);
		mockApi.getRouterSecurityState.mockResolvedValueOnce({
			...sampleSecurity,
			upnp: { enabled: false, advertisementPeriodMinutes: 30, ttl: 4 },
		});
		expect(
			await useRouterStore.getState().updateUpnpConfig({
				enabled: false,
				advertisementPeriodMinutes: 30,
				ttl: 4,
			}),
		).toBeNull();

		// Verify unsupportedPrivilege session caching skips subsequent non-forced refreshes
		mockApi.getDhcpState.mockRejectedValueOnce(new RouterApiError("unsupportedPrivilege", "admin"));
		mockApi.getWifiRfConfigs.mockRejectedValueOnce(
			new RouterApiError("unsupportedPrivilege", "admin"),
		);
		mockApi.getRouterSecurityState.mockRejectedValueOnce(
			new RouterApiError("unsupportedPrivilege", "admin"),
		);

		expect(await useRouterStore.getState().refreshDhcpState({ force: true })).toBeNull();
		expect(await useRouterStore.getState().refreshWifiRfConfigs({ force: true })).toBeNull();
		expect(await useRouterStore.getState().refreshSecurityState({ force: true })).toBeNull();
		expect(useRouterStore.getState().dhcpStatus).toBe("unsupported");
		expect(useRouterStore.getState().wifiRfStatus).toBe("unsupported");
		expect(useRouterStore.getState().securityStatus).toBe("unsupported");

		const dhcpCalls = mockApi.getDhcpState.mock.calls.length;
		const rfCalls = mockApi.getWifiRfConfigs.mock.calls.length;
		const secCalls = mockApi.getRouterSecurityState.mock.calls.length;
		await useRouterStore.getState().refreshDhcpState({ silent: true });
		await useRouterStore.getState().refreshWifiRfConfigs({ silent: true });
		await useRouterStore.getState().refreshSecurityState({ silent: true });
		expect(mockApi.getDhcpState).toHaveBeenCalledTimes(dhcpCalls);
		expect(mockApi.getWifiRfConfigs).toHaveBeenCalledTimes(rfCalls);
		expect(mockApi.getRouterSecurityState).toHaveBeenCalledTimes(secCalls);

		// Verify clean reset on rehydrateScopedState and disconnect
		useRouterStore.getState().rehydrateScopedState();
		expect(useRouterStore.getState().dhcpStatus).toBe("idle");
		expect(useRouterStore.getState().wifiRfStatus).toBe("idle");
		expect(useRouterStore.getState().securityStatus).toBe("idle");
		expect(useRouterStore.getState().dhcpState).toBeNull();
		expect(useRouterStore.getState().wifiRfConfigs).toEqual([]);
		expect(useRouterStore.getState().securityState).toBeNull();

		await useRouterStore.getState().disconnect();
		expect(useRouterStore.getState().dhcpStatus).toBe("idle");
		expect(useRouterStore.getState().wifiRfStatus).toBe("idle");
		expect(useRouterStore.getState().securityStatus).toBe("idle");
	});

	it("manages Group 2 Wave 2 URL Filter, Router Diagnostics, Logs, and DDNS slices with unsupported caching and clean resets", async () => {
		setupHealthyConnectMocks();
		await useRouterStore.getState().connect({
			gateway: "https://192.168.1.1",
			username: "adminpldt",
			password: "SuperSecretPassword123!",
			save: false,
		});

		const sampleUrlFilter: UrlFilterState = {
			enabled: true,
			mode: "blacklist",
			rules: [{ id: "IGD.FWURL1", name: "Example", url: "example.com" }],
		};
		const sampleLogs: RouterLogState = {
			enabled: true,
			level: 6,
			entries: ["2026-12-17 10:00:00 [info] DHCPACK 192.168.1.50"],
			rawText: "2026-12-17 10:00:00 [info] DHCPACK 192.168.1.50",
		};
		const sampleRouterDiag: RouterDiagnosticResult = {
			kind: "ping",
			target: "1.1.1.1",
			output: "4 packets transmitted, 4 received, 0% packet loss",
			completed: true,
			durationMs: 420,
		};
		const sampleDdns: DdnsConfig = {
			enabled: true,
			provider: "No-IP",
			supportedProviders: ["DynDNS", "No-IP"],
			username: "homelab",
			domainName: "myhome.ddns.net",
			status: "Connected",
			interfaceId: "IGD.WD1.WCD1.WCIP1",
			hasPassword: true,
		};

		// URL Filter CRUD
		mockApi.getUrlFilterState.mockResolvedValueOnce(sampleUrlFilter);
		expect(await useRouterStore.getState().refreshUrlFilterState()).toBeNull();
		expect(useRouterStore.getState().urlFilterStatus).toBe("ready");
		expect(useRouterStore.getState().urlFilterState).toEqual(sampleUrlFilter);

		mockApi.setUrlFilterPolicy.mockResolvedValueOnce(undefined);
		mockApi.getUrlFilterState.mockResolvedValueOnce({ ...sampleUrlFilter, mode: "whitelist" });
		expect(
			await useRouterStore.getState().setUrlFilterPolicy({ enabled: true, mode: "whitelist" }),
		).toBeNull();
		expect(useRouterStore.getState().urlFilterState?.mode).toBe("whitelist");

		mockApi.saveUrlFilterRule.mockResolvedValueOnce(undefined);
		mockApi.getUrlFilterState.mockResolvedValueOnce(sampleUrlFilter);
		expect(
			await useRouterStore
				.getState()
				.saveUrlFilterRule({ id: null, name: "Ads", url: "ads.example.net" }),
		).toBeNull();

		mockApi.deleteUrlFilterRule.mockResolvedValueOnce(undefined);
		mockApi.getUrlFilterState.mockResolvedValueOnce({ ...sampleUrlFilter, rules: [] });
		expect(await useRouterStore.getState().deleteUrlFilterRule("IGD.FWURL1")).toBeNull();
		expect(useRouterStore.getState().urlFilterState?.rules).toEqual([]);

		// Router Logs & Diagnostics & DDNS
		mockApi.getRouterLogs.mockResolvedValueOnce(sampleLogs);
		expect(await useRouterStore.getState().refreshRouterLogs()).toBeNull();
		expect(useRouterStore.getState().routerLogsStatus).toBe("ready");
		expect(useRouterStore.getState().routerLogs?.entries).toHaveLength(1);

		mockApi.runRouterDiagnostic.mockResolvedValueOnce(sampleRouterDiag);
		expect(
			await useRouterStore.getState().runRouterDiagnostic({ kind: "ping", target: "1.1.1.1" }),
		).toBeNull();
		expect(useRouterStore.getState().routerDiagnosticResult?.completed).toBe(true);

		mockApi.getDdnsConfig.mockResolvedValueOnce(sampleDdns);
		expect(await useRouterStore.getState().refreshDdnsConfig()).toBeNull();
		expect(useRouterStore.getState().ddnsStatus).toBe("ready");
		expect(useRouterStore.getState().ddnsConfig?.hasPassword).toBe(true);

		mockApi.updateDdnsConfig.mockResolvedValueOnce(undefined);
		mockApi.getDdnsConfig.mockResolvedValueOnce({ ...sampleDdns, enabled: false });
		expect(
			await useRouterStore.getState().updateDdnsConfig({
				enabled: false,
				provider: "No-IP",
				username: "homelab",
				password: null,
				domainName: "myhome.ddns.net",
			}),
		).toBeNull();
		expect(useRouterStore.getState().ddnsConfig?.enabled).toBe(false);

		// Session-level unsupportedPrivilege caching
		mockApi.getUrlFilterState.mockRejectedValueOnce(
			new RouterApiError("unsupportedPrivilege", "admin"),
		);
		mockApi.getRouterLogs.mockRejectedValueOnce(
			new RouterApiError("unsupportedPrivilege", "admin"),
		);
		mockApi.getDdnsConfig.mockRejectedValueOnce(
			new RouterApiError("unsupportedPrivilege", "admin"),
		);
		mockApi.runRouterDiagnostic.mockRejectedValueOnce(
			new RouterApiError("unsupportedPrivilege", "admin"),
		);

		expect(await useRouterStore.getState().refreshUrlFilterState({ force: true })).toBeNull();
		expect(await useRouterStore.getState().refreshRouterLogs({ force: true })).toBeNull();
		expect(await useRouterStore.getState().refreshDdnsConfig({ force: true })).toBeNull();
		expect(
			await useRouterStore.getState().runRouterDiagnostic({ kind: "ping", target: "1.1.1.1" }),
		).toBeNull();

		expect(useRouterStore.getState().urlFilterStatus).toBe("unsupported");
		expect(useRouterStore.getState().routerLogsStatus).toBe("unsupported");
		expect(useRouterStore.getState().ddnsStatus).toBe("unsupported");
		expect(useRouterStore.getState().routerDiagnosticUnsupported).toBe(true);

		const urlCalls = mockApi.getUrlFilterState.mock.calls.length;
		const logCalls = mockApi.getRouterLogs.mock.calls.length;
		const ddnsCalls = mockApi.getDdnsConfig.mock.calls.length;
		await useRouterStore.getState().refreshUrlFilterState({ silent: true });
		await useRouterStore.getState().refreshRouterLogs({ silent: true });
		await useRouterStore.getState().refreshDdnsConfig({ silent: true });
		expect(mockApi.getUrlFilterState).toHaveBeenCalledTimes(urlCalls);
		expect(mockApi.getRouterLogs).toHaveBeenCalledTimes(logCalls);
		expect(mockApi.getDdnsConfig).toHaveBeenCalledTimes(ddnsCalls);

		// Clean reset on rehydrateScopedState & disconnect
		useRouterStore.getState().rehydrateScopedState();
		expect(useRouterStore.getState().urlFilterStatus).toBe("idle");
		expect(useRouterStore.getState().routerLogsStatus).toBe("idle");
		expect(useRouterStore.getState().ddnsStatus).toBe("idle");
		expect(useRouterStore.getState().routerDiagnosticUnsupported).toBe(false);
		expect(useRouterStore.getState().routerDiagnosticResult).toBeNull();

		await useRouterStore.getState().disconnect();
		expect(useRouterStore.getState().urlFilterStatus).toBe("idle");
		expect(useRouterStore.getState().routerLogsStatus).toBe("idle");
		expect(useRouterStore.getState().ddnsStatus).toBe("idle");
	});

	it("deduplicates auxiliary refreshes, preserves equal PON optical references, and dedups unknown-device notifications", async () => {
		setupHealthyConnectMocks();
		await useRouterStore.getState().connectSaved();
		vi.clearAllMocks();

		// 1. Concurrent auxiliary refreshes coalesce into single in-flight IPC calls
		const advDeferred = createDeferred<WifiAdvancedSettings>();
		const macDeferred = createDeferred<WlanMacFilterState>();
		mockApi.getWifiAdvancedSettings.mockReturnValueOnce(advDeferred.promise);
		mockApi.getWlanMacFilterState.mockReturnValueOnce(macDeferred.promise);

		const pAdv1 = useRouterStore.getState().refreshWifiAdvanced();
		const pAdv2 = useRouterStore.getState().refreshWifiAdvanced();
		const pMac1 = useRouterStore.getState().refreshWlanMacFilter();
		const pMac2 = useRouterStore.getState().refreshWlanMacFilter();

		expect(mockApi.getWifiAdvancedSettings).toHaveBeenCalledTimes(1);
		expect(mockApi.getWlanMacFilterState).toHaveBeenCalledTimes(1);

		advDeferred.resolve(sampleWifiAdvanced);
		macDeferred.resolve(sampleMacFilter);
		await Promise.all([pAdv1, pAdv2, pMac1, pMac2]);

		// 2. PON optical structural equality preserves previous reference on unchanged polls
		const opticalSnapshot: PonOpticalInfo = {
			rxPowerDbm: -20.5,
			txPowerDbm: 2.1,
			temperatureC: 42.0,
			voltageMv: 3280,
			biasCurrentMa: 12.4,
			losActive: false,
			onuId: 7,
			regStatusCode: 5,
			ponUptimeSeconds: 1000,
		};
		mockApi.getPonOpticalInfo.mockResolvedValueOnce(opticalSnapshot);
		await useRouterStore.getState().refreshPonOpticalInfo({ force: true });
		const firstRef = useRouterStore.getState().ponOpticalInfo;
		expect(firstRef).toBe(opticalSnapshot);

		mockApi.getPonOpticalInfo.mockResolvedValueOnce({ ...opticalSnapshot });
		await useRouterStore.getState().refreshPonOpticalInfo({ force: true });
		expect(useRouterStore.getState().ponOpticalInfo).toBe(firstRef);

		// 3. Unknown-device MAC dedup avoids duplicate notifications until resetKnownDevices()
		await useRouterStore.getState().setUnknownDeviceAlerts(true);
		useRouterStore.getState().clearNotifications();
		const intruder = {
			...sampleDashboard.devices[0],
			id: "dev-intruder",
			hostname: "guest-phone",
			macAddress: "AA:BB:CC:00:00:FF",
		};
		useRouterStore.getState().recordUnknownDevices([intruder]);
		useRouterStore.getState().recordUnknownDevices([intruder]);
		expect(
			useRouterStore.getState().notifications.filter((n) => n.type === "unknown_device"),
		).toHaveLength(1);

		useRouterStore.getState().resetKnownDevices();
		useRouterStore.getState().recordUnknownDevices([intruder]);
		expect(
			useRouterStore.getState().notifications.filter((n) => n.type === "unknown_device"),
		).toHaveLength(2);
	});

	it("supports deep-link navigateToTarget, Global Search toggle, and all 6 notification triggers with dedup", async () => {
		setupHealthyConnectMocks();
		useRouterStore.getState().updateNotificationPrefs({
			notifyUnknownDevice: true,
			notifyWan: true,
			notifyPonLos: true,
			notifyAppUpdate: true,
			notifySyncError: true,
			notifyDeviceActivity: true,
		});
		expect(useRouterStore.getState().unknownDeviceAlerts).toBe(true);
		expect(useRouterStore.getState().wanAlertsEnabled).toBe(true);

		// Deep-link navigation and Global Search state
		useRouterStore.getState().toggleGlobalSearch();
		expect(useRouterStore.getState().globalSearchOpen).toBe(true);
		useRouterStore.getState().setGlobalSearchOpen(false);
		expect(useRouterStore.getState().globalSearchOpen).toBe(false);

		useRouterStore.getState().navigateToTarget({
			view: "devices",
			tab: "connected",
			deviceMac: "aa:bb:cc:dd:ee:01",
		});
		expect(useRouterStore.getState().activeView).toBe("devices");
		expect(useRouterStore.getState().devicesTab).toBe("connected");
		expect(useRouterStore.getState().inspectedDeviceMac).toBe("AA:BB:CC:DD:EE:01");

		useRouterStore.getState().navigateToTarget({ view: "parental", tab: "security-upnp" });
		expect(useRouterStore.getState().activeView).toBe("parental");
		expect(useRouterStore.getState().parentalTab).toBe("security-upnp");
		expect(useRouterStore.getState().inspectedDeviceMac).toBeNull();

		useRouterStore.getState().navigateToTarget({ view: "wifi", tab: "scanner" });
		expect(useRouterStore.getState().wifiTab).toBe("scanner");

		useRouterStore.getState().navigateToTarget({ view: "system", tab: "updates-backup" });
		expect(useRouterStore.getState().systemTab).toBe("updates-backup");

		await useRouterStore.getState().connectSaved();
		useRouterStore.getState().clearNotifications();

		// 1. Unknown device trigger
		useRouterStore.getState().recordUnknownDevices([sampleDashboard.devices[0]]);
		expect(useRouterStore.getState().notifications.some((n) => n.type === "unknown_device")).toBe(
			true,
		);

		// 2. WAN offline & restored + 3. Device activity (joined) trigger
		mockApi.fetchDashboardState.mockResolvedValueOnce({
			...sampleDashboard,
			devices: [
				...sampleDashboard.devices,
				{
					...sampleDashboard.devices[0],
					id: "dev-3",
					hostname: "new-tablet",
					ipAddress: "192.168.1.77",
					macAddress: "AA:BB:CC:DD:EE:03",
				},
			],
		});
		mockApi.getNetworkTelemetry.mockResolvedValueOnce({
			...sampleTelemetry,
			wanConnections: [{ ...sampleTelemetry.wanConnections[0], status: "Disconnected" }],
		});
		await useRouterStore.getState().refreshDashboard({ force: true });
		expect(useRouterStore.getState().notifications.some((n) => n.type === "wan_offline")).toBe(
			true,
		);
		expect(useRouterStore.getState().notifications.some((n) => n.type === "device_joined")).toBe(
			true,
		);

		// 4. App update trigger deduped per latestVersion
		const updatePayload = {
			configured: true,
			updateAvailable: true,
			currentVersion: "1.0.0",
			latestVersion: "1.2.0",
			releaseNotes: "New release",
			pubDate: "2026-12-18T00:00:00Z",
			message: "Update 1.2.0 ready",
		};
		mockApi.checkForAppUpdate.mockResolvedValueOnce(updatePayload);
		mockApi.checkForAppUpdate.mockResolvedValueOnce(updatePayload);
		await useRouterStore.getState().checkForAppUpdate();
		await useRouterStore.getState().checkForAppUpdate();
		expect(
			useRouterStore.getState().notifications.filter((n) => n.type === "app_update"),
		).toHaveLength(1);

		// 5. PON LOS rising edge deduped until cleared
		const losOn: PonOpticalInfo = {
			rxPowerDbm: -40,
			txPowerDbm: 0,
			temperatureC: 45,
			voltageMv: 3250,
			biasCurrentMa: 10,
			losActive: true,
			onuId: 1,
			regStatusCode: 2,
			ponUptimeSeconds: 0,
		};
		mockApi.getPonOpticalInfo.mockResolvedValueOnce(losOn);
		mockApi.getPonOpticalInfo.mockResolvedValueOnce(losOn);
		await useRouterStore.getState().refreshPonOpticalInfo({ force: true });
		await useRouterStore.getState().refreshPonOpticalInfo({ force: true });
		expect(
			useRouterStore.getState().notifications.filter((n) => n.type === "pon_los"),
		).toHaveLength(1);

		// Clear LOS, then rise again -> fires once more
		mockApi.getPonOpticalInfo.mockResolvedValueOnce({ ...losOn, losActive: false });
		mockApi.getPonOpticalInfo.mockResolvedValueOnce(losOn);
		await useRouterStore.getState().refreshPonOpticalInfo({ force: true });
		await useRouterStore.getState().refreshPonOpticalInfo({ force: true });
		expect(
			useRouterStore.getState().notifications.filter((n) => n.type === "pon_los"),
		).toHaveLength(2);

		// 6. Sync error deduped while active, cleared after a successful refresh
		mockApi.fetchDashboardState.mockRejectedValueOnce(
			new RouterApiError("unreachable", "Gateway timed out"),
		);
		mockApi.fetchDashboardState.mockRejectedValueOnce(
			new RouterApiError("unreachable", "Gateway timed out"),
		);
		await useRouterStore.getState().refreshDashboard({ force: true });
		await useRouterStore.getState().refreshDashboard({ force: true });
		expect(
			useRouterStore.getState().notifications.filter((n) => n.type === "sync_error"),
		).toHaveLength(1);

		// Successful refresh clears dedup key so a future error notifies again
		mockApi.fetchDashboardState.mockResolvedValueOnce(sampleDashboard);
		mockApi.getNetworkTelemetry.mockResolvedValueOnce(sampleTelemetry);
		await useRouterStore.getState().refreshDashboard({ force: true });
		expect(useRouterStore.getState().notifications.some((n) => n.type === "wan_restored")).toBe(
			true,
		);

		mockApi.fetchDashboardState.mockRejectedValueOnce(
			new RouterApiError("unreachable", "Gateway timed out"),
		);
		await useRouterStore.getState().refreshDashboard({ force: true });
		expect(
			useRouterStore.getState().notifications.filter((n) => n.type === "sync_error"),
		).toHaveLength(2);

		// Mark read & mark all read
		const firstId = useRouterStore.getState().notifications[0]?.id;
		expect(firstId).toBeTruthy();
		if (firstId) {
			useRouterStore.getState().markNotificationRead(firstId);
			expect(useRouterStore.getState().notifications[0]?.read).toBe(true);
		}
		useRouterStore.getState().markAllNotificationsRead();
		expect(useRouterStore.getState().notifications.every((n) => n.read)).toBe(true);
	});

	it("forwards loginPath & adapterId cleanly on connect/saveRouterProfile and preserves them in savedProfile", async () => {
		setupHealthyConnectMocks();
		mockApi.getSavedProfiles.mockResolvedValue({
			activeProfileId: "profile-pldt",
			profiles: [
				{
					id: "profile-pldt",
					name: "Fiber ONT",
					gatewayUrl: "https://192.168.1.1",
					username: "adminpldt",
					hasSavedPassword: true,
					lastConnectedAt: 1_700_000_000,
					loginPath: "/PLDTadminLogin",
					adapterId: "zte_lua_v9",
				},
			],
		});

		await useRouterStore.getState().connect({
			gateway: "https://192.168.1.1",
			username: "adminpldt",
			password: "SecretPassword123!",
			save: true,
			loginPath: "/PLDTadminLogin",
			adapterId: "zte_lua_v9",
		});

		expect(mockApi.connectRouter).toHaveBeenCalledWith({
			gateway: "https://192.168.1.1",
			username: "adminpldt",
			password: "SecretPassword123!",
			save: true,
			loginPath: "/PLDTadminLogin",
			adapterId: "zte_lua_v9",
		});
		expect(useRouterStore.getState().savedProfile).toEqual({
			gatewayUrl: "https://192.168.1.1",
			username: "adminpldt",
			hasSavedPassword: true,
			loginPath: "/PLDTadminLogin",
			adapterId: "zte_lua_v9",
		});

		mockApi.saveRouterProfile.mockResolvedValueOnce({
			id: "profile-fh",
			name: "Backup ONT",
			gatewayUrl: "http://192.168.1.1",
			username: "admin",
			hasSavedPassword: true,
			lastConnectedAt: null,
			loginPath: "/fh",
			adapterId: "zte_lua_v9",
		});
		expect(
			await useRouterStore.getState().saveRouterProfile({
				name: "Backup ONT",
				gatewayUrl: "http://192.168.1.1",
				username: "admin",
				password: "SecretPassword123!",
				savePassword: true,
				loginPath: "/fh",
				adapterId: "zte_lua_v9",
			}),
		).toBeNull();
		expect(mockApi.saveRouterProfile).toHaveBeenCalledWith(
			expect.objectContaining({
				loginPath: "/fh",
				adapterId: "zte_lua_v9",
			}),
		);
	});

	it("skips IPC when RouterCapabilities flags are false and handles runtime unsupportedFeature calmly", async () => {
		const restrictedCaps = {
			...DEFAULT_ZTE_LUA_CAPABILITIES,
			ponOptical: false,
			dhcpStaticLeases: false,
			wifiRadioAdvanced: false,
			wifiManualRf: false,
			wifiNearbyScan: false,
			wlanMacFilter: false,
			portForwarding: false,
			urlFilter: false,
			routerSecurity: false,
			ddns: false,
			routerDiagnostics: false,
			routerLogs: false,
		};
		const restrictedInfo: RouterInfo = {
			...sampleInfo,
			model: "F670L (ISP-Locked)",
			capabilities: restrictedCaps,
		};
		const restrictedDashboard: DashboardState = {
			...sampleDashboard,
			info: restrictedInfo,
		};

		setupHealthyConnectMocks();
		mockApi.connectRouter.mockResolvedValueOnce(restrictedInfo);
		mockApi.fetchDashboardState.mockResolvedValueOnce(restrictedDashboard);

		await useRouterStore.getState().connect({
			gateway: "https://192.168.1.1",
			username: "admin",
			password: "SecretPassword123!",
			save: false,
		});

		// Auxiliary sync skipped wlanMacFilter & wifiRadioAdvanced IPC cleanly
		expect(mockApi.getWlanMacFilterState).not.toHaveBeenCalled();
		expect(mockApi.getWifiAdvancedSettings).not.toHaveBeenCalled();
		expect(useRouterStore.getState().wlanMacFilter).toEqual({ policies: [], rules: [] });

		// All capability-disabled lazy loaders skip IPC and transition cleanly to unsupported
		await useRouterStore.getState().refreshPonOpticalInfo({ force: true });
		expect(mockApi.getPonOpticalInfo).not.toHaveBeenCalled();
		expect(useRouterStore.getState().ponOpticalStatus).toBe("unsupported");

		expect(await useRouterStore.getState().refreshDhcpState({ force: true })).toBeNull();
		expect(mockApi.getDhcpState).not.toHaveBeenCalled();
		expect(useRouterStore.getState().dhcpStatus).toBe("unsupported");

		expect(await useRouterStore.getState().refreshPortForwardingRules({ force: true })).toBeNull();
		expect(mockApi.getPortForwardingRules).not.toHaveBeenCalled();
		expect(useRouterStore.getState().portForwardingStatus).toBe("unsupported");

		expect(await useRouterStore.getState().refreshSecurityState({ force: true })).toBeNull();
		expect(mockApi.getRouterSecurityState).not.toHaveBeenCalled();
		expect(useRouterStore.getState().securityStatus).toBe("unsupported");

		expect(await useRouterStore.getState().refreshUrlFilterState({ force: true })).toBeNull();
		expect(mockApi.getUrlFilterState).not.toHaveBeenCalled();
		expect(useRouterStore.getState().urlFilterStatus).toBe("unsupported");

		expect(await useRouterStore.getState().refreshDdnsConfig({ force: true })).toBeNull();
		expect(mockApi.getDdnsConfig).not.toHaveBeenCalled();
		expect(useRouterStore.getState().ddnsStatus).toBe("unsupported");

		expect(await useRouterStore.getState().refreshRouterLogs({ force: true })).toBeNull();
		expect(mockApi.getRouterLogs).not.toHaveBeenCalled();
		expect(useRouterStore.getState().routerLogsStatus).toBe("unsupported");

		expect(await useRouterStore.getState().refreshWifiRfConfigs({ force: true })).toBeNull();
		expect(mockApi.getWifiRfConfigs).not.toHaveBeenCalled();
		expect(useRouterStore.getState().wifiRfStatus).toBe("unsupported");

		expect(
			await useRouterStore.getState().runRouterDiagnostic({ kind: "ping", target: "1.1.1.1" }),
		).toBeNull();
		expect(mockApi.runRouterDiagnostic).not.toHaveBeenCalled();
		expect(useRouterStore.getState().routerDiagnosticUnsupported).toBe(true);

		expect(await useRouterStore.getState().scanSurroundingWifi("5G")).toBeNull();
		expect(mockApi.scanSurroundingWifi).not.toHaveBeenCalled();

		// Runtime unsupportedFeature flips capabilities[key] to false on both dashboard.info & connection.info
		// and survives subsequent refreshDashboard polls, while unsupportedPrivilege keeps capabilities[key] true.
		vi.clearAllMocks();
		setupHealthyConnectMocks();
		await useRouterStore.getState().connectSaved();
		useRouterStore.getState().clearNotifications();

		mockApi.getPonOpticalInfo.mockRejectedValueOnce(
			new RouterApiError("unsupportedFeature", "PON optical endpoint omitted by ISP firmware."),
		);
		await useRouterStore.getState().refreshPonOpticalInfo({ force: true });
		expect(useRouterStore.getState().ponOpticalStatus).toBe("unsupported");
		expect(useRouterStore.getState().ponOpticalError).toBeNull();
		expect(useRouterStore.getState().dashboard?.info.capabilities?.ponOptical).toBe(false);
		const connAfterPon = useRouterStore.getState().connection;
		expect(connAfterPon.status).toBe("connected");
		if (connAfterPon.status === "connected") {
			expect(connAfterPon.info.capabilities?.ponOptical).toBe(false);
		}

		// Account-role unsupportedPrivilege keeps capability true so views render the superadmin prompt
		mockApi.getDhcpState.mockRejectedValueOnce(
			new RouterApiError("unsupportedPrivilege", "Requires superadmin router account."),
		);
		expect(await useRouterStore.getState().refreshDhcpState({ force: true })).toBeNull();
		expect(useRouterStore.getState().dhcpStatus).toBe("unsupported");
		expect(useRouterStore.getState().dashboard?.info.capabilities?.dhcpStaticLeases).toBe(true);

		mockApi.getDdnsConfig.mockRejectedValueOnce(
			new RouterApiError("unsupportedFeature", "DDNS omitted by ISP firmware."),
		);
		expect(await useRouterStore.getState().refreshDdnsConfig({ force: true })).toBeNull();
		expect(useRouterStore.getState().ddnsStatus).toBe("unsupported");
		expect(useRouterStore.getState().ddnsError).toBeNull();
		expect(useRouterStore.getState().dashboard?.info.capabilities?.ddns).toBe(false);

		// Subsequent dashboard refresh preserves runtime-discovered unsupported capabilities for the session
		mockApi.fetchDashboardState.mockResolvedValueOnce(sampleDashboard);
		mockApi.getNetworkTelemetry.mockResolvedValueOnce(sampleTelemetry);
		await useRouterStore.getState().refreshDashboard({ force: true });
		expect(useRouterStore.getState().dashboard?.info.capabilities?.ponOptical).toBe(false);
		expect(useRouterStore.getState().dashboard?.info.capabilities?.ddns).toBe(false);
		expect(useRouterStore.getState().dashboard?.info.capabilities?.dhcpStaticLeases).toBe(true);

		mockApi.fetchDashboardState.mockRejectedValueOnce(
			new RouterApiError("unsupportedFeature", "Optional dashboard tag unsupported."),
		);
		await useRouterStore.getState().refreshDashboard({ force: true });
		expect(useRouterStore.getState().connection.status).toBe("connected");
		expect(
			useRouterStore.getState().notifications.filter((n) => n.type === "sync_error"),
		).toHaveLength(0);
	});

	it("resolves saved nicknames over router hostnames and falls back to Unknown Device for live join/leave/ip_changed/unknown_device notifications", async () => {
		setupHealthyConnectMocks();
		useRouterStore.getState().updateNotificationPrefs({
			notifyDeviceActivity: true,
			notifyUnknownDevice: true,
		});

		// Saved nicknames for MACs whose router hostnames are raw or blank/"Unknown Device"
		setDeviceLabel("AA:BB:CC:DD:EE:01", "Ate Len");
		setDeviceLabel("AA:BB:CC:DD:EE:10", "TV");
		setDeviceLabel("AA:BB:CC:DD:EE:11", "Kesh");

		await useRouterStore.getState().connectSaved();
		useRouterStore.getState().clearNotifications();

		// 1. Poll 2:
		// - AA:BB:CC:DD:EE:01 (Ate Len) changes IP
		// - AA:BB:CC:DD:EE:10 (TV, router hostname "Unknown Device") joins on 2.4 GHz
		// - AA:BB:CC:DD:EE:12 (no nickname, hostname "Xiaomi-12-Pro") joins on 5 GHz
		// - AA:BB:CC:DD:EE:13 (no nickname, empty hostname) joins on LAN
		mockApi.fetchDashboardState.mockResolvedValueOnce({
			...sampleDashboard,
			devices: [
				{
					...sampleDashboard.devices[0],
					hostname: "Xiaomi-12-Pro",
					ipAddress: "192.168.1.99",
					macAddress: "AA:BB:CC:DD:EE:01",
				},
				{
					...sampleDashboard.devices[0],
					id: "dev-tv",
					hostname: "Unknown Device",
					ipAddress: "192.168.1.20",
					macAddress: "AA:BB:CC:DD:EE:10",
					interface: "wifi_24g",
				},
				{
					...sampleDashboard.devices[0],
					id: "dev-raw",
					hostname: "Xiaomi-12-Pro",
					ipAddress: "192.168.1.21",
					macAddress: "AA:BB:CC:DD:EE:12",
					interface: "wifi_5g",
				},
				{
					...sampleDashboard.devices[0],
					id: "dev-anon",
					hostname: "   ",
					ipAddress: "192.168.1.22",
					macAddress: "AA:BB:CC:DD:EE:13",
					interface: "lan",
				},
			],
		});
		mockApi.getNetworkTelemetry.mockResolvedValueOnce(sampleTelemetry);
		await useRouterStore.getState().refreshDashboard({ force: true });

		const notifsAfterPoll2 = useRouterStore.getState().notifications;
		const ipNotif = notifsAfterPoll2.find((n) => n.type === "device_ip_changed");
		expect(ipNotif?.description).toBe("Ate Len moved from 192.168.1.10 to 192.168.1.99.");
		expect(ipNotif?.device?.macAddress).toBe("AA:BB:CC:DD:EE:01");

		const joinedNotifs = notifsAfterPoll2.filter((n) => n.type === "device_joined");
		expect(joinedNotifs.map((n) => n.description)).toEqual(
			expect.arrayContaining([
				"TV joined on 2.4 GHz Wi-Fi.",
				"Xiaomi-12-Pro joined on 5 GHz Wi-Fi.",
				"Unknown Device joined on LAN.",
			]),
		);

		// 2. Poll 3: TV (nicknamed) and anonymous device (blank hostname) leave the network
		mockApi.fetchDashboardState.mockResolvedValueOnce({
			...sampleDashboard,
			devices: [
				{
					...sampleDashboard.devices[0],
					hostname: "Xiaomi-12-Pro",
					ipAddress: "192.168.1.99",
					macAddress: "AA:BB:CC:DD:EE:01",
				},
				{
					...sampleDashboard.devices[0],
					id: "dev-raw",
					hostname: "Xiaomi-12-Pro",
					ipAddress: "192.168.1.21",
					macAddress: "AA:BB:CC:DD:EE:12",
					interface: "wifi_5g",
				},
			],
		});
		mockApi.getNetworkTelemetry.mockResolvedValueOnce(sampleTelemetry);
		await useRouterStore.getState().refreshDashboard({ force: true });

		const leftNotifs = useRouterStore
			.getState()
			.notifications.filter((n) => n.type === "device_left");
		expect(leftNotifs.map((n) => n.description)).toEqual(
			expect.arrayContaining(["TV left the network.", "Unknown Device left the network."]),
		);

		// 3. Unknown device alerts: nickname -> hostname -> "Unknown Device" (single & batch)
		useRouterStore.getState().recordUnknownDevices([
			{
				...sampleDashboard.devices[0],
				id: "unk-kesh",
				hostname: "Unknown Device",
				macAddress: "aa:bb:cc:dd:ee:11",
			},
		]);
		expect(useRouterStore.getState().notifications[0]?.description).toBe(
			"Kesh (AA:BB:CC:DD:EE:11)",
		);

		useRouterStore.getState().recordUnknownDevices([
			{
				...sampleDashboard.devices[0],
				id: "unk-blank",
				hostname: "  ",
				macAddress: "aa:bb:cc:dd:ee:14",
			},
		]);
		expect(useRouterStore.getState().notifications[0]?.description).toBe(
			"Unknown Device (AA:BB:CC:DD:EE:14)",
		);

		useRouterStore.getState().recordUnknownDevices([
			{
				...sampleDashboard.devices[0],
				id: "unk-batch-1",
				hostname: "",
				macAddress: "AA:BB:CC:DD:EE:15",
			},
			{
				...sampleDashboard.devices[0],
				id: "unk-batch-2",
				hostname: "GuestPhone",
				macAddress: "AA:BB:CC:DD:EE:16",
			},
		]);
		expect(useRouterStore.getState().notifications[0]?.description).toBe(
			"Unknown Device and 1 more",
		);

		// No-op read/clear guards skip redundant writes when state is already read/empty
		useRouterStore.getState().markAllNotificationsRead();
		const snapshotAfterReadAll = useRouterStore.getState().notifications;
		useRouterStore.getState().markAllNotificationsRead();
		expect(useRouterStore.getState().notifications).toBe(snapshotAfterReadAll);
		useRouterStore.getState().markNotificationRead(snapshotAfterReadAll[0].id);
		expect(useRouterStore.getState().notifications).toBe(snapshotAfterReadAll);
	});
});
