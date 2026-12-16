import { create } from "zustand";

import {
	clearSavedProfile,
	connectRouter,
	connectSavedRouter,
	deleteParentalControl as deleteParentalControlApi,
	disconnectRouter,
	fetchDashboardState,
	getSavedProfile,
	parseRouterError,
	rebootRouter as rebootRouterApi,
	saveParentalControl as saveParentalControlApi,
	updateWifiNetwork as updateWifiNetworkApi,
} from "@/lib/tauri-api";
import type {
	ConnectionState,
	ConnectRouterPayload,
	DashboardState,
	DeviceInterface,
	ParentalControlPayload,
	RouterErrorPayload,
	RouterInfo,
	SavedProfile,
	WifiUpdatePayload,
} from "@/types/router";

export type NavView = "overview" | "devices" | "wifi" | "parental" | "system";
export type DeviceBandFilter = "all" | DeviceInterface;

export interface RouterStoreState {
	connection: ConnectionState;
	dashboard: DashboardState | null;
	savedProfile: SavedProfile | null;
	savedProfileLoaded: boolean;
	activeView: NavView;
	deviceBandFilter: DeviceBandFilter;
	isRefreshing: boolean;
	autoRefresh: boolean;
	refreshError: RouterErrorPayload | null;
}

export interface RouterStoreActions {
	loadSavedProfile: () => Promise<void>;
	connect: (payload: ConnectRouterPayload) => Promise<void>;
	connectSaved: () => Promise<void>;
	disconnect: () => Promise<void>;
	refreshDashboard: () => Promise<void>;
	updateWifiNetwork: (payload: WifiUpdatePayload) => Promise<RouterErrorPayload | null>;
	saveParentalControl: (payload: ParentalControlPayload) => Promise<RouterErrorPayload | null>;
	deleteParentalControl: (id: string) => Promise<RouterErrorPayload | null>;
	rebootRouter: () => Promise<RouterErrorPayload | null>;
	forgetSavedProfile: () => Promise<void>;
	setActiveView: (view: NavView) => void;
	setDeviceBandFilter: (filter: DeviceBandFilter) => void;
	openDevicesWithBand: (filter: DeviceBandFilter) => void;
	setAutoRefresh: (enabled: boolean) => void;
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

export const useRouterStore = create<RouterStore>((set, get) => {
	function expireSession(error: RouterErrorPayload): void {
		++sessionEpoch;
		++refreshSeq;
		set({
			connection: { status: "error", error },
			dashboard: null,
			isRefreshing: false,
			refreshError: null,
		});
	}

	async function runSessionMutation(
		mutationFn: () => Promise<void>,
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

		if (epoch === sessionEpoch) {
			await get().refreshDashboard();
		}

		return null;
	}

	async function runConnect(connectFn: () => Promise<RouterInfo>): Promise<void> {
		const epoch = ++sessionEpoch;
		++refreshSeq;

		set({
			connection: { status: "connecting" },
			refreshError: null,
		});

		let info: RouterInfo;
		try {
			info = await connectFn();
		} catch (err: unknown) {
			if (epoch !== sessionEpoch) {
				return;
			}
			set({
				connection: { status: "error", error: parseRouterError(err).toPayload() },
				dashboard: null,
				isRefreshing: false,
				refreshError: null,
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
				isRefreshing: false,
				refreshError: null,
			});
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
		connection: { status: "idle" },
		dashboard: null,
		savedProfile: null,
		savedProfileLoaded: false,
		activeView: "overview",
		deviceBandFilter: "all",
		isRefreshing: false,
		autoRefresh: true,
		refreshError: null,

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
			++sessionEpoch;
			++refreshSeq;

			set({
				connection: { status: "idle" },
				dashboard: null,
				activeView: "overview",
				deviceBandFilter: "all",
				isRefreshing: false,
				refreshError: null,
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
					isRefreshing: false,
					refreshError: null,
				});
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

		updateWifiNetwork: (payload) => runSessionMutation(() => updateWifiNetworkApi(payload)),

		saveParentalControl: (payload) => runSessionMutation(() => saveParentalControlApi(payload)),

		deleteParentalControl: (id) => runSessionMutation(() => deleteParentalControlApi(id)),

		rebootRouter: async () => {
			try {
				await rebootRouterApi();
			} catch (err: unknown) {
				return parseRouterError(err).toPayload();
			}

			++sessionEpoch;
			++refreshSeq;

			set({
				connection: { status: "idle" },
				dashboard: null,
				activeView: "overview",
				deviceBandFilter: "all",
				isRefreshing: false,
				refreshError: null,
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

		clearError: () => {
			if (get().connection.status === "error") {
				set({ connection: { status: "idle" }, refreshError: null });
				return;
			}
			set({ refreshError: null });
		},
	};
});
