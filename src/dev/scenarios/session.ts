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
import { DEFAULT_ZTE_LUA_CAPABILITIES } from "@/lib/router-capabilities";
import type { RouterStoreState } from "@/stores/router-store";
import type {
	AppUpdateStatus,
	NotificationStatus,
	RouterCapabilities,
	RouterErrorPayload,
	RouterInfo,
	SavedProfile,
	SavedProfilesStore,
} from "@/types/router";

export type DevRouterPresetId = "pldtF670l" | "genericF6600p" | "restrictedIsp";

export interface DevRouterPreset {
	readonly id: DevRouterPresetId;
	readonly label: string;
	readonly shortLabel: string;
	readonly defaultUsername: string;
	readonly defaultLoginPath: string | null;
	readonly info: RouterInfo;
}

export type ConnectErrorPresetId =
	| "invalidCredentials"
	| "sessionLocked"
	| "unreachable"
	| "invalidGateway"
	| "keychainError"
	| "unsupportedRouter";

export type NotificationPresetId = "granted" | "denied" | "prompt" | "unsupported";
export type UpdaterPresetId = "unconfigured" | "upToDate" | "available" | "checking" | "error";

export const FULL_ZTE_LUA_CAPABILITIES: Readonly<RouterCapabilities> = {
	...DEFAULT_ZTE_LUA_CAPABILITIES,
};

export const RESTRICTED_ISP_CAPABILITIES: Readonly<RouterCapabilities> = {
	adapterId: "zte_lua_v9",
	adapterLabel: "ZTE Lua/XML (V9+)",
	ponOptical: false,
	dhcpStaticLeases: false,
	wifiNetworks: true,
	wifiRadioAdvanced: true,
	wifiManualRf: false,
	wifiNearbyScan: true,
	wlanMacFilter: true,
	scheduledBlocking: true,
	portForwarding: false,
	urlFilter: false,
	routerSecurity: false,
	ddns: false,
	routerDiagnostics: false,
	routerLogs: false,
	adminPasswordChange: true,
	reboot: false,
};

export const DEV_ROUTER_PRESETS: Readonly<Record<DevRouterPresetId, DevRouterPreset>> = {
	pldtF670l: {
		id: "pldtF670l",
		label: "PLDT ZTE F670L",
		shortLabel: "PLDT F670L",
		defaultUsername: "adminpldt",
		defaultLoginPath: "/PLDTadminLogin",
		info: {
			model: "F670L",
			gatewayUrl: "https://192.168.1.1",
			firmwareVersion: "V9.0.10P1N1",
			hardwareVersion: "V9.0",
			serialNumber: "ZTEGC0001234",
			capabilities: { ...FULL_ZTE_LUA_CAPABILITIES },
		},
	},
	genericF6600p: {
		id: "genericF6600p",
		label: "Generic ZTE F6600P",
		shortLabel: "Generic F6600P",
		defaultUsername: "telecomadmin",
		defaultLoginPath: null,
		info: {
			model: "F6600P",
			gatewayUrl: "https://192.168.1.1",
			firmwareVersion: "V9.1.0P2N3",
			hardwareVersion: "V9.1",
			serialNumber: "ZTEGC0006600",
			capabilities: { ...FULL_ZTE_LUA_CAPABILITIES },
		},
	},
	restrictedIsp: {
		id: "restrictedIsp",
		label: "Restricted ISP Firmware",
		shortLabel: "Restricted ISP",
		defaultUsername: "admin",
		defaultLoginPath: null,
		info: {
			model: "F670L (ISP-Locked)",
			gatewayUrl: "https://192.168.1.1",
			firmwareVersion: "V9.0.10P1N1-ISP",
			hardwareVersion: "V9.0",
			serialNumber: "ZTEGC0009099",
			capabilities: { ...RESTRICTED_ISP_CAPABILITIES },
		},
	},
};

export function getDevRouterPreset(preset: DevRouterPresetId): DevRouterPreset {
	return DEV_ROUTER_PRESETS[preset];
}

export function cloneDevRouterInfo(preset: DevRouterPresetId, gatewayUrl?: string): RouterInfo {
	const base = DEV_ROUTER_PRESETS[preset].info;
	return {
		...base,
		gatewayUrl: gatewayUrl ?? base.gatewayUrl,
		capabilities: base.capabilities ? { ...base.capabilities } : { ...FULL_ZTE_LUA_CAPABILITIES },
	};
}

export function countEnabledCapabilities(capabilities: RouterCapabilities): {
	enabled: number;
	total: number;
} {
	const flags: readonly boolean[] = [
		capabilities.ponOptical,
		capabilities.dhcpStaticLeases,
		capabilities.wifiNetworks,
		capabilities.wifiRadioAdvanced,
		capabilities.wifiManualRf,
		capabilities.wifiNearbyScan,
		capabilities.wlanMacFilter,
		capabilities.scheduledBlocking,
		capabilities.portForwarding,
		capabilities.urlFilter,
		capabilities.routerSecurity,
		capabilities.ddns,
		capabilities.routerDiagnostics,
		capabilities.routerLogs,
		capabilities.adminPasswordChange,
		capabilities.reboot,
	];
	return {
		enabled: flags.filter(Boolean).length,
		total: flags.length,
	};
}

export const DEV_ROUTER_INFO: RouterInfo = DEV_ROUTER_PRESETS.pldtF670l.info;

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
			loginPath: "/PLDTadminLogin",
			adapterId: "zte_lua_v9",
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
			loginPath: "/PLDTadminLogin",
			adapterId: "zte_lua_v9",
		},
		{
			id: "sim-profile-2",
			name: "Studio F6600P Gateway",
			gatewayUrl: "https://192.168.2.1",
			username: "telecomadmin",
			hasSavedPassword: true,
			lastConnectedAt: 1_739_910_000,
			loginPath: null,
			adapterId: "zte_lua_v9",
		},
		{
			id: "sim-profile-3",
			name: "Workshop Router",
			gatewayUrl: "https://10.0.0.1",
			username: "user",
			hasSavedPassword: false,
			lastConnectedAt: null,
			loginPath: "/fh",
			adapterId: "zte_lua_v9",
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
		loginPath: active.loginPath ?? null,
		adapterId: active.adapterId ?? null,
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
	unsupportedRouter: {
		code: "unsupportedRouter",
		message:
			"Unsupported router model or firmware: Simulated gateway at https://192.168.1.1 does not match a supported GPON adapter.",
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

export function buildRouterCapabilitySlices(
	capabilities: RouterCapabilities,
): Partial<RouterStoreState> {
	const { portForwardingRules, portForwardingStatus } = buildAccessControlPreset("default");

	return {
		portForwardingRules: capabilities.portForwarding ? portForwardingRules : [],
		portForwardingStatus: capabilities.portForwarding ? portForwardingStatus : "unsupported",
		portForwardingError: null,
		dhcpState: capabilities.dhcpStaticLeases ? structuredClone(DEFAULT_SIM_DHCP_STATE) : null,
		dhcpStatus: capabilities.dhcpStaticLeases ? "ready" : "unsupported",
		isRefreshingDhcp: false,
		dhcpError: null,
		wifiRfConfigs: capabilities.wifiManualRf
			? DEFAULT_SIM_WIFI_RF_CONFIGS.map((r) => ({
					...r,
					availableChannels: [...r.availableChannels],
				}))
			: [],
		wifiRfStatus: capabilities.wifiManualRf ? "ready" : "unsupported",
		isRefreshingWifiRf: false,
		wifiRfError: null,
		securityState: capabilities.routerSecurity ? structuredClone(DEFAULT_SIM_SECURITY_STATE) : null,
		securityStatus: capabilities.routerSecurity ? "ready" : "unsupported",
		isRefreshingSecurity: false,
		securityError: null,
		urlFilterState: capabilities.urlFilter ? structuredClone(DEFAULT_SIM_URL_FILTER_STATE) : null,
		urlFilterStatus: capabilities.urlFilter ? "ready" : "unsupported",
		isRefreshingUrlFilter: false,
		urlFilterError: null,
		routerLogs: capabilities.routerLogs ? structuredClone(DEFAULT_SIM_ROUTER_LOGS) : null,
		routerLogsStatus: capabilities.routerLogs ? "ready" : "unsupported",
		isRefreshingRouterLogs: false,
		routerLogsError: null,
		routerDiagnosticResult: null,
		isRunningRouterDiagnostic: false,
		routerDiagnosticError: null,
		routerDiagnosticUnsupported: !capabilities.routerDiagnostics,
		ddnsConfig: capabilities.ddns ? structuredClone(DEFAULT_SIM_DDNS_CONFIG) : null,
		ddnsStatus: capabilities.ddns ? "ready" : "unsupported",
		isRefreshingDdns: false,
		ddnsError: null,
		ponOpticalInfo: capabilities.ponOptical ? { ...DEFAULT_SIM_PON_OPTICAL } : null,
		ponOpticalStatus: capabilities.ponOptical ? "ready" : "unsupported",
		isRefreshingPonOptical: false,
		ponOpticalError: null,
	};
}

export function buildDemoSessionSlice(
	now: number = Date.now(),
	routerPreset: DevRouterPresetId = "pldtF670l",
): Partial<RouterStoreState> {
	const info = cloneDevRouterInfo(routerPreset);
	const capabilities = info.capabilities ?? FULL_ZTE_LUA_CAPABILITIES;
	const devices = getDevicesForPreset("typical");
	const { wifi, wifiAdvanced } = buildWifiPreset("default");
	const { wlanMacFilter, parentalControls } = buildAccessControlPreset("default");
	const { history, cpu, mem, telemetry } = buildTelemetryHistoryPreset("healthy", now);

	return {
		connection: { status: "connected", info: cloneDevRouterInfo(routerPreset) },
		dashboard: {
			info,
			status: buildRouterStatus(devices, { cpuUsagePercent: cpu, memoryUsagePercent: mem }),
			devices,
			wifi,
			parentalControls,
		},
		wlanMacFilter,
		wifiAdvanced,
		wifiAdvancedLoading: false,
		...buildRouterCapabilitySlices(capabilities),
		networkTelemetry: telemetry,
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
