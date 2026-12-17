import { create } from "zustand";

import {
	clearKnownMacs,
	requestNotificationPermission,
	sendDesktopNotification,
	writeKnownMacs,
} from "@/lib/unknown-device-alerts";
import {
	appendDeviceEvents,
	clearDeviceEvents,
	diffConnectedDevices,
	isValidPollingIntervalMs,
	readDeviceEvents,
	writeDeviceEvents,
	type DeviceActivityEvent,
	type LocalBackupPreferences,
	type PollingIntervalMs,
} from "@/lib/device-events";
import { normalizeMac, refreshDeviceLabels } from "@/lib/device-labels";
import { getScopedStorageItem, setScopedStorageItem } from "@/lib/storage-scope";
import {
	checkForAppUpdate as checkForAppUpdateApi,
	changeAdminPassword as changeAdminPasswordApi,
	clearSavedProfile,
	connectRouter,
	connectSavedProfile as connectSavedProfileApi,
	connectSavedRouter,
	deleteDhcpStaticLease as deleteDhcpStaticLeaseApi,
	deleteParentalControl as deleteParentalControlApi,
	deletePortForwardingRule as deletePortForwardingRuleApi,
	deleteRouterProfile as deleteRouterProfileApi,
	deleteUrlFilterRule as deleteUrlFilterRuleApi,
	deleteWlanMacFilterRule as deleteWlanMacFilterRuleApi,
	disconnectRouter,
	fetchDashboardState,
	getAutostartEnabled as getAutostartEnabledApi,
	getDdnsConfig,
	getDhcpState,
	getNativeNotificationStatus as getNativeNotificationStatusApi,
	getNetworkTelemetry,
	getPonOpticalInfo,
	getPortForwardingRules,
	getRouterLogs,
	getRouterSecurityState,
	getSavedProfile,
	getSavedProfiles,
	getUrlFilterState,
	getWifiAdvancedSettings,
	getWifiRfConfigs,
	getWlanMacFilterState,
	installAppUpdate as installAppUpdateApi,
	parseRouterError,
	rebootRouter as rebootRouterApi,
	runLocalDiagnostic as runLocalDiagnosticApi,
	runRouterDiagnostic as runRouterDiagnosticApi,
	saveDhcpStaticLease as saveDhcpStaticLeaseApi,
	saveParentalControl as saveParentalControlApi,
	savePortForwardingRule as savePortForwardingRuleApi,
	saveRouterProfile as saveRouterProfileApi,
	saveUrlFilterRule as saveUrlFilterRuleApi,
	saveWlanMacFilterRule as saveWlanMacFilterRuleApi,
	scanSurroundingWifi as scanSurroundingWifiApi,
	sendWakeOnLan as sendWakeOnLanApi,
	setAutostartEnabled as setAutostartEnabledApi,
	setBandSteeringEnabled as setBandSteeringEnabledApi,
	setIsolateAllSsid as setIsolateAllSsidApi,
	setMinimizeToTray as setMinimizeToTrayApi,
	setUrlFilterPolicy as setUrlFilterPolicyApi,
	setWifiRadioEnabled as setWifiRadioEnabledApi,
	setWifiRadioSchedule as setWifiRadioScheduleApi,
	setWlanMacFilterPolicy as setWlanMacFilterPolicyApi,
	setWpsEnabled as setWpsEnabledApi,
	triggerChannelRefresh as triggerChannelRefreshApi,
	updateBandSteeringConfig as updateBandSteeringConfigApi,
	updateDdnsConfig as updateDdnsConfigApi,
	updateDmzConfig as updateDmzConfigApi,
	updateFirewallConfig as updateFirewallConfigApi,
	updateUpnpConfig as updateUpnpConfigApi,
	updateWifiNetwork as updateWifiNetworkApi,
	updateWifiRfConfig as updateWifiRfConfigApi,
} from "@/lib/tauri-api";
import {
	createTelemetryHistory,
	pushTelemetrySample,
	type TelemetryHistory,
} from "@/lib/telemetry-history";
import type {
	AdminPasswordPayload,
	AppUpdateStatus,
	BandSteeringConfig,
	ConnectedDevice,
	ConnectionState,
	ConnectRouterPayload,
	DashboardState,
	DdnsConfig,
	DdnsUpdatePayload,
	DeviceInterface,
	DhcpState,
	DhcpStaticLeasePayload,
	DiagnosticRequest,
	DiagnosticResult,
	DmzPayload,
	FirewallConfigPayload,
	NearbyWifiNetwork,
	NetworkTelemetry,
	NotificationStatus,
	ParentalControlPayload,
	PonOpticalInfo,
	PortForwardingPayload,
	PortForwardingRule,
	RouterDiagnosticRequest,
	RouterDiagnosticResult,
	RouterErrorPayload,
	RouterInfo,
	RouterLogState,
	RouterSecurityState,
	SavedProfile,
	SavedProfilesStore,
	SaveRouterProfilePayload,
	UpnpConfigPayload,
	UrlFilterPolicyPayload,
	UrlFilterRulePayload,
	UrlFilterState,
	WakeOnLanResult,
	WifiAdvancedSettings,
	WifiBand,
	WifiRadioRfConfig,
	WifiRadioRfPayload,
	WifiRadioSchedule,
	WifiUpdatePayload,
	WlanMacFilterMode,
	WlanMacFilterRulePayload,
	WlanMacFilterState,
} from "@/types/router";

export type NavView = "overview" | "devices" | "wifi" | "parental" | "system";
export type DeviceBandFilter = "all" | DeviceInterface;
export type FeatureLoadStatus = "idle" | "loading" | "ready" | "unsupported" | "error";
export type PortForwardingStatus = FeatureLoadStatus;
export type PonOpticalStatus = FeatureLoadStatus;

export interface RefreshFeatureOptions {
	readonly force?: boolean;
	readonly silent?: boolean;
}

export type RefreshPonOpticalOptions = RefreshFeatureOptions;

export interface WanAlertBanner {
	readonly status: "offline" | "restored";
	readonly wanName: string;
	readonly timestamp: number;
}

export interface RefreshDashboardOptions {
	readonly force?: boolean;
}

const DEFAULT_POLLING_INTERVAL_MS: PollingIntervalMs = 15_000;
export const REFRESH_THROTTLE_MS = 1_500;
const MAX_RECENT_UNKNOWN_DEVICES = 50;

/**
 * Non-sensitive desktop preference storage keys (scoped via `storage-scope.ts`:
 * `localStorage` in live mode, ephemeral in-memory map in demo mode).
 * Never persists passwords, tokens, or router credentials.
 */
export const PREF_MINIMIZE_TO_TRAY_KEY = "zeddeck.pref.minimizeToTray.v1";
export const PREF_UNKNOWN_DEVICE_ALERTS_KEY = "zeddeck.pref.unknownDeviceAlerts.v1";
export const PREF_POLLING_INTERVAL_MS_KEY = "zeddeck.pref.pollingIntervalMs.v1";
export const PREF_WAN_ALERTS_KEY = "zeddeck.pref.wanAlerts.v1";
export const PREF_AUTO_CHECK_UPDATES_KEY = "zeddeck.pref.autoCheckUpdates.v1";

function readBooleanPref(key: string, fallback: boolean): boolean {
	const raw = getScopedStorageItem(key);
	if (raw === "true") {
		return true;
	}
	if (raw === "false") {
		return false;
	}
	return fallback;
}

function writeBooleanPref(key: string, value: boolean): void {
	setScopedStorageItem(key, value ? "true" : "false");
}

function readPollingIntervalPref(): PollingIntervalMs {
	const raw = getScopedStorageItem(PREF_POLLING_INTERVAL_MS_KEY);
	if (!raw) {
		return DEFAULT_POLLING_INTERVAL_MS;
	}
	const parsed = Number(raw);
	return isValidPollingIntervalMs(parsed) ? parsed : DEFAULT_POLLING_INTERVAL_MS;
}

function writePollingIntervalPref(value: PollingIntervalMs): void {
	setScopedStorageItem(PREF_POLLING_INTERVAL_MS_KEY, String(value));
}

function toLegacySavedProfile(store: SavedProfilesStore): SavedProfile | null {
	if (store.profiles.length === 0) {
		return null;
	}
	const active =
		(store.activeProfileId
			? store.profiles.find((p) => p.id === store.activeProfileId)
			: undefined) ?? store.profiles[0];
	return active
		? {
				gatewayUrl: active.gatewayUrl,
				username: active.username,
				hasSavedPassword: active.hasSavedPassword,
			}
		: null;
}

function fromLegacySavedProfile(profile: SavedProfile | null): SavedProfilesStore {
	if (!profile) {
		return { activeProfileId: null, profiles: [] };
	}
	const id = `legacy-${profile.gatewayUrl}-${profile.username}`;
	return {
		activeProfileId: id,
		profiles: [
			{
				id,
				name: profile.gatewayUrl.replace(/^https?:\/\//i, ""),
				gatewayUrl: profile.gatewayUrl,
				username: profile.username,
				hasSavedPassword: profile.hasSavedPassword,
				lastConnectedAt: null,
			},
		],
	};
}

function extractWifiDevices(devices: readonly ConnectedDevice[]): readonly ConnectedDevice[] {
	return devices.filter((device) => device.interface !== "lan");
}

function isSamePonOpticalInfo(prev: PonOpticalInfo | null, next: PonOpticalInfo): boolean {
	if (prev === null) {
		return false;
	}
	return (
		prev.rxPowerDbm === next.rxPowerDbm &&
		prev.txPowerDbm === next.txPowerDbm &&
		prev.temperatureC === next.temperatureC &&
		prev.voltageMv === next.voltageMv &&
		prev.biasCurrentMa === next.biasCurrentMa &&
		prev.losActive === next.losActive &&
		prev.onuId === next.onuId &&
		prev.regStatusCode === next.regStatusCode &&
		prev.ponUptimeSeconds === next.ponUptimeSeconds
	);
}

function evaluateWanOnlineState(telemetry: NetworkTelemetry): {
	online: boolean | null;
	wanName: string;
} {
	if (telemetry.wanConnections.length === 0) {
		return { online: null, wanName: "WAN" };
	}
	const online = telemetry.wanConnections.some(
		(conn) => conn.status.trim().toLowerCase() === "connected",
	);
	const wanName = telemetry.wanConnections[0]?.name.trim() || "WAN";
	return { online, wanName };
}

export interface RouterStoreState {
	connection: ConnectionState;
	dashboard: DashboardState | null;
	wlanMacFilter: WlanMacFilterState | null;
	portForwardingRules: PortForwardingRule[];
	portForwardingStatus: PortForwardingStatus;
	isRefreshingPortForwarding: boolean;
	portForwardingError: RouterErrorPayload | null;
	dhcpState: DhcpState | null;
	dhcpStatus: FeatureLoadStatus;
	isRefreshingDhcp: boolean;
	dhcpError: RouterErrorPayload | null;
	wifiRfConfigs: WifiRadioRfConfig[];
	wifiRfStatus: FeatureLoadStatus;
	isRefreshingWifiRf: boolean;
	wifiRfError: RouterErrorPayload | null;
	securityState: RouterSecurityState | null;
	securityStatus: FeatureLoadStatus;
	isRefreshingSecurity: boolean;
	securityError: RouterErrorPayload | null;
	urlFilterState: UrlFilterState | null;
	urlFilterStatus: FeatureLoadStatus;
	isRefreshingUrlFilter: boolean;
	urlFilterError: RouterErrorPayload | null;
	routerLogs: RouterLogState | null;
	routerLogsStatus: FeatureLoadStatus;
	isRefreshingRouterLogs: boolean;
	routerLogsError: RouterErrorPayload | null;
	routerDiagnosticResult: RouterDiagnosticResult | null;
	isRunningRouterDiagnostic: boolean;
	routerDiagnosticError: RouterErrorPayload | null;
	routerDiagnosticUnsupported: boolean;
	ddnsConfig: DdnsConfig | null;
	ddnsStatus: FeatureLoadStatus;
	isRefreshingDdns: boolean;
	ddnsError: RouterErrorPayload | null;
	wifiAdvanced: WifiAdvancedSettings | null;
	wifiAdvancedLoading: boolean;
	networkTelemetry: NetworkTelemetry | null;
	ponOpticalInfo: PonOpticalInfo | null;
	ponOpticalStatus: PonOpticalStatus;
	isRefreshingPonOptical: boolean;
	ponOpticalError: string | null;
	telemetryHistory: TelemetryHistory;
	deviceEvents: DeviceActivityEvent[];
	nearbyNetworks: NearbyWifiNetwork[];
	nearbyScanBand: WifiBand | null;
	isScanningNearby: boolean;
	nearbyScanError: RouterErrorPayload | null;
	savedProfile: SavedProfile | null;
	savedProfileLoaded: boolean;
	savedProfiles: SavedProfilesStore;
	savedProfilesLoaded: boolean;
	activeView: NavView;
	deviceBandFilter: DeviceBandFilter;
	isRefreshing: boolean;
	autoRefresh: boolean;
	pollingIntervalMs: PollingIntervalMs;
	refreshError: RouterErrorPayload | null;
	minimizeToTray: boolean;
	unknownDeviceAlerts: boolean;
	wanAlertsEnabled: boolean;
	wanAlert: WanAlertBanner | null;
	autoCheckUpdates: boolean;
	autostartEnabled: boolean;
	notificationStatus: NotificationStatus | null;
	appUpdateStatus: AppUpdateStatus | null;
	isCheckingUpdates: boolean;
	isInstallingUpdate: boolean;
	updateError: RouterErrorPayload | null;
	diagnosticResult: DiagnosticResult | null;
	isRunningDiagnostic: boolean;
	diagnosticError: RouterErrorPayload | null;
	recentUnknownDevices: ConnectedDevice[];
}

export interface RouterStoreActions {
	loadSavedProfile: () => Promise<void>;
	loadSavedProfiles: () => Promise<void>;
	saveRouterProfile: (payload: SaveRouterProfilePayload) => Promise<RouterErrorPayload | null>;
	deleteRouterProfile: (profileId: string) => Promise<RouterErrorPayload | null>;
	connect: (payload: ConnectRouterPayload) => Promise<void>;
	connectSaved: () => Promise<void>;
	connectSavedProfile: (profileId: string) => Promise<void>;
	disconnect: () => Promise<void>;
	refreshDashboard: (options?: RefreshDashboardOptions) => Promise<void>;
	refreshWlanMacFilter: () => Promise<RouterErrorPayload | null>;
	setWlanMacFilterPolicy: (
		ssidId: string,
		mode: WlanMacFilterMode,
	) => Promise<RouterErrorPayload | null>;
	saveWlanMacFilterRule: (payload: WlanMacFilterRulePayload) => Promise<RouterErrorPayload | null>;
	deleteWlanMacFilterRule: (id: string) => Promise<RouterErrorPayload | null>;
	refreshPortForwardingRules: (
		options?: RefreshFeatureOptions,
	) => Promise<RouterErrorPayload | null>;
	savePortForwardingRule: (payload: PortForwardingPayload) => Promise<RouterErrorPayload | null>;
	deletePortForwardingRule: (id: string) => Promise<RouterErrorPayload | null>;
	refreshDhcpState: (options?: RefreshFeatureOptions) => Promise<RouterErrorPayload | null>;
	saveDhcpStaticLease: (payload: DhcpStaticLeasePayload) => Promise<RouterErrorPayload | null>;
	deleteDhcpStaticLease: (id: string) => Promise<RouterErrorPayload | null>;
	refreshWifiRfConfigs: (options?: RefreshFeatureOptions) => Promise<RouterErrorPayload | null>;
	updateWifiRfConfig: (payload: WifiRadioRfPayload) => Promise<RouterErrorPayload | null>;
	refreshSecurityState: (options?: RefreshFeatureOptions) => Promise<RouterErrorPayload | null>;
	updateDmzConfig: (payload: DmzPayload) => Promise<RouterErrorPayload | null>;
	updateFirewallConfig: (payload: FirewallConfigPayload) => Promise<RouterErrorPayload | null>;
	updateUpnpConfig: (payload: UpnpConfigPayload) => Promise<RouterErrorPayload | null>;
	refreshUrlFilterState: (options?: RefreshFeatureOptions) => Promise<RouterErrorPayload | null>;
	setUrlFilterPolicy: (payload: UrlFilterPolicyPayload) => Promise<RouterErrorPayload | null>;
	saveUrlFilterRule: (payload: UrlFilterRulePayload) => Promise<RouterErrorPayload | null>;
	deleteUrlFilterRule: (id: string) => Promise<RouterErrorPayload | null>;
	refreshRouterLogs: (options?: RefreshFeatureOptions) => Promise<RouterErrorPayload | null>;
	runRouterDiagnostic: (request: RouterDiagnosticRequest) => Promise<RouterErrorPayload | null>;
	clearRouterDiagnosticResult: () => void;
	refreshDdnsConfig: (options?: RefreshFeatureOptions) => Promise<RouterErrorPayload | null>;
	updateDdnsConfig: (payload: DdnsUpdatePayload) => Promise<RouterErrorPayload | null>;
	updateWifiNetwork: (payload: WifiUpdatePayload) => Promise<RouterErrorPayload | null>;
	refreshWifiAdvanced: () => Promise<RouterErrorPayload | null>;
	setWifiRadioEnabled: (radioId: string, enabled: boolean) => Promise<RouterErrorPayload | null>;
	setWifiRadioSchedule: (schedule: WifiRadioSchedule) => Promise<RouterErrorPayload | null>;
	setBandSteeringEnabled: (enabled: boolean) => Promise<RouterErrorPayload | null>;
	updateBandSteeringConfig: (config: BandSteeringConfig) => Promise<RouterErrorPayload | null>;
	setIsolateAllSsid: (enabled: boolean) => Promise<RouterErrorPayload | null>;
	setWpsEnabled: (enabled: boolean) => Promise<RouterErrorPayload | null>;
	triggerChannelRefresh: () => Promise<RouterErrorPayload | null>;
	scanSurroundingWifi: (band: WifiBand) => Promise<RouterErrorPayload | null>;
	refreshNetworkTelemetry: () => Promise<RouterErrorPayload | null>;
	refreshPonOpticalInfo: (options?: RefreshPonOpticalOptions) => Promise<void>;
	changeAdminPassword: (payload: AdminPasswordPayload) => Promise<RouterErrorPayload | null>;
	saveParentalControl: (payload: ParentalControlPayload) => Promise<RouterErrorPayload | null>;
	deleteParentalControl: (id: string) => Promise<RouterErrorPayload | null>;
	sendWakeOnLan: (
		macAddress: string,
		broadcastIp?: string | null,
	) => Promise<{ result: WakeOnLanResult | null; error: RouterErrorPayload | null }>;
	runLocalDiagnostic: (request: DiagnosticRequest) => Promise<RouterErrorPayload | null>;
	clearDiagnosticResult: () => void;
	rebootRouter: () => Promise<RouterErrorPayload | null>;
	forgetSavedProfile: () => Promise<void>;
	setActiveView: (view: NavView) => void;
	setDeviceBandFilter: (filter: DeviceBandFilter) => void;
	openDevicesWithBand: (filter: DeviceBandFilter) => void;
	setAutoRefresh: (enabled: boolean) => void;
	setPollingIntervalMs: (intervalMs: PollingIntervalMs) => void;
	setMinimizeToTray: (enabled: boolean) => Promise<void>;
	setUnknownDeviceAlerts: (enabled: boolean) => Promise<void>;
	setWanAlertsEnabled: (enabled: boolean) => Promise<void>;
	dismissWanAlert: () => void;
	setAutoCheckUpdates: (enabled: boolean) => void;
	loadAutostartEnabled: () => Promise<void>;
	setAutostartEnabled: (enabled: boolean) => Promise<RouterErrorPayload | null>;
	loadNativeNotificationStatus: () => Promise<void>;
	checkForAppUpdate: () => Promise<RouterErrorPayload | null>;
	installAppUpdate: () => Promise<RouterErrorPayload | null>;
	applyLocalBackupPreferences: (preferences: LocalBackupPreferences) => Promise<void>;
	recordUnknownDevices: (devices: ConnectedDevice[]) => void;
	dismissUnknownDevices: () => void;
	resetKnownDevices: () => void;
	clearDeviceActivityEvents: () => void;
	rehydrateScopedState: () => void;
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
let portForwardingSeq = 0;
let dhcpSeq = 0;
let wifiRfSeq = 0;
let securitySeq = 0;
let urlFilterSeq = 0;
let routerLogsSeq = 0;
let routerDiagnosticSeq = 0;
let ddnsSeq = 0;
let wifiAdvancedSeq = 0;
let telemetrySeq = 0;
let ponOpticalSeq = 0;
let nearbyScanSeq = 0;
let diagnosticSeq = 0;
let updateCheckSeq = 0;

/**
 * Manual-refresh throttle state and per-session diff baselines.
 */
let lastRefreshStartedAt = 0;
let activeRefreshPromise: Promise<void> | null = null;
let activeWlanMacFilterPromise: Promise<RouterErrorPayload | null> | null = null;
let activeWifiAdvancedPromise: Promise<RouterErrorPayload | null> | null = null;
let activeTelemetryPromise: Promise<RouterErrorPayload | null> | null = null;
let lastPortForwardingRefreshStartedAt = 0;
let activePortForwardingPromise: Promise<RouterErrorPayload | null> | null = null;
let lastPonOpticalRefreshStartedAt = 0;
let activePonOpticalPromise: Promise<void> | null = null;
let lastDhcpRefreshStartedAt = 0;
let activeDhcpPromise: Promise<RouterErrorPayload | null> | null = null;
let lastWifiRfRefreshStartedAt = 0;
let activeWifiRfPromise: Promise<RouterErrorPayload | null> | null = null;
let lastSecurityRefreshStartedAt = 0;
let activeSecurityPromise: Promise<RouterErrorPayload | null> | null = null;
let lastUrlFilterRefreshStartedAt = 0;
let activeUrlFilterPromise: Promise<RouterErrorPayload | null> | null = null;
let lastRouterLogsRefreshStartedAt = 0;
let activeRouterLogsPromise: Promise<RouterErrorPayload | null> | null = null;
let lastDdnsRefreshStartedAt = 0;
let activeDdnsPromise: Promise<RouterErrorPayload | null> | null = null;
let prevSessionDevices: readonly ConnectedDevice[] | null = null;
let lastWanOnline: boolean | null = null;

function createEmptySessionSlice() {
	return {
		dashboard: null,
		wlanMacFilter: null,
		portForwardingRules: [] as PortForwardingRule[],
		portForwardingStatus: "idle" as PortForwardingStatus,
		isRefreshingPortForwarding: false,
		portForwardingError: null as RouterErrorPayload | null,
		dhcpState: null as DhcpState | null,
		dhcpStatus: "idle" as FeatureLoadStatus,
		isRefreshingDhcp: false,
		dhcpError: null as RouterErrorPayload | null,
		wifiRfConfigs: [] as WifiRadioRfConfig[],
		wifiRfStatus: "idle" as FeatureLoadStatus,
		isRefreshingWifiRf: false,
		wifiRfError: null as RouterErrorPayload | null,
		securityState: null as RouterSecurityState | null,
		securityStatus: "idle" as FeatureLoadStatus,
		isRefreshingSecurity: false,
		securityError: null as RouterErrorPayload | null,
		urlFilterState: null as UrlFilterState | null,
		urlFilterStatus: "idle" as FeatureLoadStatus,
		isRefreshingUrlFilter: false,
		urlFilterError: null as RouterErrorPayload | null,
		routerLogs: null as RouterLogState | null,
		routerLogsStatus: "idle" as FeatureLoadStatus,
		isRefreshingRouterLogs: false,
		routerLogsError: null as RouterErrorPayload | null,
		routerDiagnosticResult: null as RouterDiagnosticResult | null,
		isRunningRouterDiagnostic: false,
		routerDiagnosticError: null as RouterErrorPayload | null,
		routerDiagnosticUnsupported: false,
		ddnsConfig: null as DdnsConfig | null,
		ddnsStatus: "idle" as FeatureLoadStatus,
		isRefreshingDdns: false,
		ddnsError: null as RouterErrorPayload | null,
		wifiAdvanced: null,
		wifiAdvancedLoading: false,
		networkTelemetry: null,
		ponOpticalInfo: null as PonOpticalInfo | null,
		ponOpticalStatus: "idle" as PonOpticalStatus,
		isRefreshingPonOptical: false,
		ponOpticalError: null as string | null,
		telemetryHistory: createTelemetryHistory(),
		nearbyNetworks: [] as NearbyWifiNetwork[],
		nearbyScanBand: null,
		isScanningNearby: false,
		nearbyScanError: null,
		isRefreshing: false,
		refreshError: null,
		wanAlert: null,
		diagnosticResult: null,
		isRunningDiagnostic: false,
		diagnosticError: null,
		recentUnknownDevices: [] as ConnectedDevice[],
	};
}

function bumpAllSessionCounters(): void {
	++sessionEpoch;
	++refreshSeq;
	++wlanFilterSeq;
	++portForwardingSeq;
	++dhcpSeq;
	++wifiRfSeq;
	++securitySeq;
	++urlFilterSeq;
	++routerLogsSeq;
	++routerDiagnosticSeq;
	++ddnsSeq;
	++wifiAdvancedSeq;
	++telemetrySeq;
	++ponOpticalSeq;
	++nearbyScanSeq;
	++diagnosticSeq;
	lastRefreshStartedAt = 0;
	activeRefreshPromise = null;
	activeWlanMacFilterPromise = null;
	activeWifiAdvancedPromise = null;
	activeTelemetryPromise = null;
	lastPortForwardingRefreshStartedAt = 0;
	activePortForwardingPromise = null;
	lastPonOpticalRefreshStartedAt = 0;
	activePonOpticalPromise = null;
	lastDhcpRefreshStartedAt = 0;
	activeDhcpPromise = null;
	lastWifiRfRefreshStartedAt = 0;
	activeWifiRfPromise = null;
	lastSecurityRefreshStartedAt = 0;
	activeSecurityPromise = null;
	lastUrlFilterRefreshStartedAt = 0;
	activeUrlFilterPromise = null;
	lastRouterLogsRefreshStartedAt = 0;
	activeRouterLogsPromise = null;
	lastDdnsRefreshStartedAt = 0;
	activeDdnsPromise = null;
	prevSessionDevices = null;
	lastWanOnline = null;
}

export const useRouterStore = create<RouterStore>((set, get) => {
	function expireSession(error: RouterErrorPayload): void {
		bumpAllSessionCounters();
		set({
			...createEmptySessionSlice(),
			connection: { status: "error", error },
		});
	}

	function applyTelemetryUpdate(networkTelemetry: NetworkTelemetry): void {
		const now = Date.now();
		const { online, wanName } = evaluateWanOnlineState(networkTelemetry);
		let nextWanAlert: WanAlertBanner | null | undefined;

		if (online !== null) {
			if (lastWanOnline === null) {
				lastWanOnline = online;
			} else if (lastWanOnline && !online) {
				lastWanOnline = false;
				if (get().wanAlertsEnabled) {
					nextWanAlert = { status: "offline", wanName, timestamp: now };
					void sendDesktopNotification(
						"WAN internet disconnected",
						`${wanName} lost its internet connection.`,
						"zeddeck-wan-alert",
					);
				}
			} else if (!lastWanOnline && online) {
				lastWanOnline = true;
				if (get().wanAlertsEnabled) {
					nextWanAlert = { status: "restored", wanName, timestamp: now };
					void sendDesktopNotification(
						"WAN internet restored",
						`${wanName} is back online.`,
						"zeddeck-wan-alert",
					);
				}
			}
		}

		set((state) => ({
			networkTelemetry,
			telemetryHistory: pushTelemetrySample(state.telemetryHistory, {
				timestampMs: now,
				lanPorts: networkTelemetry.lanPorts,
			}),
			...(nextWanAlert !== undefined ? { wanAlert: nextWanAlert } : {}),
		}));
	}

	function applyDashboardTelemetryAndEvents(
		dashboard: DashboardState,
		options: { isInitialConnect: boolean },
	): void {
		const now = Date.now();
		let nextDeviceEvents: DeviceActivityEvent[] | undefined;

		if (options.isInitialConnect || prevSessionDevices === null) {
			prevSessionDevices = dashboard.devices;
		} else {
			const diffEvents = diffConnectedDevices(prevSessionDevices, dashboard.devices, now);
			prevSessionDevices = dashboard.devices;
			if (diffEvents.length > 0) {
				const merged = appendDeviceEvents(get().deviceEvents, diffEvents);
				writeDeviceEvents(merged);
				nextDeviceEvents = merged;
			}
		}

		set((state) => ({
			dashboard,
			connection: { status: "connected", info: dashboard.info },
			refreshError: null,
			telemetryHistory: pushTelemetrySample(state.telemetryHistory, {
				timestampMs: now,
				cpuUsagePercent: dashboard.status.cpuUsagePercent,
				memoryUsagePercent: dashboard.status.memoryUsagePercent,
				wifiDevices: extractWifiDevices(dashboard.devices),
			}),
			...(nextDeviceEvents !== undefined ? { deviceEvents: nextDeviceEvents } : {}),
		}));
	}

	async function fetchProfilesWithFallback(): Promise<{
		savedProfiles: SavedProfilesStore;
		savedProfile: SavedProfile | null;
	}> {
		try {
			const store = await getSavedProfiles();
			if (store && Array.isArray(store.profiles)) {
				return {
					savedProfiles: store,
					savedProfile: toLegacySavedProfile(store),
				};
			}
		} catch {
			// Fall back to legacy single-profile command if multi-profile IPC is unavailable in mocks.
		}

		const legacy = await getSavedProfile();
		return {
			savedProfiles: fromLegacySavedProfile(legacy),
			savedProfile: legacy,
		};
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
				applyTelemetryUpdate(networkTelemetry);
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
			...createEmptySessionSlice(),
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
				...createEmptySessionSlice(),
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
			fetchProfilesWithFallback(),
		]);

		if (profileResult.status === "fulfilled" && currentProfileSeq === profileSeq) {
			set({
				savedProfile: profileResult.value.savedProfile,
				savedProfileLoaded: true,
				savedProfiles: profileResult.value.savedProfiles,
				savedProfilesLoaded: true,
			});
		}

		if (epoch !== sessionEpoch) {
			return;
		}

		if (dashboardResult.status === "fulfilled") {
			applyDashboardTelemetryAndEvents(dashboardResult.value, { isInitialConnect: true });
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
		...createEmptySessionSlice(),
		connection: { status: "idle" },
		deviceEvents: readDeviceEvents(),
		savedProfile: null,
		savedProfileLoaded: false,
		savedProfiles: { activeProfileId: null, profiles: [] },
		savedProfilesLoaded: false,
		activeView: "overview",
		deviceBandFilter: "all",
		autoRefresh: true,
		pollingIntervalMs: readPollingIntervalPref(),
		minimizeToTray: readBooleanPref(PREF_MINIMIZE_TO_TRAY_KEY, false),
		unknownDeviceAlerts: readBooleanPref(PREF_UNKNOWN_DEVICE_ALERTS_KEY, false),
		wanAlertsEnabled: readBooleanPref(PREF_WAN_ALERTS_KEY, false),
		autoCheckUpdates: readBooleanPref(PREF_AUTO_CHECK_UPDATES_KEY, false),
		autostartEnabled: false,
		notificationStatus: null,
		appUpdateStatus: null,
		isCheckingUpdates: false,
		isInstallingUpdate: false,
		updateError: null,

		loadSavedProfile: async () => {
			const seq = ++profileSeq;
			try {
				const profile = await getSavedProfile();
				if (seq !== profileSeq) {
					return;
				}
				set({
					savedProfile: profile,
					savedProfileLoaded: true,
					savedProfiles: fromLegacySavedProfile(profile),
					savedProfilesLoaded: true,
				});
			} catch {
				if (seq !== profileSeq) {
					return;
				}
				set({
					savedProfile: null,
					savedProfileLoaded: true,
					savedProfiles: { activeProfileId: null, profiles: [] },
					savedProfilesLoaded: true,
				});
			}
		},

		loadSavedProfiles: async () => {
			const seq = ++profileSeq;
			try {
				const resolved = await fetchProfilesWithFallback();
				if (seq !== profileSeq) {
					return;
				}
				set({
					savedProfile: resolved.savedProfile,
					savedProfileLoaded: true,
					savedProfiles: resolved.savedProfiles,
					savedProfilesLoaded: true,
				});
			} catch {
				if (seq !== profileSeq) {
					return;
				}
				set({
					savedProfile: null,
					savedProfileLoaded: true,
					savedProfiles: { activeProfileId: null, profiles: [] },
					savedProfilesLoaded: true,
				});
			}
		},

		saveRouterProfile: async (payload) => {
			try {
				await saveRouterProfileApi(payload);
			} catch (err: unknown) {
				return parseRouterError(err).toPayload();
			}
			await get().loadSavedProfiles();
			return null;
		},

		deleteRouterProfile: async (profileId) => {
			try {
				await deleteRouterProfileApi(profileId);
			} catch (err: unknown) {
				return parseRouterError(err).toPayload();
			}
			await get().loadSavedProfiles();
			return null;
		},

		connect: (payload) => runConnect(() => connectRouter(payload)),

		connectSaved: () => runConnect(() => connectSavedRouter()),

		connectSavedProfile: (profileId) => runConnect(() => connectSavedProfileApi(profileId)),

		disconnect: async () => {
			bumpAllSessionCounters();

			set({
				...createEmptySessionSlice(),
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

		refreshDashboard: async (options) => {
			if (get().connection.status !== "connected") {
				return;
			}

			const force = options?.force ?? false;
			if (!force) {
				if (activeRefreshPromise !== null) {
					return activeRefreshPromise;
				}
				const now = Date.now();
				if (lastRefreshStartedAt > 0 && now - lastRefreshStartedAt < REFRESH_THROTTLE_MS) {
					return;
				}
			}

			lastRefreshStartedAt = Date.now();
			const epoch = sessionEpoch;
			const seq = ++refreshSeq;

			set({ isRefreshing: true });

			const task = (async () => {
				try {
					const dashboard = await fetchDashboardState();
					if (epoch !== sessionEpoch || seq !== refreshSeq) {
						return;
					}
					applyDashboardTelemetryAndEvents(dashboard, { isInitialConnect: false });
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
				} finally {
					if (seq === refreshSeq) {
						activeRefreshPromise = null;
					}
				}
			})();

			activeRefreshPromise = task;
			return task;
		},

		refreshWlanMacFilter: async () => {
			if (get().connection.status !== "connected") {
				return null;
			}
			if (activeWlanMacFilterPromise !== null) {
				return activeWlanMacFilterPromise;
			}
			const epoch = sessionEpoch;
			const seq = ++wlanFilterSeq;

			const task = (async (): Promise<RouterErrorPayload | null> => {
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
				} finally {
					if (seq === wlanFilterSeq) {
						activeWlanMacFilterPromise = null;
					}
				}
			})();

			activeWlanMacFilterPromise = task;
			return task;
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

		refreshPortForwardingRules: async (options) => {
			if (get().connection.status !== "connected") {
				return null;
			}
			const force = options?.force ?? false;
			const silent = options?.silent ?? false;
			if (!force && get().portForwardingStatus === "unsupported") {
				return null;
			}
			if (!force) {
				if (activePortForwardingPromise !== null) {
					return activePortForwardingPromise;
				}
				if (
					lastPortForwardingRefreshStartedAt > 0 &&
					Date.now() - lastPortForwardingRefreshStartedAt < REFRESH_THROTTLE_MS
				) {
					return null;
				}
			}

			lastPortForwardingRefreshStartedAt = Date.now();
			const epoch = sessionEpoch;
			const seq = ++portForwardingSeq;
			const keepReady = get().portForwardingStatus === "ready";

			set({
				portForwardingStatus: keepReady ? "ready" : "loading",
				isRefreshingPortForwarding: true,
				...(silent ? {} : { portForwardingError: null }),
			});

			const task = (async (): Promise<RouterErrorPayload | null> => {
				try {
					const portForwardingRules = await getPortForwardingRules();
					if (epoch === sessionEpoch && seq === portForwardingSeq) {
						set({
							portForwardingRules,
							portForwardingStatus: "ready",
							isRefreshingPortForwarding: false,
							portForwardingError: null,
						});
					}
					return null;
				} catch (err: unknown) {
					const apiErr = parseRouterError(err);
					const error = apiErr.toPayload();
					if (epoch !== sessionEpoch || seq !== portForwardingSeq) {
						return error;
					}
					if (apiErr.code === "sessionExpired") {
						expireSession(error);
						return error;
					}
					if (apiErr.code === "unsupportedPrivilege") {
						set({
							portForwardingRules: [],
							portForwardingStatus: "unsupported",
							isRefreshingPortForwarding: false,
							portForwardingError: null,
						});
						return null;
					}
					if (keepReady && silent) {
						set({ isRefreshingPortForwarding: false });
						return error;
					}
					set({
						portForwardingStatus: "error",
						isRefreshingPortForwarding: false,
						portForwardingError: error,
					});
					return error;
				} finally {
					if (seq === portForwardingSeq) {
						activePortForwardingPromise = null;
					}
				}
			})();

			activePortForwardingPromise = task;
			return task;
		},

		savePortForwardingRule: async (payload) => {
			const epoch = sessionEpoch;
			const error = await runSessionMutation(
				() => savePortForwardingRuleApi(payload),
				() => get().refreshPortForwardingRules({ force: true }),
			);
			if (epoch === sessionEpoch && error?.code === "unsupportedPrivilege") {
				set({
					portForwardingRules: [],
					portForwardingStatus: "unsupported",
					isRefreshingPortForwarding: false,
					portForwardingError: null,
				});
			}
			return error;
		},

		deletePortForwardingRule: async (id) => {
			const epoch = sessionEpoch;
			const error = await runSessionMutation(
				() => deletePortForwardingRuleApi(id),
				() => get().refreshPortForwardingRules({ force: true }),
			);
			if (epoch === sessionEpoch && error?.code === "unsupportedPrivilege") {
				set({
					portForwardingRules: [],
					portForwardingStatus: "unsupported",
					isRefreshingPortForwarding: false,
					portForwardingError: null,
				});
			}
			return error;
		},

		refreshDhcpState: async (options) => {
			if (get().connection.status !== "connected") {
				return null;
			}
			const force = options?.force ?? false;
			const silent = options?.silent ?? false;
			if (!force && get().dhcpStatus === "unsupported") {
				return null;
			}
			if (!force) {
				if (activeDhcpPromise !== null) {
					return activeDhcpPromise;
				}
				if (
					lastDhcpRefreshStartedAt > 0 &&
					Date.now() - lastDhcpRefreshStartedAt < REFRESH_THROTTLE_MS
				) {
					return null;
				}
			}

			lastDhcpRefreshStartedAt = Date.now();
			const epoch = sessionEpoch;
			const seq = ++dhcpSeq;
			const keepReady = get().dhcpStatus === "ready" && get().dhcpState !== null;

			set({
				dhcpStatus: keepReady ? "ready" : "loading",
				isRefreshingDhcp: true,
				...(silent ? {} : { dhcpError: null }),
			});

			const task = (async (): Promise<RouterErrorPayload | null> => {
				try {
					const dhcpState = await getDhcpState();
					if (epoch === sessionEpoch && seq === dhcpSeq) {
						set({
							dhcpState,
							dhcpStatus: "ready",
							isRefreshingDhcp: false,
							dhcpError: null,
						});
					}
					return null;
				} catch (err: unknown) {
					const apiErr = parseRouterError(err);
					const error = apiErr.toPayload();
					if (epoch !== sessionEpoch || seq !== dhcpSeq) {
						return error;
					}
					if (apiErr.code === "sessionExpired") {
						expireSession(error);
						return error;
					}
					if (apiErr.code === "unsupportedPrivilege") {
						set({
							dhcpState: null,
							dhcpStatus: "unsupported",
							isRefreshingDhcp: false,
							dhcpError: null,
						});
						return null;
					}
					if (keepReady && silent) {
						set({ isRefreshingDhcp: false });
						return error;
					}
					set({
						dhcpStatus: "error",
						isRefreshingDhcp: false,
						dhcpError: error,
					});
					return error;
				} finally {
					if (seq === dhcpSeq) {
						activeDhcpPromise = null;
					}
				}
			})();

			activeDhcpPromise = task;
			return task;
		},

		saveDhcpStaticLease: async (payload) => {
			const epoch = sessionEpoch;
			const error = await runSessionMutation(
				() => saveDhcpStaticLeaseApi(payload),
				() => get().refreshDhcpState({ force: true }),
			);
			if (epoch === sessionEpoch && error?.code === "unsupportedPrivilege") {
				set({
					dhcpState: null,
					dhcpStatus: "unsupported",
					isRefreshingDhcp: false,
					dhcpError: null,
				});
			}
			return error;
		},

		deleteDhcpStaticLease: async (id) => {
			const epoch = sessionEpoch;
			const error = await runSessionMutation(
				() => deleteDhcpStaticLeaseApi(id),
				() => get().refreshDhcpState({ force: true }),
			);
			if (epoch === sessionEpoch && error?.code === "unsupportedPrivilege") {
				set({
					dhcpState: null,
					dhcpStatus: "unsupported",
					isRefreshingDhcp: false,
					dhcpError: null,
				});
			}
			return error;
		},

		refreshWifiRfConfigs: async (options) => {
			if (get().connection.status !== "connected") {
				return null;
			}
			const force = options?.force ?? false;
			const silent = options?.silent ?? false;
			if (!force && get().wifiRfStatus === "unsupported") {
				return null;
			}
			if (!force) {
				if (activeWifiRfPromise !== null) {
					return activeWifiRfPromise;
				}
				if (
					lastWifiRfRefreshStartedAt > 0 &&
					Date.now() - lastWifiRfRefreshStartedAt < REFRESH_THROTTLE_MS
				) {
					return null;
				}
			}

			lastWifiRfRefreshStartedAt = Date.now();
			const epoch = sessionEpoch;
			const seq = ++wifiRfSeq;
			const keepReady = get().wifiRfStatus === "ready" && get().wifiRfConfigs.length > 0;

			set({
				wifiRfStatus: keepReady ? "ready" : "loading",
				isRefreshingWifiRf: true,
				...(silent ? {} : { wifiRfError: null }),
			});

			const task = (async (): Promise<RouterErrorPayload | null> => {
				try {
					const wifiRfConfigs = await getWifiRfConfigs();
					if (epoch === sessionEpoch && seq === wifiRfSeq) {
						set({
							wifiRfConfigs,
							wifiRfStatus: "ready",
							isRefreshingWifiRf: false,
							wifiRfError: null,
						});
					}
					return null;
				} catch (err: unknown) {
					const apiErr = parseRouterError(err);
					const error = apiErr.toPayload();
					if (epoch !== sessionEpoch || seq !== wifiRfSeq) {
						return error;
					}
					if (apiErr.code === "sessionExpired") {
						expireSession(error);
						return error;
					}
					if (apiErr.code === "unsupportedPrivilege") {
						set({
							wifiRfConfigs: [],
							wifiRfStatus: "unsupported",
							isRefreshingWifiRf: false,
							wifiRfError: null,
						});
						return null;
					}
					if (keepReady && silent) {
						set({ isRefreshingWifiRf: false });
						return error;
					}
					set({
						wifiRfStatus: "error",
						isRefreshingWifiRf: false,
						wifiRfError: error,
					});
					return error;
				} finally {
					if (seq === wifiRfSeq) {
						activeWifiRfPromise = null;
					}
				}
			})();

			activeWifiRfPromise = task;
			return task;
		},

		updateWifiRfConfig: async (payload) => {
			const epoch = sessionEpoch;
			const error = await runSessionMutation(
				() => updateWifiRfConfigApi(payload),
				() => get().refreshWifiRfConfigs({ force: true }),
			);
			if (epoch === sessionEpoch && error?.code === "unsupportedPrivilege") {
				set({
					wifiRfConfigs: [],
					wifiRfStatus: "unsupported",
					isRefreshingWifiRf: false,
					wifiRfError: null,
				});
			}
			return error;
		},

		refreshSecurityState: async (options) => {
			if (get().connection.status !== "connected") {
				return null;
			}
			const force = options?.force ?? false;
			const silent = options?.silent ?? false;
			if (!force && get().securityStatus === "unsupported") {
				return null;
			}
			if (!force) {
				if (activeSecurityPromise !== null) {
					return activeSecurityPromise;
				}
				if (
					lastSecurityRefreshStartedAt > 0 &&
					Date.now() - lastSecurityRefreshStartedAt < REFRESH_THROTTLE_MS
				) {
					return null;
				}
			}

			lastSecurityRefreshStartedAt = Date.now();
			const epoch = sessionEpoch;
			const seq = ++securitySeq;
			const keepReady = get().securityStatus === "ready" && get().securityState !== null;

			set({
				securityStatus: keepReady ? "ready" : "loading",
				isRefreshingSecurity: true,
				...(silent ? {} : { securityError: null }),
			});

			const task = (async (): Promise<RouterErrorPayload | null> => {
				try {
					const securityState = await getRouterSecurityState();
					if (epoch === sessionEpoch && seq === securitySeq) {
						set({
							securityState,
							securityStatus: "ready",
							isRefreshingSecurity: false,
							securityError: null,
						});
					}
					return null;
				} catch (err: unknown) {
					const apiErr = parseRouterError(err);
					const error = apiErr.toPayload();
					if (epoch !== sessionEpoch || seq !== securitySeq) {
						return error;
					}
					if (apiErr.code === "sessionExpired") {
						expireSession(error);
						return error;
					}
					if (apiErr.code === "unsupportedPrivilege") {
						set({
							securityState: null,
							securityStatus: "unsupported",
							isRefreshingSecurity: false,
							securityError: null,
						});
						return null;
					}
					if (keepReady && silent) {
						set({ isRefreshingSecurity: false });
						return error;
					}
					set({
						securityStatus: "error",
						isRefreshingSecurity: false,
						securityError: error,
					});
					return error;
				} finally {
					if (seq === securitySeq) {
						activeSecurityPromise = null;
					}
				}
			})();

			activeSecurityPromise = task;
			return task;
		},

		updateDmzConfig: async (payload) => {
			const epoch = sessionEpoch;
			const error = await runSessionMutation(
				() => updateDmzConfigApi(payload),
				() => get().refreshSecurityState({ force: true }),
			);
			if (epoch === sessionEpoch && error?.code === "unsupportedPrivilege") {
				set({
					securityState: null,
					securityStatus: "unsupported",
					isRefreshingSecurity: false,
					securityError: null,
				});
			}
			return error;
		},

		updateFirewallConfig: async (payload) => {
			const epoch = sessionEpoch;
			const error = await runSessionMutation(
				() => updateFirewallConfigApi(payload),
				() => get().refreshSecurityState({ force: true }),
			);
			if (epoch === sessionEpoch && error?.code === "unsupportedPrivilege") {
				set({
					securityState: null,
					securityStatus: "unsupported",
					isRefreshingSecurity: false,
					securityError: null,
				});
			}
			return error;
		},

		updateUpnpConfig: async (payload) => {
			const epoch = sessionEpoch;
			const error = await runSessionMutation(
				() => updateUpnpConfigApi(payload),
				() => get().refreshSecurityState({ force: true }),
			);
			if (epoch === sessionEpoch && error?.code === "unsupportedPrivilege") {
				set({
					securityState: null,
					securityStatus: "unsupported",
					isRefreshingSecurity: false,
					securityError: null,
				});
			}
			return error;
		},

		refreshUrlFilterState: async (options) => {
			if (get().connection.status !== "connected") {
				return null;
			}
			const force = options?.force ?? false;
			const silent = options?.silent ?? false;
			if (!force && get().urlFilterStatus === "unsupported") {
				return null;
			}
			if (!force) {
				if (activeUrlFilterPromise !== null) {
					return activeUrlFilterPromise;
				}
				if (
					lastUrlFilterRefreshStartedAt > 0 &&
					Date.now() - lastUrlFilterRefreshStartedAt < REFRESH_THROTTLE_MS
				) {
					return null;
				}
			}

			lastUrlFilterRefreshStartedAt = Date.now();
			const epoch = sessionEpoch;
			const seq = ++urlFilterSeq;
			const keepReady = get().urlFilterStatus === "ready" && get().urlFilterState !== null;

			set({
				urlFilterStatus: keepReady ? "ready" : "loading",
				isRefreshingUrlFilter: true,
				...(silent ? {} : { urlFilterError: null }),
			});

			const task = (async (): Promise<RouterErrorPayload | null> => {
				try {
					const urlFilterState = await getUrlFilterState();
					if (epoch === sessionEpoch && seq === urlFilterSeq) {
						set({
							urlFilterState,
							urlFilterStatus: "ready",
							isRefreshingUrlFilter: false,
							urlFilterError: null,
						});
					}
					return null;
				} catch (err: unknown) {
					const apiErr = parseRouterError(err);
					const error = apiErr.toPayload();
					if (epoch !== sessionEpoch || seq !== urlFilterSeq) {
						return error;
					}
					if (apiErr.code === "sessionExpired") {
						expireSession(error);
						return error;
					}
					if (apiErr.code === "unsupportedPrivilege") {
						set({
							urlFilterState: null,
							urlFilterStatus: "unsupported",
							isRefreshingUrlFilter: false,
							urlFilterError: null,
						});
						return null;
					}
					if (keepReady && silent) {
						set({ isRefreshingUrlFilter: false });
						return error;
					}
					set({
						urlFilterStatus: "error",
						isRefreshingUrlFilter: false,
						urlFilterError: error,
					});
					return error;
				} finally {
					if (seq === urlFilterSeq) {
						activeUrlFilterPromise = null;
					}
				}
			})();

			activeUrlFilterPromise = task;
			return task;
		},

		setUrlFilterPolicy: async (payload) => {
			const epoch = sessionEpoch;
			const error = await runSessionMutation(
				() => setUrlFilterPolicyApi(payload),
				() => get().refreshUrlFilterState({ force: true }),
			);
			if (epoch === sessionEpoch && error?.code === "unsupportedPrivilege") {
				set({
					urlFilterState: null,
					urlFilterStatus: "unsupported",
					isRefreshingUrlFilter: false,
					urlFilterError: null,
				});
			}
			return error;
		},

		saveUrlFilterRule: async (payload) => {
			const epoch = sessionEpoch;
			const error = await runSessionMutation(
				() => saveUrlFilterRuleApi(payload),
				() => get().refreshUrlFilterState({ force: true }),
			);
			if (epoch === sessionEpoch && error?.code === "unsupportedPrivilege") {
				set({
					urlFilterState: null,
					urlFilterStatus: "unsupported",
					isRefreshingUrlFilter: false,
					urlFilterError: null,
				});
			}
			return error;
		},

		deleteUrlFilterRule: async (id) => {
			const epoch = sessionEpoch;
			const error = await runSessionMutation(
				() => deleteUrlFilterRuleApi(id),
				() => get().refreshUrlFilterState({ force: true }),
			);
			if (epoch === sessionEpoch && error?.code === "unsupportedPrivilege") {
				set({
					urlFilterState: null,
					urlFilterStatus: "unsupported",
					isRefreshingUrlFilter: false,
					urlFilterError: null,
				});
			}
			return error;
		},

		refreshRouterLogs: async (options) => {
			if (get().connection.status !== "connected") {
				return null;
			}
			const force = options?.force ?? false;
			const silent = options?.silent ?? false;
			if (!force && get().routerLogsStatus === "unsupported") {
				return null;
			}
			if (!force) {
				if (activeRouterLogsPromise !== null) {
					return activeRouterLogsPromise;
				}
				if (
					lastRouterLogsRefreshStartedAt > 0 &&
					Date.now() - lastRouterLogsRefreshStartedAt < REFRESH_THROTTLE_MS
				) {
					return null;
				}
			}

			lastRouterLogsRefreshStartedAt = Date.now();
			const epoch = sessionEpoch;
			const seq = ++routerLogsSeq;
			const keepReady = get().routerLogsStatus === "ready" && get().routerLogs !== null;

			set({
				routerLogsStatus: keepReady ? "ready" : "loading",
				isRefreshingRouterLogs: true,
				...(silent ? {} : { routerLogsError: null }),
			});

			const task = (async (): Promise<RouterErrorPayload | null> => {
				try {
					const routerLogs = await getRouterLogs();
					if (epoch === sessionEpoch && seq === routerLogsSeq) {
						set({
							routerLogs,
							routerLogsStatus: "ready",
							isRefreshingRouterLogs: false,
							routerLogsError: null,
						});
					}
					return null;
				} catch (err: unknown) {
					const apiErr = parseRouterError(err);
					const error = apiErr.toPayload();
					if (epoch !== sessionEpoch || seq !== routerLogsSeq) {
						return error;
					}
					if (apiErr.code === "sessionExpired") {
						expireSession(error);
						return error;
					}
					if (apiErr.code === "unsupportedPrivilege") {
						set({
							routerLogs: null,
							routerLogsStatus: "unsupported",
							isRefreshingRouterLogs: false,
							routerLogsError: null,
						});
						return null;
					}
					if (keepReady && silent) {
						set({ isRefreshingRouterLogs: false });
						return error;
					}
					set({
						routerLogsStatus: "error",
						isRefreshingRouterLogs: false,
						routerLogsError: error,
					});
					return error;
				} finally {
					if (seq === routerLogsSeq) {
						activeRouterLogsPromise = null;
					}
				}
			})();

			activeRouterLogsPromise = task;
			return task;
		},

		runRouterDiagnostic: async (request) => {
			if (get().connection.status !== "connected") {
				return null;
			}
			const epoch = sessionEpoch;
			const seq = ++routerDiagnosticSeq;
			set({
				isRunningRouterDiagnostic: true,
				routerDiagnosticError: null,
			});

			try {
				const result = await runRouterDiagnosticApi(request);
				if (epoch === sessionEpoch && seq === routerDiagnosticSeq) {
					set({
						routerDiagnosticResult: result,
						isRunningRouterDiagnostic: false,
						routerDiagnosticError: null,
						routerDiagnosticUnsupported: false,
					});
				}
				return null;
			} catch (err: unknown) {
				const apiErr = parseRouterError(err);
				const error = apiErr.toPayload();
				if (epoch !== sessionEpoch || seq !== routerDiagnosticSeq) {
					return error;
				}
				if (apiErr.code === "sessionExpired") {
					expireSession(error);
					return error;
				}
				if (apiErr.code === "unsupportedPrivilege") {
					set({
						routerDiagnosticResult: null,
						isRunningRouterDiagnostic: false,
						routerDiagnosticError: null,
						routerDiagnosticUnsupported: true,
					});
					return null;
				}
				set({
					isRunningRouterDiagnostic: false,
					routerDiagnosticError: error,
				});
				return error;
			}
		},

		clearRouterDiagnosticResult: () => {
			set({ routerDiagnosticResult: null, routerDiagnosticError: null });
		},

		refreshDdnsConfig: async (options) => {
			if (get().connection.status !== "connected") {
				return null;
			}
			const force = options?.force ?? false;
			const silent = options?.silent ?? false;
			if (!force && get().ddnsStatus === "unsupported") {
				return null;
			}
			if (!force) {
				if (activeDdnsPromise !== null) {
					return activeDdnsPromise;
				}
				if (
					lastDdnsRefreshStartedAt > 0 &&
					Date.now() - lastDdnsRefreshStartedAt < REFRESH_THROTTLE_MS
				) {
					return null;
				}
			}

			lastDdnsRefreshStartedAt = Date.now();
			const epoch = sessionEpoch;
			const seq = ++ddnsSeq;
			const keepReady = get().ddnsStatus === "ready" && get().ddnsConfig !== null;

			set({
				ddnsStatus: keepReady ? "ready" : "loading",
				isRefreshingDdns: true,
				...(silent ? {} : { ddnsError: null }),
			});

			const task = (async (): Promise<RouterErrorPayload | null> => {
				try {
					const ddnsConfig = await getDdnsConfig();
					if (epoch === sessionEpoch && seq === ddnsSeq) {
						set({
							ddnsConfig,
							ddnsStatus: "ready",
							isRefreshingDdns: false,
							ddnsError: null,
						});
					}
					return null;
				} catch (err: unknown) {
					const apiErr = parseRouterError(err);
					const error = apiErr.toPayload();
					if (epoch !== sessionEpoch || seq !== ddnsSeq) {
						return error;
					}
					if (apiErr.code === "sessionExpired") {
						expireSession(error);
						return error;
					}
					if (apiErr.code === "unsupportedPrivilege") {
						set({
							ddnsConfig: null,
							ddnsStatus: "unsupported",
							isRefreshingDdns: false,
							ddnsError: null,
						});
						return null;
					}
					if (keepReady && silent) {
						set({ isRefreshingDdns: false });
						return error;
					}
					set({
						ddnsStatus: "error",
						isRefreshingDdns: false,
						ddnsError: error,
					});
					return error;
				} finally {
					if (seq === ddnsSeq) {
						activeDdnsPromise = null;
					}
				}
			})();

			activeDdnsPromise = task;
			return task;
		},

		updateDdnsConfig: async (payload) => {
			const epoch = sessionEpoch;
			const error = await runSessionMutation(
				() => updateDdnsConfigApi(payload),
				() => get().refreshDdnsConfig({ force: true }),
			);
			if (epoch === sessionEpoch && error?.code === "unsupportedPrivilege") {
				set({
					ddnsConfig: null,
					ddnsStatus: "unsupported",
					isRefreshingDdns: false,
					ddnsError: null,
				});
			}
			return error;
		},

		updateWifiNetwork: (payload) =>
			runSessionMutation(
				() => updateWifiNetworkApi(payload),
				() => get().refreshDashboard({ force: true }),
			),

		refreshWifiAdvanced: async () => {
			if (get().connection.status !== "connected") {
				return null;
			}
			if (activeWifiAdvancedPromise !== null) {
				return activeWifiAdvancedPromise;
			}
			const epoch = sessionEpoch;
			const seq = ++wifiAdvancedSeq;

			set({ wifiAdvancedLoading: true });
			const task = (async (): Promise<RouterErrorPayload | null> => {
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
				} finally {
					if (seq === wifiAdvancedSeq) {
						activeWifiAdvancedPromise = null;
					}
				}
			})();

			activeWifiAdvancedPromise = task;
			return task;
		},

		setWifiRadioEnabled: (radioId, enabled) =>
			runSessionMutation(
				() => setWifiRadioEnabledApi(radioId, enabled),
				() => get().refreshWifiAdvanced(),
			),

		setWifiRadioSchedule: (schedule) =>
			runSessionMutation(
				() => setWifiRadioScheduleApi(schedule),
				() => get().refreshWifiAdvanced(),
			),

		setBandSteeringEnabled: (enabled) =>
			runSessionMutation(
				() => setBandSteeringEnabledApi(enabled),
				() => get().refreshWifiAdvanced(),
			),

		updateBandSteeringConfig: (config) =>
			runSessionMutation(
				() => updateBandSteeringConfigApi(config),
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
			if (activeTelemetryPromise !== null) {
				return activeTelemetryPromise;
			}
			const epoch = sessionEpoch;
			const seq = ++telemetrySeq;

			const task = (async (): Promise<RouterErrorPayload | null> => {
				try {
					const networkTelemetry = await getNetworkTelemetry();
					if (epoch === sessionEpoch && seq === telemetrySeq) {
						applyTelemetryUpdate(networkTelemetry);
					}
					return null;
				} catch (err: unknown) {
					const apiErr = parseRouterError(err);
					const error = apiErr.toPayload();
					if (epoch === sessionEpoch && apiErr.code === "sessionExpired") {
						expireSession(error);
					}
					return error;
				} finally {
					if (seq === telemetrySeq) {
						activeTelemetryPromise = null;
					}
				}
			})();

			activeTelemetryPromise = task;
			return task;
		},

		refreshPonOpticalInfo: async (options) => {
			if (get().connection.status !== "connected") {
				return;
			}

			const force = options?.force ?? false;
			const silent = options?.silent ?? false;

			// Session-level cache: once standard `admin` returns unsupportedPrivilege, skip
			// subsequent automatic/silent refreshes for the rest of the session unless forced.
			if (!force && get().ponOpticalStatus === "unsupported") {
				return;
			}

			if (!force) {
				if (activePonOpticalPromise !== null) {
					return activePonOpticalPromise;
				}
				const now = Date.now();
				if (
					lastPonOpticalRefreshStartedAt > 0 &&
					now - lastPonOpticalRefreshStartedAt < REFRESH_THROTTLE_MS
				) {
					return;
				}
			}

			lastPonOpticalRefreshStartedAt = Date.now();
			const epoch = sessionEpoch;
			const seq = ++ponOpticalSeq;
			const keepReady = get().ponOpticalStatus === "ready" && get().ponOpticalInfo !== null;

			set({
				ponOpticalStatus: keepReady ? "ready" : "loading",
				isRefreshingPonOptical: true,
				...(silent ? {} : { ponOpticalError: null }),
			});

			const task = (async () => {
				try {
					const ponOpticalInfo = await getPonOpticalInfo();
					if (epoch === sessionEpoch && seq === ponOpticalSeq) {
						set((state) => ({
							ponOpticalInfo: isSamePonOpticalInfo(state.ponOpticalInfo, ponOpticalInfo)
								? state.ponOpticalInfo
								: ponOpticalInfo,
							ponOpticalStatus: "ready",
							isRefreshingPonOptical: false,
							ponOpticalError: null,
						}));
					}
				} catch (err: unknown) {
					if (epoch !== sessionEpoch || seq !== ponOpticalSeq) {
						return;
					}
					const apiErr = parseRouterError(err);
					if (apiErr.code === "sessionExpired") {
						expireSession(apiErr.toPayload());
						return;
					}
					if (apiErr.code === "unsupportedPrivilege") {
						set({
							ponOpticalInfo: null,
							ponOpticalStatus: "unsupported",
							isRefreshingPonOptical: false,
							ponOpticalError: null,
						});
						return;
					}
					if (keepReady && silent) {
						set({ isRefreshingPonOptical: false });
						return;
					}
					set({
						ponOpticalStatus: "error",
						isRefreshingPonOptical: false,
						ponOpticalError: apiErr.message,
					});
				} finally {
					if (seq === ponOpticalSeq) {
						activePonOpticalPromise = null;
					}
				}
			})();

			activePonOpticalPromise = task;
			return task;
		},

		changeAdminPassword: (payload) => runSessionMutation(() => changeAdminPasswordApi(payload)),

		saveParentalControl: (payload) =>
			runSessionMutation(
				() => saveParentalControlApi(payload),
				() => get().refreshDashboard({ force: true }),
			),

		deleteParentalControl: (id) =>
			runSessionMutation(
				() => deleteParentalControlApi(id),
				() => get().refreshDashboard({ force: true }),
			),

		sendWakeOnLan: async (macAddress, broadcastIp) => {
			try {
				const result = await sendWakeOnLanApi(macAddress, broadcastIp);
				return { result, error: null };
			} catch (err: unknown) {
				return { result: null, error: parseRouterError(err).toPayload() };
			}
		},

		runLocalDiagnostic: async (request) => {
			const seq = ++diagnosticSeq;
			set({ isRunningDiagnostic: true, diagnosticError: null });

			try {
				const result = await runLocalDiagnosticApi(request);
				if (seq === diagnosticSeq) {
					set({
						diagnosticResult: result,
						isRunningDiagnostic: false,
						diagnosticError: null,
					});
				}
				return null;
			} catch (err: unknown) {
				const error = parseRouterError(err).toPayload();
				if (seq === diagnosticSeq) {
					set({
						isRunningDiagnostic: false,
						diagnosticError: error,
					});
				}
				return error;
			}
		},

		clearDiagnosticResult: () => {
			set({ diagnosticResult: null, diagnosticError: null });
		},

		rebootRouter: async () => {
			try {
				await rebootRouterApi();
			} catch (err: unknown) {
				return parseRouterError(err).toPayload();
			}

			bumpAllSessionCounters();

			set({
				...createEmptySessionSlice(),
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
				await get().loadSavedProfiles();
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

		setPollingIntervalMs: (intervalMs) => {
			if (!isValidPollingIntervalMs(intervalMs)) {
				return;
			}
			writePollingIntervalPref(intervalMs);
			set({ pollingIntervalMs: intervalMs });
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

		setWanAlertsEnabled: async (enabled) => {
			writeBooleanPref(PREF_WAN_ALERTS_KEY, enabled);
			set((state) => ({
				wanAlertsEnabled: enabled,
				wanAlert: enabled ? state.wanAlert : null,
			}));
			if (enabled) {
				await requestNotificationPermission();
			}
		},

		dismissWanAlert: () => {
			set({ wanAlert: null });
		},

		setAutoCheckUpdates: (enabled) => {
			writeBooleanPref(PREF_AUTO_CHECK_UPDATES_KEY, enabled);
			set({ autoCheckUpdates: enabled });
		},

		loadAutostartEnabled: async () => {
			try {
				const enabled = await getAutostartEnabledApi();
				set({ autostartEnabled: enabled });
			} catch {
				// Ignore autostart query errors outside desktop runtime.
			}
		},

		setAutostartEnabled: async (enabled) => {
			try {
				const actual = await setAutostartEnabledApi(enabled);
				set({ autostartEnabled: actual });
				return null;
			} catch (err: unknown) {
				return parseRouterError(err).toPayload();
			}
		},

		loadNativeNotificationStatus: async () => {
			try {
				const status = await getNativeNotificationStatusApi();
				set({ notificationStatus: status });
			} catch {
				set({ notificationStatus: { supported: false, permission: "denied" } });
			}
		},

		checkForAppUpdate: async () => {
			const seq = ++updateCheckSeq;
			set({ isCheckingUpdates: true, updateError: null });

			try {
				const status = await checkForAppUpdateApi();
				if (seq === updateCheckSeq) {
					set({
						appUpdateStatus: status,
						isCheckingUpdates: false,
						updateError: null,
					});
				}
				return null;
			} catch (err: unknown) {
				const error = parseRouterError(err).toPayload();
				if (seq === updateCheckSeq) {
					set({
						isCheckingUpdates: false,
						updateError: error,
					});
				}
				return error;
			}
		},

		installAppUpdate: async () => {
			set({ isInstallingUpdate: true, updateError: null });
			try {
				await installAppUpdateApi();
				set({ isInstallingUpdate: false });
				return null;
			} catch (err: unknown) {
				const error = parseRouterError(err).toPayload();
				set({ isInstallingUpdate: false, updateError: error });
				return error;
			}
		},

		applyLocalBackupPreferences: async (preferences) => {
			get().setPollingIntervalMs(preferences.pollingIntervalMs);
			get().setAutoCheckUpdates(preferences.autoCheckUpdates);
			await get().setMinimizeToTray(preferences.minimizeToTray);
			await get().setUnknownDeviceAlerts(preferences.unknownDeviceAlerts);
			await get().setWanAlertsEnabled(preferences.wanAlerts);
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
					recentUnknownDevices: [...additions, ...state.recentUnknownDevices].slice(
						0,
						MAX_RECENT_UNKNOWN_DEVICES,
					),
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

		clearDeviceActivityEvents: () => {
			clearDeviceEvents();
			set({ deviceEvents: [] });
		},

		rehydrateScopedState: () => {
			bumpAllSessionCounters();
			++profileSeq;
			++updateCheckSeq;
			refreshDeviceLabels();
			set({
				deviceEvents: readDeviceEvents(),
				pollingIntervalMs: readPollingIntervalPref(),
				minimizeToTray: readBooleanPref(PREF_MINIMIZE_TO_TRAY_KEY, false),
				unknownDeviceAlerts: readBooleanPref(PREF_UNKNOWN_DEVICE_ALERTS_KEY, false),
				wanAlertsEnabled: readBooleanPref(PREF_WAN_ALERTS_KEY, false),
				autoCheckUpdates: readBooleanPref(PREF_AUTO_CHECK_UPDATES_KEY, false),
				telemetryHistory: createTelemetryHistory(),
				portForwardingRules: [],
				portForwardingStatus: "idle",
				isRefreshingPortForwarding: false,
				portForwardingError: null,
				ponOpticalInfo: null,
				ponOpticalStatus: "idle",
				isRefreshingPonOptical: false,
				ponOpticalError: null,
				dhcpState: null,
				dhcpStatus: "idle",
				isRefreshingDhcp: false,
				dhcpError: null,
				wifiRfConfigs: [],
				wifiRfStatus: "idle",
				isRefreshingWifiRf: false,
				wifiRfError: null,
				securityState: null,
				securityStatus: "idle",
				isRefreshingSecurity: false,
				securityError: null,
				urlFilterState: null,
				urlFilterStatus: "idle",
				isRefreshingUrlFilter: false,
				urlFilterError: null,
				routerLogs: null,
				routerLogsStatus: "idle",
				isRefreshingRouterLogs: false,
				routerLogsError: null,
				routerDiagnosticResult: null,
				isRunningRouterDiagnostic: false,
				routerDiagnosticError: null,
				routerDiagnosticUnsupported: false,
				ddnsConfig: null,
				ddnsStatus: "idle",
				isRefreshingDdns: false,
				ddnsError: null,
				isRefreshing: false,
				wifiAdvancedLoading: false,
				isScanningNearby: false,
				isRunningDiagnostic: false,
				isCheckingUpdates: false,
				wanAlert: null,
				recentUnknownDevices: [],
				savedProfile: null,
				savedProfileLoaded: false,
				savedProfiles: { activeProfileId: null, profiles: [] },
				savedProfilesLoaded: false,
			});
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
