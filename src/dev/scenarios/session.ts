import { buildRouterStatus, getDevicesForPreset } from "@/dev/scenarios/devices";
import { DEFAULT_SIM_ROUTER_LOGS } from "@/dev/scenarios/diagnostics";
import { createSampleDeviceEvents } from "@/dev/scenarios/events";
import {
	buildAccessControlPreset,
	buildWifiPreset,
	DEFAULT_SIM_DDNS_CONFIG,
	DEFAULT_SIM_DHCP_STATE,
	DEFAULT_SIM_PON_OPTICAL,
	DEFAULT_SIM_SECURITY_STATE,
	DEFAULT_SIM_URL_FILTER_STATE,
	DEFAULT_SIM_WIFI_RF_CONFIGS,
	SIM_NEARBY_5G,
} from "@/dev/scenarios/network";
import { buildTelemetryHistoryPreset } from "@/dev/scenarios/telemetry";
import type { RouterStoreState } from "@/stores/router-store";
import type {
	AppUpdateStatus,
	NotificationStatus,
	RouterErrorPayload,
	RouterInfo,
	SavedProfile,
	SavedProfilesStore,
} from "@/types/router";

export type ConnectErrorPresetId =
	| "invalidCredentials"
	| "sessionLocked"
	| "unreachable"
	| "invalidGateway"
	| "keychainError";

export type NotificationPresetId = "granted" | "denied" | "prompt" | "unsupported";
export type UpdaterPresetId = "unconfigured" | "upToDate" | "available" | "checking" | "error";

export const DEV_ROUTER_INFO: RouterInfo = {
	model: "ZTE F670L",
	gatewayUrl: "https://192.168.1.1",
	firmwareVersion: "V9.0.10P1N1",
	hardwareVersion: "V9.0",
	serialNumber: "ZTEGC0001234",
};

export const DEV_SINGLE_PROFILES: SavedProfilesStore = {
	activeProfileId: "sim-profile-1",
	profiles: [
		{
			id: "sim-profile-1",
			name: "Main Fiber Gateway",
			gatewayUrl: "https://192.168.1.1",
			username: "adminpldt",
			hasSavedPassword: true,
			lastConnectedAt: 1_740_000_000,
		},
	],
};

export const DEV_MULTI_PROFILES: SavedProfilesStore = {
	activeProfileId: "sim-profile-1",
	profiles: [
		{
			id: "sim-profile-1",
			name: "Main Fiber Gateway",
			gatewayUrl: "https://192.168.1.1",
			username: "adminpldt",
			hasSavedPassword: true,
			lastConnectedAt: 1_740_000_000,
		},
		{
			id: "sim-profile-2",
			name: "Studio Access Point",
			gatewayUrl: "https://192.168.2.1",
			username: "admin",
			hasSavedPassword: true,
			lastConnectedAt: 1_739_910_000,
		},
		{
			id: "sim-profile-3",
			name: "Workshop Router",
			gatewayUrl: "https://10.0.0.1",
			username: "user",
			hasSavedPassword: false,
			lastConnectedAt: null,
		},
	],
};

export function toLegacyProfile(store: SavedProfilesStore): SavedProfile | null {
	const active =
		store.profiles.find((p) => p.id === store.activeProfileId) ?? store.profiles[0] ?? null;
	if (!active) return null;
	return {
		gatewayUrl: active.gatewayUrl,
		username: active.username,
		hasSavedPassword: active.hasSavedPassword,
	};
}

export const CONNECT_ERROR_PRESETS: Readonly<Record<ConnectErrorPresetId, RouterErrorPayload>> = {
	invalidCredentials: {
		code: "invalidCredentials",
		message: "Simulated: router rejected the supplied credentials.",
	},
	sessionLocked: {
		code: "sessionLocked",
		message: "Simulated: another administrator session is currently active.",
	},
	unreachable: {
		code: "unreachable",
		message: "Simulated: unable to reach https://192.168.1.1 on the local network.",
	},
	invalidGateway: {
		code: "invalidGateway",
		message: "Simulated: only local RFC1918 IPv4 gateway addresses are permitted.",
	},
	keychainError: {
		code: "keychainError",
		message: "Simulated: OS credential vault locked or unavailable.",
	},
};

export const NOTIFICATION_STATUS_PRESETS: Readonly<
	Record<NotificationPresetId, NotificationStatus>
> = {
	granted: { supported: true, permission: "granted" },
	denied: { supported: true, permission: "denied" },
	prompt: { supported: true, permission: "prompt" },
	unsupported: { supported: false, permission: "denied" },
};

export const UPDATER_STATUS_PRESETS: Readonly<
	Record<Exclude<UpdaterPresetId, "checking" | "error">, AppUpdateStatus>
> = {
	unconfigured: {
		configured: false,
		updateAvailable: false,
		currentVersion: "1.0.0",
		latestVersion: null,
		releaseNotes: null,
		pubDate: null,
		message: "Signed updater key is not configured in this development build.",
	},
	upToDate: {
		configured: true,
		updateAvailable: false,
		currentVersion: "1.0.0",
		latestVersion: "1.0.0",
		releaseNotes: null,
		pubDate: "2026-03-01T00:00:00Z",
		message: "You are running the latest version of ZedDeck.",
	},
	available: {
		configured: true,
		updateAvailable: true,
		currentVersion: "1.0.0",
		latestVersion: "1.1.0",
		pubDate: "2026-04-12T08:00:00Z",
		message: "ZedDeck v1.1.0 is available to download.",
		releaseNotes: [
			"## Highlights in v1.1.0",
			"- Added live WAN/LAN throughput sparklines on Overview.",
			"- Added Wi-Fi sleep schedule and Band Steering RSSI tuning.",
			"- Improved multi-router saved profile switcher and Wake-on-LAN feedback.",
			"- Verified minisign signature before installing desktop bundles.",
		].join("\n"),
	},
};

export function buildDemoSessionSlice(now: number = Date.now()): Partial<RouterStoreState> {
	const devices = getDevicesForPreset("typical");
	const { wifi, wifiAdvanced } = buildWifiPreset("default");
	const { wlanMacFilter, parentalControls, portForwardingRules, portForwardingStatus } =
		buildAccessControlPreset("default");
	const { history, cpu, mem, telemetry } = buildTelemetryHistoryPreset("healthy", now);

	return {
		connection: { status: "connected", info: { ...DEV_ROUTER_INFO } },
		dashboard: {
			info: { ...DEV_ROUTER_INFO },
			status: buildRouterStatus(devices, { cpuUsagePercent: cpu, memoryUsagePercent: mem }),
			devices,
			wifi,
			parentalControls,
		},
		wlanMacFilter,
		portForwardingRules,
		portForwardingStatus,
		portForwardingError: null,
		wifiAdvanced,
		wifiAdvancedLoading: false,
		dhcpState: structuredClone(DEFAULT_SIM_DHCP_STATE),
		dhcpStatus: "ready",
		isRefreshingDhcp: false,
		dhcpError: null,
		wifiRfConfigs: DEFAULT_SIM_WIFI_RF_CONFIGS.map((r) => ({
			...r,
			availableChannels: [...r.availableChannels],
		})),
		wifiRfStatus: "ready",
		isRefreshingWifiRf: false,
		wifiRfError: null,
		securityState: structuredClone(DEFAULT_SIM_SECURITY_STATE),
		securityStatus: "ready",
		isRefreshingSecurity: false,
		securityError: null,
		urlFilterState: structuredClone(DEFAULT_SIM_URL_FILTER_STATE),
		urlFilterStatus: "ready",
		isRefreshingUrlFilter: false,
		urlFilterError: null,
		routerLogs: structuredClone(DEFAULT_SIM_ROUTER_LOGS),
		routerLogsStatus: "ready",
		isRefreshingRouterLogs: false,
		routerLogsError: null,
		routerDiagnosticResult: null,
		isRunningRouterDiagnostic: false,
		routerDiagnosticError: null,
		routerDiagnosticUnsupported: false,
		ddnsConfig: structuredClone(DEFAULT_SIM_DDNS_CONFIG),
		ddnsStatus: "ready",
		isRefreshingDdns: false,
		ddnsError: null,
		networkTelemetry: telemetry,
		ponOpticalInfo: { ...DEFAULT_SIM_PON_OPTICAL },
		ponOpticalStatus: "ready",
		isRefreshingPonOptical: false,
		ponOpticalError: null,
		telemetryHistory: history,
		deviceEvents: createSampleDeviceEvents(now),
		nearbyNetworks: SIM_NEARBY_5G.map((n) => ({ ...n })),
		nearbyScanBand: "5G",
		isScanningNearby: false,
		nearbyScanError: null,
		savedProfiles: {
			activeProfileId: DEV_MULTI_PROFILES.activeProfileId,
			profiles: DEV_MULTI_PROFILES.profiles.map((p) => ({ ...p })),
		},
		savedProfile: toLegacyProfile(DEV_MULTI_PROFILES),
		savedProfileLoaded: true,
		savedProfilesLoaded: true,
		isRefreshing: false,
		refreshError: null,
		wanAlert: null,
		recentUnknownDevices: [],
		notificationStatus: { ...NOTIFICATION_STATUS_PRESETS.granted },
		appUpdateStatus: { ...UPDATER_STATUS_PRESETS.upToDate },
		isCheckingUpdates: false,
		isInstallingUpdate: false,
		updateError: null,
		diagnosticResult: null,
		isRunningDiagnostic: false,
		diagnosticError: null,
	};
}
