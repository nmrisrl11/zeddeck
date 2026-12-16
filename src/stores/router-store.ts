import { create } from "zustand";

import {
	clearKnownMacs,
	requestNotificationPermission,
	writeKnownMacs,
} from "@/hooks/use-unknown-device-alerts";
import { normalizeMac } from "@/lib/device-labels";
import {
	changeAdminPassword as changeAdminPasswordApi,
	clearSavedProfile,
	connectRouter,
	connectSavedRouter,
	deleteParentalControl as deleteParentalControlApi,
	deleteWlanMacFilterRule as deleteWlanMacFilterRuleApi,
	disconnectRouter,
	fetchDashboardState,
	getNetworkTelemetry,
	getSavedProfile,
	getWifiAdvancedSettings,
	getWlanMacFilterState,
	parseRouterError,
	rebootRouter as rebootRouterApi,
	saveParentalControl as saveParentalControlApi,
	saveWlanMacFilterRule as saveWlanMacFilterRuleApi,
	scanSurroundingWifi as scanSurroundingWifiApi,
	setBandSteeringEnabled as setBandSteeringEnabledApi,
	setIsolateAllSsid as setIsolateAllSsidApi,
	setMinimizeToTray as setMinimizeToTrayApi,
	setWifiRadioEnabled as setWifiRadioEnabledApi,
	setWlanMacFilterPolicy as setWlanMacFilterPolicyApi,
	setWpsEnabled as setWpsEnabledApi,
	triggerChannelRefresh as triggerChannelRefreshApi,
	updateWifiNetwork as updateWifiNetworkApi,
} from "@/lib/tauri-api";
import type {
	AdminPasswordPayload,
	ConnectedDevice,
	ConnectionState,
	ConnectRouterPayload,
	DashboardState,
	DeviceInterface,
	NearbyWifiNetwork,
	NetworkTelemetry,
	ParentalControlPayload,
	RouterErrorPayload,
	RouterInfo,
	SavedProfile,
	WifiAdvancedSettings,
	WifiBand,
	WifiUpdatePayload,
	WlanMacFilterMode,
	WlanMacFilterRulePayload,
	WlanMacFilterState,
} from "@/types/router";

export type NavView = "overview" | "devices" | "wifi" | "parental" | "system";
export type DeviceBandFilter = "all" | DeviceInterface;

/**
 * Non-sensitive desktop preference storage keys (`localStorage` booleans only).
 * Never persists passwords, tokens, or router credentials.
 */
const PREF_MINIMIZE_TO_TRAY_KEY = "zeddeck.pref.minimizeToTray.v1";
const PREF_UNKNOWN_DEVICE_ALERTS_KEY = "zeddeck.pref.unknownDeviceAlerts.v1";

function readBooleanPref(key: string, fallback: boolean): boolean {
	if (typeof window === "undefined") {
		return fallback;
	}
	try {
		const raw = window.localStorage.getItem(key);
		if (raw === "true") {
			return true;
		}
		if (raw === "false") {
			return false;
		}
		return fallback;
	} catch {
		return fallback;
	}
}

function writeBooleanPref(key: string, value: boolean): void {
	if (typeof window === "undefined") {
		return;
	}
	try {
		window.localStorage.setItem(key, value ? "true" : "false");
	} catch {
		// Ignore storage quota or private-mode access errors.
	}
}

export interface RouterStoreState {
	connection: ConnectionState;
	dashboard: DashboardState | null;
	wlanMacFilter: WlanMacFilterState | null;
	wifiAdvanced: WifiAdvancedSettings | null;
	wifiAdvancedLoading: boolean;
	networkTelemetry: NetworkTelemetry | null;
	nearbyNetworks: NearbyWifiNetwork[];
	nearbyScanBand: WifiBand | null;
	isScanningNearby: boolean;
	nearbyScanError: RouterErrorPayload | null;
	savedProfile: SavedProfile | null;
	savedProfileLoaded: boolean;
	activeView: NavView;
	deviceBandFilter: DeviceBandFilter;
	isRefreshing: boolean;
	autoRefresh: boolean;
	refreshError: RouterErrorPayload | null;
	minimizeToTray: boolean;
	unknownDeviceAlerts: boolean;
	recentUnknownDevices: ConnectedDevice[];
}

export interface RouterStoreActions {
	loadSavedProfile: () => Promise<void>;
	connect: (payload: ConnectRouterPayload) => Promise<void>;
	connectSaved: () => Promise<void>;
	disconnect: () => Promise<void>;
	refreshDashboard: () => Promise<void>;
	refreshWlanMacFilter: () => Promise<RouterErrorPayload | null>;
	setWlanMacFilterPolicy: (
		ssidId: string,
		mode: WlanMacFilterMode,
	) => Promise<RouterErrorPayload | null>;
	saveWlanMacFilterRule: (payload: WlanMacFilterRulePayload) => Promise<RouterErrorPayload | null>;
	deleteWlanMacFilterRule: (id: string) => Promise<RouterErrorPayload | null>;
	updateWifiNetwork: (payload: WifiUpdatePayload) => Promise<RouterErrorPayload | null>;
	refreshWifiAdvanced: () => Promise<RouterErrorPayload | null>;
	setWifiRadioEnabled: (radioId: string, enabled: boolean) => Promise<RouterErrorPayload | null>;
	setBandSteeringEnabled: (enabled: boolean) => Promise<RouterErrorPayload | null>;
	setIsolateAllSsid: (enabled: boolean) => Promise<RouterErrorPayload | null>;
	setWpsEnabled: (enabled: boolean) => Promise<RouterErrorPayload | null>;
	triggerChannelRefresh: () => Promise<RouterErrorPayload | null>;
	scanSurroundingWifi: (band: WifiBand) => Promise<RouterErrorPayload | null>;
	refreshNetworkTelemetry: () => Promise<RouterErrorPayload | null>;
	changeAdminPassword: (payload: AdminPasswordPayload) => Promise<RouterErrorPayload | null>;
	saveParentalControl: (payload: ParentalControlPayload) => Promise<RouterErrorPayload | null>;
	deleteParentalControl: (id: string) => Promise<RouterErrorPayload | null>;
	rebootRouter: () => Promise<RouterErrorPayload | null>;
	forgetSavedProfile: () => Promise<void>;
	setActiveView: (view: NavView) => void;
	setDeviceBandFilter: (filter: DeviceBandFilter) => void;
	openDevicesWithBand: (filter: DeviceBandFilter) => void;
	setAutoRefresh: (enabled: boolean) => void;
	setMinimizeToTray: (enabled: boolean) => Promise<void>;
	setUnknownDeviceAlerts: (enabled: boolean) => Promise<void>;
	recordUnknownDevices: (devices: ConnectedDevice[]) => void;
	dismissUnknownDevices: () => void;
	resetKnownDevices: () => void;
	clearError: () => void;
}

export type RouterStore = RouterStoreState & RouterStoreActions;

/**
 * Monotonic request guards preventing stale async IPC responses from
 * overwriting newer session state or resurrecting a disconnected session.
 */
let sessionEpoch = 0;
let refreshSeq = 0;
let profileSeq = 0;
let wlanFilterSeq = 0;
let wifiAdvancedSeq = 0;
let telemetrySeq = 0;
let nearbyScanSeq = 0;

const EMPTY_SESSION_SLICE = {
	dashboard: null,
	wlanMacFilter: null,
	wifiAdvanced: null,
	wifiAdvancedLoading: false,
	networkTelemetry: null,
	nearbyNetworks: [] as NearbyWifiNetwork[],
	nearbyScanBand: null,
	isScanningNearby: false,
	nearbyScanError: null,
	isRefreshing: false,
	refreshError: null,
	recentUnknownDevices: [] as ConnectedDevice[],
};

function bumpAllSessionCounters(): void {
	++sessionEpoch;
	++refreshSeq;
	++wlanFilterSeq;
	++wifiAdvancedSeq;
	++telemetrySeq;
	++nearbyScanSeq;
}

export const useRouterStore = create<RouterStore>((set, get) => {
	function expireSession(error: RouterErrorPayload): void {
		bumpAllSessionCounters();
		set({
			...EMPTY_SESSION_SLICE,
			connection: { status: "error", error },
		});
	}

	async function runSessionMutation(
		mutationFn: () => Promise<void>,
		afterSuccess?: () => Promise<unknown>,
	): Promise<RouterErrorPayload | null> {
		const epoch = sessionEpoch;

		try {
			await mutationFn();
		} catch (err: unknown) {
			const apiErr = parseRouterError(err);
			const error = apiErr.toPayload();
			if (epoch === sessionEpoch && apiErr.code === "sessionExpired") {
				expireSession(error);
			}
			return error;
		}

		if (epoch === sessionEpoch && afterSuccess) {
			await afterSuccess();
		}

		return null;
	}

	/**
	 * Fetches auxiliary router data sequentially after `fetchDashboardState()` so
	 * single-session routers that rotate `_sessionTOKEN` per view never race.
	 * Optional endpoints that return `unsupportedPrivilege` degrade gracefully.
	 */
	async function syncAuxiliaryRouterData(
		epoch: number,
		options: { includeWifiAdvanced: boolean },
	): Promise<void> {
		if (epoch !== sessionEpoch) {
			return;
		}

		const filterReq = ++wlanFilterSeq;
		try {
			const wlanMacFilter = await getWlanMacFilterState();
			if (epoch !== sessionEpoch) {
				return;
			}
			if (filterReq === wlanFilterSeq) {
				set({ wlanMacFilter });
			}
		} catch (err: unknown) {
			if (epoch !== sessionEpoch) {
				return;
			}
			const apiErr = parseRouterError(err);
			if (apiErr.code === "sessionExpired") {
				expireSession(apiErr.toPayload());
				return;
			}
			if (apiErr.code === "unsupportedPrivilege" && filterReq === wlanFilterSeq) {
				set({ wlanMacFilter: { policies: [], rules: [] } });
			}
		}

		if (epoch !== sessionEpoch) {
			return;
		}

		const telemetryReq = ++telemetrySeq;
		try {
			const networkTelemetry = await getNetworkTelemetry();
			if (epoch !== sessionEpoch) {
				return;
			}
			if (telemetryReq === telemetrySeq) {
				set({ networkTelemetry });
			}
		} catch (err: unknown) {
			if (epoch !== sessionEpoch) {
				return;
			}
			const apiErr = parseRouterError(err);
			if (apiErr.code === "sessionExpired") {
				expireSession(apiErr.toPayload());
				return;
			}
		}

		if (!options.includeWifiAdvanced || epoch !== sessionEpoch) {
			return;
		}

		const advReq = ++wifiAdvancedSeq;
		set({ wifiAdvancedLoading: true });
		try {
			const wifiAdvanced = await getWifiAdvancedSettings();
			if (epoch !== sessionEpoch) {
				return;
			}
			if (advReq === wifiAdvancedSeq) {
				set({ wifiAdvanced, wifiAdvancedLoading: false });
			}
		} catch (err: unknown) {
			if (epoch !== sessionEpoch) {
				return;
			}
			const apiErr = parseRouterError(err);
			if (apiErr.code === "sessionExpired") {
				expireSession(apiErr.toPayload());
				return;
			}
			if (advReq === wifiAdvancedSeq) {
				set({ wifiAdvancedLoading: false });
			}
		}
	}

	async function runConnect(connectFn: () => Promise<RouterInfo>): Promise<void> {
		bumpAllSessionCounters();
		const epoch = sessionEpoch;

		set({
			...EMPTY_SESSION_SLICE,
			connection: { status: "connecting" },
		});

		let info: RouterInfo;
		try {
			info = await connectFn();
		} catch (err: unknown) {
			if (epoch !== sessionEpoch) {
				return;
			}
			set({
				...EMPTY_SESSION_SLICE,
				connection: { status: "error", error: parseRouterError(err).toPayload() },
			});
			return;
		}

		if (epoch !== sessionEpoch) {
			return;
		}

		set({
			connection: { status: "connected", info },
			activeView: "overview",
			deviceBandFilter: "all",
			isRefreshing: true,
			refreshError: null,
		});

		const currentProfileSeq = ++profileSeq;
		const [dashboardResult, profileResult] = await Promise.allSettled([
			fetchDashboardState(),
			getSavedProfile(),
		]);

		if (profileResult.status === "fulfilled" && currentProfileSeq === profileSeq) {
			set({
				savedProfile: profileResult.value,
				savedProfileLoaded: true,
			});
		}

		if (epoch !== sessionEpoch) {
			return;
		}

		if (dashboardResult.status === "fulfilled") {
			const dashboard = dashboardResult.value;
			set({
				dashboard,
				connection: { status: "connected", info: dashboard.info },
				refreshError: null,
			});
			await syncAuxiliaryRouterData(epoch, { includeWifiAdvanced: true });
			if (epoch === sessionEpoch) {
				set({ isRefreshing: false });
			}
			return;
		}

		const error = parseRouterError(dashboardResult.reason).toPayload();
		if (error.code === "sessionExpired") {
			expireSession(error);
			return;
		}

		set({
			isRefreshing: false,
			refreshError: error,
		});
	}

	return {
		...EMPTY_SESSION_SLICE,
		connection: { status: "idle" },
		savedProfile: null,
		savedProfileLoaded: false,
		activeView: "overview",
		deviceBandFilter: "all",
		autoRefresh: true,
		minimizeToTray: readBooleanPref(PREF_MINIMIZE_TO_TRAY_KEY, false),
		unknownDeviceAlerts: readBooleanPref(PREF_UNKNOWN_DEVICE_ALERTS_KEY, false),

		loadSavedProfile: async () => {
			const seq = ++profileSeq;
			try {
				const profile = await getSavedProfile();
				if (seq !== profileSeq) {
					return;
				}
				set({ savedProfile: profile, savedProfileLoaded: true });
			} catch {
				if (seq !== profileSeq) {
					return;
				}
				set({ savedProfile: null, savedProfileLoaded: true });
			}
		},

		connect: (payload) => runConnect(() => connectRouter(payload)),

		connectSaved: () => runConnect(() => connectSavedRouter()),

		disconnect: async () => {
			bumpAllSessionCounters();

			set({
				...EMPTY_SESSION_SLICE,
				connection: { status: "idle" },
				activeView: "overview",
				deviceBandFilter: "all",
			});

			try {
				await disconnectRouter();
			} catch {
				// Best-effort router logout; local session state is already cleared.
			}
		},

		refreshDashboard: async () => {
			if (get().connection.status !== "connected") {
				return;
			}

			const epoch = sessionEpoch;
			const seq = ++refreshSeq;

			set({ isRefreshing: true });

			try {
				const dashboard = await fetchDashboardState();
				if (epoch !== sessionEpoch || seq !== refreshSeq) {
					return;
				}
				set({
					dashboard,
					connection: { status: "connected", info: dashboard.info },
					refreshError: null,
				});
				await syncAuxiliaryRouterData(epoch, { includeWifiAdvanced: false });
				if (epoch === sessionEpoch && seq === refreshSeq) {
					set({ isRefreshing: false });
				}
			} catch (err: unknown) {
				if (epoch !== sessionEpoch || seq !== refreshSeq) {
					return;
				}

				const error = parseRouterError(err).toPayload();
				if (error.code === "sessionExpired") {
					expireSession(error);
					return;
				}

				set({
					isRefreshing: false,
					refreshError: error,
				});
			}
		},

		refreshWlanMacFilter: async () => {
			if (get().connection.status !== "connected") {
				return null;
			}
			const epoch = sessionEpoch;
			const seq = ++wlanFilterSeq;

			try {
				const wlanMacFilter = await getWlanMacFilterState();
				if (epoch === sessionEpoch && seq === wlanFilterSeq) {
					set({ wlanMacFilter });
				}
				return null;
			} catch (err: unknown) {
				const apiErr = parseRouterError(err);
				const error = apiErr.toPayload();
				if (epoch === sessionEpoch && apiErr.code === "sessionExpired") {
					expireSession(error);
				}
				return error;
			}
		},

		setWlanMacFilterPolicy: (ssidId, mode) =>
			runSessionMutation(
				() => setWlanMacFilterPolicyApi(ssidId, mode),
				() => get().refreshWlanMacFilter(),
			),

		saveWlanMacFilterRule: (payload) =>
			runSessionMutation(
				() => saveWlanMacFilterRuleApi(payload),
				() => get().refreshWlanMacFilter(),
			),

		deleteWlanMacFilterRule: (id) =>
			runSessionMutation(
				() => deleteWlanMacFilterRuleApi(id),
				() => get().refreshWlanMacFilter(),
			),

		updateWifiNetwork: (payload) =>
			runSessionMutation(
				() => updateWifiNetworkApi(payload),
				() => get().refreshDashboard(),
			),

		refreshWifiAdvanced: async () => {
			if (get().connection.status !== "connected") {
				return null;
			}
			const epoch = sessionEpoch;
			const seq = ++wifiAdvancedSeq;

			set({ wifiAdvancedLoading: true });
			try {
				const wifiAdvanced = await getWifiAdvancedSettings();
				if (epoch === sessionEpoch && seq === wifiAdvancedSeq) {
					set({ wifiAdvanced, wifiAdvancedLoading: false });
				}
				return null;
			} catch (err: unknown) {
				const apiErr = parseRouterError(err);
				const error = apiErr.toPayload();
				if (epoch === sessionEpoch && seq === wifiAdvancedSeq) {
					set({ wifiAdvancedLoading: false });
				}
				if (epoch === sessionEpoch && apiErr.code === "sessionExpired") {
					expireSession(error);
				}
				return error;
			}
		},

		setWifiRadioEnabled: (radioId, enabled) =>
			runSessionMutation(
				() => setWifiRadioEnabledApi(radioId, enabled),
				() => get().refreshWifiAdvanced(),
			),

		setBandSteeringEnabled: (enabled) =>
			runSessionMutation(
				() => setBandSteeringEnabledApi(enabled),
				() => get().refreshWifiAdvanced(),
			),

		setIsolateAllSsid: (enabled) =>
			runSessionMutation(
				() => setIsolateAllSsidApi(enabled),
				() => get().refreshWifiAdvanced(),
			),

		setWpsEnabled: (enabled) =>
			runSessionMutation(
				() => setWpsEnabledApi(enabled),
				() => get().refreshWifiAdvanced(),
			),

		triggerChannelRefresh: () => runSessionMutation(() => triggerChannelRefreshApi()),

		scanSurroundingWifi: async (band) => {
			if (get().connection.status !== "connected") {
				return null;
			}
			const epoch = sessionEpoch;
			const seq = ++nearbyScanSeq;

			set({
				isScanningNearby: true,
				nearbyScanBand: band,
				nearbyScanError: null,
			});

			try {
				const nearbyNetworks = await scanSurroundingWifiApi(band);
				if (epoch === sessionEpoch && seq === nearbyScanSeq) {
					set({
						nearbyNetworks,
						nearbyScanBand: band,
						isScanningNearby: false,
						nearbyScanError: null,
					});
				}
				return null;
			} catch (err: unknown) {
				const apiErr = parseRouterError(err);
				const error = apiErr.toPayload();
				if (epoch !== sessionEpoch || seq !== nearbyScanSeq) {
					return error;
				}
				if (apiErr.code === "sessionExpired") {
					expireSession(error);
					return error;
				}
				set({
					isScanningNearby: false,
					nearbyScanError: error,
				});
				return error;
			}
		},

		refreshNetworkTelemetry: async () => {
			if (get().connection.status !== "connected") {
				return null;
			}
			const epoch = sessionEpoch;
			const seq = ++telemetrySeq;

			try {
				const networkTelemetry = await getNetworkTelemetry();
				if (epoch === sessionEpoch && seq === telemetrySeq) {
					set({ networkTelemetry });
				}
				return null;
			} catch (err: unknown) {
				const apiErr = parseRouterError(err);
				const error = apiErr.toPayload();
				if (epoch === sessionEpoch && apiErr.code === "sessionExpired") {
					expireSession(error);
				}
				return error;
			}
		},

		changeAdminPassword: (payload) => runSessionMutation(() => changeAdminPasswordApi(payload)),

		saveParentalControl: (payload) =>
			runSessionMutation(
				() => saveParentalControlApi(payload),
				() => get().refreshDashboard(),
			),

		deleteParentalControl: (id) =>
			runSessionMutation(
				() => deleteParentalControlApi(id),
				() => get().refreshDashboard(),
			),

		rebootRouter: async () => {
			try {
				await rebootRouterApi();
			} catch (err: unknown) {
				return parseRouterError(err).toPayload();
			}

			bumpAllSessionCounters();

			set({
				...EMPTY_SESSION_SLICE,
				connection: { status: "idle" },
				activeView: "overview",
				deviceBandFilter: "all",
			});

			return null;
		},

		forgetSavedProfile: async () => {
			const seq = ++profileSeq;
			try {
				await clearSavedProfile();
				if (seq !== profileSeq) {
					return;
				}
				set({ savedProfile: null, savedProfileLoaded: true });
			} catch (err: unknown) {
				if (seq !== profileSeq) {
					return;
				}
				const error = parseRouterError(err).toPayload();
				if (get().connection.status === "connected") {
					set({ refreshError: error });
				} else {
					set({ connection: { status: "error", error } });
				}
			}
		},

		setActiveView: (view) => {
			set({ activeView: view });
		},

		setDeviceBandFilter: (filter) => {
			set({ deviceBandFilter: filter });
		},

		openDevicesWithBand: (filter) => {
			set({ deviceBandFilter: filter, activeView: "devices" });
		},

		setAutoRefresh: (enabled) => {
			set({ autoRefresh: enabled });
		},

		setMinimizeToTray: async (enabled) => {
			writeBooleanPref(PREF_MINIMIZE_TO_TRAY_KEY, enabled);
			set({ minimizeToTray: enabled });
			try {
				await setMinimizeToTrayApi(enabled);
			} catch {
				// Ignore tray IPC errors when running outside the desktop shell.
			}
		},

		setUnknownDeviceAlerts: async (enabled) => {
			writeBooleanPref(PREF_UNKNOWN_DEVICE_ALERTS_KEY, enabled);
			set((state) => ({
				unknownDeviceAlerts: enabled,
				recentUnknownDevices: enabled ? state.recentUnknownDevices : [],
			}));
			if (enabled) {
				await requestNotificationPermission();
			}
		},

		recordUnknownDevices: (devices) => {
			if (devices.length === 0) {
				return;
			}
			set((state) => {
				const existingMacs = new Set(
					state.recentUnknownDevices.map((device) => normalizeMac(device.macAddress)),
				);
				const additions: ConnectedDevice[] = [];
				for (const device of devices) {
					const mac = normalizeMac(device.macAddress);
					if (mac.length === 0 || existingMacs.has(mac)) {
						continue;
					}
					existingMacs.add(mac);
					additions.push(device);
				}
				if (additions.length === 0) {
					return state;
				}
				return {
					recentUnknownDevices: [...additions, ...state.recentUnknownDevices],
				};
			});
		},

		dismissUnknownDevices: () => {
			set({ recentUnknownDevices: [] });
		},

		resetKnownDevices: () => {
			const devices = get().dashboard?.devices ?? [];
			if (devices.length > 0) {
				writeKnownMacs(devices.map((device) => device.macAddress));
			} else {
				clearKnownMacs();
			}
			set({ recentUnknownDevices: [] });
		},

		clearError: () => {
			if (get().connection.status === "error") {
				set({ connection: { status: "idle" }, refreshError: null });
				return;
			}
			set({ refreshError: null });
		},
	};
});
