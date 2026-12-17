import { beforeEach, describe, expect, it, vi } from "vitest";

import type {
	DashboardState,
	NetworkTelemetry,
	PortForwardingRule,
	RouterInfo,
	SavedProfile,
	WifiAdvancedSettings,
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
import { clearDemoStorage, setStorageScope } from "@/lib/storage-scope";
import { RouterApiError } from "@/lib/tauri-api";
import {
	PREF_AUTO_CHECK_UPDATES_KEY,
	PREF_POLLING_INTERVAL_MS_KEY,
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
		wanAlert: null,
		autoCheckUpdates: false,
		deviceEvents: [],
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
			expect(useRouterStore.getState().wanAlert).toBeNull();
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
			expect(useRouterStore.getState().wanAlert?.status).toBe("offline");

			// Next poll: WAN recovers online
			now += 10_000;
			mockApi.fetchDashboardState.mockResolvedValueOnce(sampleDashboard);
			mockApi.getNetworkTelemetry.mockResolvedValueOnce(sampleTelemetry);
			await useRouterStore.getState().refreshDashboard({ force: true });
			expect(useRouterStore.getState().wanAlert?.status).toBe("restored");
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

		// Initial load transitions idle -> loading -> ready
		const deferredRules = createDeferred<PortForwardingRule[]>();
		mockApi.getPortForwardingRules.mockReturnValueOnce(deferredRules.promise);
		const loadPromise = useRouterStore.getState().refreshPortForwardingRules();
		expect(useRouterStore.getState().portForwardingStatus).toBe("loading");
		expect(useRouterStore.getState().isRefreshingPortForwarding).toBe(true);

		deferredRules.resolve([sampleRule]);
		expect(await loadPromise).toBeNull();
		expect(useRouterStore.getState().portForwardingStatus).toBe("ready");
		expect(useRouterStore.getState().isRefreshingPortForwarding).toBe(false);
		expect(useRouterStore.getState().portForwardingRules).toEqual([sampleRule]);

		// Save + delete trigger refresh cleanly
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

		// Standard `admin` unsupportedPrivilege transitions cleanly to "unsupported" with no error crash
		mockApi.getPortForwardingRules.mockRejectedValueOnce(
			new RouterApiError("unsupportedPrivilege", "Requires adminpldt superadmin session."),
		);
		expect(await useRouterStore.getState().refreshPortForwardingRules()).toBeNull();
		expect(useRouterStore.getState().portForwardingStatus).toBe("unsupported");
		expect(useRouterStore.getState().portForwardingError).toBeNull();
		expect(useRouterStore.getState().portForwardingRules).toEqual([]);

		// Stale async response after disconnect is ignored and session resets to idle
		const staleRequest = createDeferred<PortForwardingRule[]>();
		mockApi.getPortForwardingRules.mockReturnValueOnce(staleRequest.promise);
		const stalePromise = useRouterStore.getState().refreshPortForwardingRules();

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
		await useRouterStore.getState().setUnknownDeviceAlerts(true);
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
		expect(useRouterStore.getState().unknownDeviceAlerts).toBe(false);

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
		expect(restored.unknownDeviceAlerts).toBe(true);
		expect(restored.recentUnknownDevices).toEqual([]);
		expect(restored.wanAlert).toBeNull();
		expect(restored.telemetryHistory.cpuHistory).toEqual([]);
		expect(restored.savedProfilesLoaded).toBe(false);
		expect(Array.from(readKnownMacs())).toEqual(["AA:BB:CC:DD:EE:01"]);
		expect(window.localStorage.getItem("zeddeck.deviceEvents.v1")).not.toContain("demo-evt");
		expect(window.localStorage.getItem("zeddeck.deviceLabels.v1")).not.toContain("Demo Phone");
	});
});
