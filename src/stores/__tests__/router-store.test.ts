import { beforeEach, describe, expect, it, vi } from "vitest";

import type {
	DashboardState,
	NetworkTelemetry,
	RouterInfo,
	SavedProfile,
	WifiAdvancedSettings,
	WlanMacFilterState,
} from "@/types/router";

const mockApi = vi.hoisted(() => ({
	connectRouter: vi.fn(),
	connectSavedRouter: vi.fn(),
	disconnectRouter: vi.fn(),
	getSavedProfile: vi.fn(),
	clearSavedProfile: vi.fn(),
	fetchDashboardState: vi.fn(),
	getWlanMacFilterState: vi.fn(),
	setWlanMacFilterPolicy: vi.fn(),
	saveWlanMacFilterRule: vi.fn(),
	deleteWlanMacFilterRule: vi.fn(),
	updateWifiNetwork: vi.fn(),
	getWifiAdvancedSettings: vi.fn(),
	setWifiRadioEnabled: vi.fn(),
	setBandSteeringEnabled: vi.fn(),
	setIsolateAllSsid: vi.fn(),
	setWpsEnabled: vi.fn(),
	triggerChannelRefresh: vi.fn(),
	scanSurroundingWifi: vi.fn(),
	getNetworkTelemetry: vi.fn(),
	changeAdminPassword: vi.fn(),
	saveParentalControl: vi.fn(),
	deleteParentalControl: vi.fn(),
	setMinimizeToTray: vi.fn(),
	rebootRouter: vi.fn(),
}));

vi.mock("@/lib/tauri-api", async (importOriginal) => {
	const actual = await importOriginal<typeof import("@/lib/tauri-api")>();
	return {
		...actual,
		...mockApi,
	};
});

import { RouterApiError } from "@/lib/tauri-api";
import { useRouterStore } from "@/stores/router-store";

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
	mockApi.fetchDashboardState.mockResolvedValue(sampleDashboard);
	mockApi.getWlanMacFilterState.mockResolvedValue(sampleMacFilter);
	mockApi.getNetworkTelemetry.mockResolvedValue(sampleTelemetry);
	mockApi.getWifiAdvancedSettings.mockResolvedValue(sampleWifiAdvanced);
}

beforeEach(async () => {
	mockApi.disconnectRouter.mockResolvedValue(undefined);
	await useRouterStore.getState().disconnect();
	vi.clearAllMocks();
	useRouterStore.setState({
		savedProfile: null,
		savedProfileLoaded: false,
		autoRefresh: true,
		minimizeToTray: false,
		unknownDeviceAlerts: false,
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
});
