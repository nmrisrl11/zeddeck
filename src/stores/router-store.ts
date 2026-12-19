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
import { normalizeMac, readDeviceLabels, refreshDeviceLabels } from "@/lib/device-labels";
import type {
	DevicesSubTab,
	NavigationTarget,
	NavView,
	ParentalSubTab,
	SystemSubTab,
	WifiSubTab,
} from "@/lib/global-search";
import {
	playNotificationSound,
	unlockNotificationAudio,
	type SoundCue,
} from "@/lib/notification-sound";
import {
	appendNotification,
	createNotification,
	DEFAULT_NOTIFICATION_PREFS,
	formatDeviceNotificationDescription,
	getNotificationCategory,
	getNotificationSoundCue,
	isNotificationCategoryEnabled,
	markAllNotificationsAsRead,
	markNotificationReadById,
	NOTIFICATION_PREFS_STORAGE_KEY,
	readNotificationPrefs,
	readNotifications,
	sanitizeNotificationPrefs,
	writeNotificationPrefs,
	writeNotifications,
	type AppNotification,
	type NewNotificationInput,
	type NotificationDeviceContext,
	type NotificationPreferences,
} from "@/lib/notifications";
import {
	hasRouterCapability,
	resolveRouterCapabilities,
	type RouterCapabilityKey,
} from "@/lib/router-capabilities";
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
	RouterCapabilities,
	RouterDiagnosticRequest,
	RouterDiagnosticResult,
	RouterErrorCode,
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

export type { DevicesSubTab, NavigationTarget, NavView, ParentalSubTab, SystemSubTab, WifiSubTab };
export type DeviceBandFilter = "all" | DeviceInterface;
export type FeatureLoadStatus = "idle" | "loading" | "ready" | "unsupported" | "error";
export type PortForwardingStatus = FeatureLoadStatus;
export type PonOpticalStatus = FeatureLoadStatus;

export interface PushNotificationOptions {
	readonly playSound?: boolean;
	readonly ignoreCategoryFilter?: boolean;
}

export interface RefreshFeatureOptions {
	readonly force?: boolean;
	readonly silent?: boolean;
}

export type RefreshPonOpticalOptions = RefreshFeatureOptions;

export interface RefreshDashboardOptions {
	readonly force?: boolean;
}

const DEFAULT_POLLING_INTERVAL_MS: PollingIntervalMs = 15_000;
export const REFRESH_THROTTLE_MS = 1_500;
const MAX_NOTIFIED_UNKNOWN_MACS = 500;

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

function readSyncedNotificationPrefs(): NotificationPreferences {
	const rawPrefs = getScopedStorageItem(NOTIFICATION_PREFS_STORAGE_KEY);
	if (rawPrefs !== null) {
		return readNotificationPrefs();
	}

	const legacyUnknown = getScopedStorageItem(PREF_UNKNOWN_DEVICE_ALERTS_KEY);
	const legacyWan = getScopedStorageItem(PREF_WAN_ALERTS_KEY);

	return {
		...DEFAULT_NOTIFICATION_PREFS,
		...(legacyUnknown === "true" || legacyUnknown === "false"
			? { notifyUnknownDevice: legacyUnknown === "true" }
			: {}),
		...(legacyWan === "true" || legacyWan === "false" ? { notifyWan: legacyWan === "true" } : {}),
	};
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
				...(active.loginPath !== undefined ? { loginPath: active.loginPath } : {}),
				...(active.adapterId !== undefined ? { adapterId: active.adapterId } : {}),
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
				...(profile.loginPath !== undefined ? { loginPath: profile.loginPath } : {}),
				...(profile.adapterId !== undefined ? { adapterId: profile.adapterId } : {}),
			},
		],
	};
}

function isUnsupportedErrorCode(code: RouterErrorCode): boolean {
	return code === "unsupportedPrivilege" || code === "unsupportedFeature";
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
	devicesTab: DevicesSubTab;
	wifiTab: WifiSubTab;
	parentalTab: ParentalSubTab;
	systemTab: SystemSubTab;
	inspectedDeviceMac: string | null;
	globalSearchOpen: boolean;
	notifications: AppNotification[];
	notificationPrefs: NotificationPreferences;
	deviceBandFilter: DeviceBandFilter;
	isRefreshing: boolean;
	autoRefresh: boolean;
	pollingIntervalMs: PollingIntervalMs;
	refreshError: RouterErrorPayload | null;
	minimizeToTray: boolean;
	unknownDeviceAlerts: boolean;
	wanAlertsEnabled: boolean;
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
}

export interface RouterStoreActions {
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
	setDevicesTab: (tab: DevicesSubTab) => void;
	setWifiTab: (tab: WifiSubTab) => void;
	setParentalTab: (tab: ParentalSubTab) => void;
	setSystemTab: (tab: SystemSubTab) => void;
	setInspectedDeviceMac: (mac: string | null) => void;
	navigateToTarget: (target: NavigationTarget) => void;
	setGlobalSearchOpen: (open: boolean) => void;
	toggleGlobalSearch: () => void;
	pushNotification: (
		input: NewNotificationInput,
		options?: PushNotificationOptions,
	) => AppNotification | null;
	markNotificationRead: (id: string) => void;
	markAllNotificationsRead: () => void;
	clearNotifications: () => void;
	updateNotificationPrefs: (patch: Partial<NotificationPreferences>) => void;
	playNotificationSoundPreview: (
		cue?: SoundCue,
		overrides?: Partial<Pick<NotificationPreferences, "soundStyle" | "soundVolume">>,
	) => boolean;
	setDeviceBandFilter: (filter: DeviceBandFilter) => void;
	openDevicesWithBand: (filter: DeviceBandFilter) => void;
	setAutoRefresh: (enabled: boolean) => void;
	setPollingIntervalMs: (intervalMs: PollingIntervalMs) => void;
	setMinimizeToTray: (enabled: boolean) => Promise<void>;
	setUnknownDeviceAlerts: (enabled: boolean) => Promise<void>;
	setWanAlertsEnabled: (enabled: boolean) => Promise<void>;
	setAutoCheckUpdates: (enabled: boolean) => void;
	loadAutostartEnabled: () => Promise<void>;
	setAutostartEnabled: (enabled: boolean) => Promise<RouterErrorPayload | null>;
	loadNativeNotificationStatus: () => Promise<void>;
	checkForAppUpdate: () => Promise<RouterErrorPayload | null>;
	installAppUpdate: () => Promise<RouterErrorPayload | null>;
	applyLocalBackupPreferences: (preferences: LocalBackupPreferences) => Promise<void>;
	recordUnknownDevices: (devices: ConnectedDevice[]) => void;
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
let lastPonLosActive: boolean | null = null;
let lastNotifiedSyncErrorKey: string | null = null;
let notifiedUpdateVersion: string | null = null;
const notifiedUnknownMacs = new Set<string>();
const runtimeUnsupportedCapabilities = new Set<RouterCapabilityKey>();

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
		diagnosticResult: null,
		isRunningDiagnostic: false,
		diagnosticError: null,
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
	lastPonLosActive = null;
	lastNotifiedSyncErrorKey = null;
	notifiedUnknownMacs.clear();
	runtimeUnsupportedCapabilities.clear();
}

export const useRouterStore = create<RouterStore>((set, get) => {
	function getActiveRouterInfo(): RouterInfo | null {
		const state = get();
		if (state.dashboard?.info) {
			return state.dashboard.info;
		}
		return state.connection.status === "connected" ? state.connection.info : null;
	}

	function isCapabilitySupported(key: RouterCapabilityKey): boolean {
		return hasRouterCapability(getActiveRouterInfo(), key);
	}

	function applyRuntimeUnsupportedCapabilities(info: RouterInfo): RouterInfo {
		if (runtimeUnsupportedCapabilities.size === 0) {
			return info;
		}
		const base = resolveRouterCapabilities(info);
		let changed = false;
		const next: RouterCapabilities = { ...base };
		for (const key of runtimeUnsupportedCapabilities) {
			if (next[key]) {
				next[key] = false;
				changed = true;
			}
		}
		return changed || !info.capabilities ? { ...info, capabilities: next } : info;
	}

	function markCapabilityUnsupported(key: RouterCapabilityKey): void {
		runtimeUnsupportedCapabilities.add(key);
		set((state) => {
			const nextDashboard = state.dashboard
				? {
						...state.dashboard,
						info: applyRuntimeUnsupportedCapabilities(state.dashboard.info),
					}
				: null;
			const nextConnection =
				state.connection.status === "connected"
					? {
							...state.connection,
							info: applyRuntimeUnsupportedCapabilities(state.connection.info),
						}
					: state.connection;
			return {
				...(nextDashboard !== null ? { dashboard: nextDashboard } : {}),
				connection: nextConnection,
			};
		});
	}

	function expireSession(error: RouterErrorPayload): void {
		bumpAllSessionCounters();
		set({
			...createEmptySessionSlice(),
			inspectedDeviceMac: null,
			globalSearchOpen: false,
			connection: { status: "error", error },
		});
	}

	function notifySyncError(error: RouterErrorPayload): void {
		if (error.code === "unsupportedFeature") {
			return;
		}
		const errorKey = `${error.code}:${error.message}`;
		if (lastNotifiedSyncErrorKey === errorKey) {
			return;
		}
		lastNotifiedSyncErrorKey = errorKey;
		get().pushNotification({
			type: "sync_error",
			title: "Router sync failed",
			description: error.message || "Could not refresh router status.",
			detail: error.code,
			target: { view: "overview" },
		});
	}

	function applyTelemetryUpdate(networkTelemetry: NetworkTelemetry): void {
		const now = Date.now();
		const { online, wanName } = evaluateWanOnlineState(networkTelemetry);
		let wanNotification: NewNotificationInput | null = null;

		if (online !== null) {
			if (lastWanOnline === null) {
				lastWanOnline = online;
			} else if (lastWanOnline && !online) {
				lastWanOnline = false;
				if (get().wanAlertsEnabled) {
					void sendDesktopNotification(
						"WAN internet disconnected",
						`${wanName} lost its internet connection.`,
						"zeddeck-wan-alert",
					);
					wanNotification = {
						type: "wan_offline",
						title: "WAN internet disconnected",
						description: `${wanName} lost its internet connection.`,
						timestamp: now,
						target: { view: "overview" },
					};
				}
			} else if (!lastWanOnline && online) {
				lastWanOnline = true;
				if (get().wanAlertsEnabled) {
					void sendDesktopNotification(
						"WAN internet restored",
						`${wanName} is back online.`,
						"zeddeck-wan-alert",
					);
					wanNotification = {
						type: "wan_restored",
						title: "WAN internet restored",
						description: `${wanName} is back online.`,
						timestamp: now,
						target: { view: "overview" },
					};
				}
			}
		}

		set((state) => ({
			networkTelemetry,
			telemetryHistory: pushTelemetrySample(state.telemetryHistory, {
				timestampMs: now,
				lanPorts: networkTelemetry.lanPorts,
			}),
		}));

		if (wanNotification) {
			get().pushNotification(wanNotification);
		}
	}

	function applyDashboardTelemetryAndEvents(
		dashboard: DashboardState,
		options: { isInitialConnect: boolean },
	): void {
		const now = Date.now();
		lastNotifiedSyncErrorKey = null;
		let nextDeviceEvents: DeviceActivityEvent[] | undefined;
		let observedDiffEvents: DeviceActivityEvent[] = [];

		if (options.isInitialConnect || prevSessionDevices === null) {
			prevSessionDevices = dashboard.devices;
		} else {
			const diffEvents = diffConnectedDevices(prevSessionDevices, dashboard.devices, now);
			prevSessionDevices = dashboard.devices;
			observedDiffEvents = diffEvents;
			if (diffEvents.length > 0) {
				const merged = appendDeviceEvents(get().deviceEvents, diffEvents);
				writeDeviceEvents(merged);
				nextDeviceEvents = merged;
			}
		}

		const effectiveInfo = applyRuntimeUnsupportedCapabilities(dashboard.info);
		const effectiveDashboard =
			effectiveInfo === dashboard.info ? dashboard : { ...dashboard, info: effectiveInfo };

		set((state) => ({
			dashboard: effectiveDashboard,
			connection: { status: "connected", info: effectiveInfo },
			refreshError: null,
			telemetryHistory: pushTelemetrySample(state.telemetryHistory, {
				timestampMs: now,
				cpuUsagePercent: dashboard.status.cpuUsagePercent,
				memoryUsagePercent: dashboard.status.memoryUsagePercent,
				wifiDevices: extractWifiDevices(dashboard.devices),
			}),
			...(nextDeviceEvents !== undefined ? { deviceEvents: nextDeviceEvents } : {}),
		}));

		if (observedDiffEvents.length > 0 && get().notificationPrefs.notifyDeviceActivity) {
			const labels = readDeviceLabels();
			for (const event of observedDiffEvents) {
				const baseDevice: NotificationDeviceContext = {
					macAddress: event.macAddress,
					...(event.hostname.trim() ? { hostname: event.hostname.trim() } : {}),
					interface: event.interface,
					...(event.ipAddress.trim() ? { ipAddress: event.ipAddress.trim() } : {}),
					...(event.previousIp?.trim() ? { previousIp: event.previousIp.trim() } : {}),
				};
				if (event.type === "joined") {
					get().pushNotification({
						id: event.id,
						type: "device_joined",
						title: "Device connected",
						description: formatDeviceNotificationDescription("device_joined", baseDevice, labels),
						detail: [event.ipAddress, event.macAddress].filter(Boolean).join(" · "),
						timestamp: event.timestamp,
						device: baseDevice,
						target: {
							view: "devices",
							tab: "connected",
							deviceMac: event.macAddress,
						},
					});
				} else if (event.type === "left") {
					get().pushNotification({
						id: event.id,
						type: "device_left",
						title: "Device disconnected",
						description: formatDeviceNotificationDescription("device_left", baseDevice, labels),
						detail: [event.ipAddress, event.macAddress].filter(Boolean).join(" · "),
						timestamp: event.timestamp,
						device: baseDevice,
						target: { view: "devices", tab: "connected" },
					});
				} else {
					get().pushNotification({
						id: event.id,
						type: "device_ip_changed",
						title: "Device IP changed",
						description: formatDeviceNotificationDescription(
							"device_ip_changed",
							baseDevice,
							labels,
						),
						detail: event.macAddress,
						timestamp: event.timestamp,
						device: baseDevice,
						target: {
							view: "devices",
							tab: "connected",
							deviceMac: event.macAddress,
						},
					});
				}
			}
		}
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
		capabilityKey?: RouterCapabilityKey,
	): Promise<RouterErrorPayload | null> {
		const epoch = sessionEpoch;

		try {
			await mutationFn();
		} catch (err: unknown) {
			const apiErr = parseRouterError(err);
			const error = apiErr.toPayload();
			if (epoch === sessionEpoch) {
				if (apiErr.code === "sessionExpired") {
					expireSession(error);
				} else if (apiErr.code === "unsupportedFeature" && capabilityKey) {
					markCapabilityUnsupported(capabilityKey);
				}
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
		if (!isCapabilitySupported("wlanMacFilter")) {
			set({ wlanMacFilter: { policies: [], rules: [] } });
		} else {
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
				if (isUnsupportedErrorCode(apiErr.code) && filterReq === wlanFilterSeq) {
					if (apiErr.code === "unsupportedFeature") {
						markCapabilityUnsupported("wlanMacFilter");
					}
					set({ wlanMacFilter: { policies: [], rules: [] } });
				}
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

		if (
			!options.includeWifiAdvanced ||
			epoch !== sessionEpoch ||
			!isCapabilitySupported("wifiRadioAdvanced")
		) {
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
			if (apiErr.code === "unsupportedFeature") {
				markCapabilityUnsupported("wifiRadioAdvanced");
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
			devicesTab: "connected",
			wifiTab: "networks",
			parentalTab: "wlan-mac",
			systemTab: "general",
			inspectedDeviceMac: null,
			globalSearchOpen: false,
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
		notifySyncError(error);
	}

	const initialNotificationPrefs = readSyncedNotificationPrefs();

	return {
		...createEmptySessionSlice(),
		connection: { status: "idle" },
		deviceEvents: readDeviceEvents(),
		savedProfile: null,
		savedProfileLoaded: false,
		savedProfiles: { activeProfileId: null, profiles: [] },
		savedProfilesLoaded: false,
		activeView: "overview",
		devicesTab: "connected",
		wifiTab: "networks",
		parentalTab: "wlan-mac",
		systemTab: "general",
		inspectedDeviceMac: null,
		globalSearchOpen: false,
		notifications: readNotifications(),
		notificationPrefs: initialNotificationPrefs,
		deviceBandFilter: "all",
		autoRefresh: true,
		pollingIntervalMs: readPollingIntervalPref(),
		minimizeToTray: readBooleanPref(PREF_MINIMIZE_TO_TRAY_KEY, false),
		unknownDeviceAlerts: initialNotificationPrefs.notifyUnknownDevice,
		wanAlertsEnabled: initialNotificationPrefs.notifyWan,
		autoCheckUpdates: readBooleanPref(PREF_AUTO_CHECK_UPDATES_KEY, false),
		autostartEnabled: false,
		notificationStatus: null,
		appUpdateStatus: null,
		isCheckingUpdates: false,
		isInstallingUpdate: false,
		updateError: null,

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
				devicesTab: "connected",
				wifiTab: "networks",
				parentalTab: "wlan-mac",
				systemTab: "general",
				inspectedDeviceMac: null,
				globalSearchOpen: false,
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
					notifySyncError(error);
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
			if (!isCapabilitySupported("wlanMacFilter")) {
				set({ wlanMacFilter: { policies: [], rules: [] } });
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
					} else if (epoch === sessionEpoch && apiErr.code === "unsupportedFeature") {
						markCapabilityUnsupported("wlanMacFilter");
						set({ wlanMacFilter: { policies: [], rules: [] } });
						return null;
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
				"wlanMacFilter",
			),

		saveWlanMacFilterRule: (payload) =>
			runSessionMutation(
				() => saveWlanMacFilterRuleApi(payload),
				() => get().refreshWlanMacFilter(),
				"wlanMacFilter",
			),

		deleteWlanMacFilterRule: (id) =>
			runSessionMutation(
				() => deleteWlanMacFilterRuleApi(id),
				() => get().refreshWlanMacFilter(),
				"wlanMacFilter",
			),

		refreshPortForwardingRules: async (options) => {
			if (get().connection.status !== "connected") {
				return null;
			}
			if (!isCapabilitySupported("portForwarding")) {
				set({
					portForwardingRules: [],
					portForwardingStatus: "unsupported",
					isRefreshingPortForwarding: false,
					portForwardingError: null,
				});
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
					if (isUnsupportedErrorCode(apiErr.code)) {
						if (apiErr.code === "unsupportedFeature") {
							markCapabilityUnsupported("portForwarding");
						}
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
				"portForwarding",
			);
			if (epoch === sessionEpoch && error && isUnsupportedErrorCode(error.code)) {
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
				"portForwarding",
			);
			if (epoch === sessionEpoch && error && isUnsupportedErrorCode(error.code)) {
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
			if (!isCapabilitySupported("dhcpStaticLeases")) {
				set({
					dhcpState: null,
					dhcpStatus: "unsupported",
					isRefreshingDhcp: false,
					dhcpError: null,
				});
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
					if (isUnsupportedErrorCode(apiErr.code)) {
						if (apiErr.code === "unsupportedFeature") {
							markCapabilityUnsupported("dhcpStaticLeases");
						}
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
				"dhcpStaticLeases",
			);
			if (epoch === sessionEpoch && error && isUnsupportedErrorCode(error.code)) {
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
				"dhcpStaticLeases",
			);
			if (epoch === sessionEpoch && error && isUnsupportedErrorCode(error.code)) {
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
			if (!isCapabilitySupported("wifiManualRf")) {
				set({
					wifiRfConfigs: [],
					wifiRfStatus: "unsupported",
					isRefreshingWifiRf: false,
					wifiRfError: null,
				});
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
					if (isUnsupportedErrorCode(apiErr.code)) {
						if (apiErr.code === "unsupportedFeature") {
							markCapabilityUnsupported("wifiManualRf");
						}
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
				"wifiManualRf",
			);
			if (epoch === sessionEpoch && error && isUnsupportedErrorCode(error.code)) {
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
			if (!isCapabilitySupported("routerSecurity")) {
				set({
					securityState: null,
					securityStatus: "unsupported",
					isRefreshingSecurity: false,
					securityError: null,
				});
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
					if (isUnsupportedErrorCode(apiErr.code)) {
						if (apiErr.code === "unsupportedFeature") {
							markCapabilityUnsupported("routerSecurity");
						}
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
				"routerSecurity",
			);
			if (epoch === sessionEpoch && error && isUnsupportedErrorCode(error.code)) {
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
				"routerSecurity",
			);
			if (epoch === sessionEpoch && error && isUnsupportedErrorCode(error.code)) {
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
				"routerSecurity",
			);
			if (epoch === sessionEpoch && error && isUnsupportedErrorCode(error.code)) {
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
			if (!isCapabilitySupported("urlFilter")) {
				set({
					urlFilterState: null,
					urlFilterStatus: "unsupported",
					isRefreshingUrlFilter: false,
					urlFilterError: null,
				});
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
					if (isUnsupportedErrorCode(apiErr.code)) {
						if (apiErr.code === "unsupportedFeature") {
							markCapabilityUnsupported("urlFilter");
						}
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
				"urlFilter",
			);
			if (epoch === sessionEpoch && error && isUnsupportedErrorCode(error.code)) {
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
				"urlFilter",
			);
			if (epoch === sessionEpoch && error && isUnsupportedErrorCode(error.code)) {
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
				"urlFilter",
			);
			if (epoch === sessionEpoch && error && isUnsupportedErrorCode(error.code)) {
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
			if (!isCapabilitySupported("routerLogs")) {
				set({
					routerLogs: null,
					routerLogsStatus: "unsupported",
					isRefreshingRouterLogs: false,
					routerLogsError: null,
				});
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
					if (isUnsupportedErrorCode(apiErr.code)) {
						if (apiErr.code === "unsupportedFeature") {
							markCapabilityUnsupported("routerLogs");
						}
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
			if (!isCapabilitySupported("routerDiagnostics")) {
				set({
					routerDiagnosticResult: null,
					isRunningRouterDiagnostic: false,
					routerDiagnosticError: null,
					routerDiagnosticUnsupported: true,
				});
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
				if (isUnsupportedErrorCode(apiErr.code)) {
					if (apiErr.code === "unsupportedFeature") {
						markCapabilityUnsupported("routerDiagnostics");
					}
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
			if (!isCapabilitySupported("ddns")) {
				set({
					ddnsConfig: null,
					ddnsStatus: "unsupported",
					isRefreshingDdns: false,
					ddnsError: null,
				});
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
					if (isUnsupportedErrorCode(apiErr.code)) {
						if (apiErr.code === "unsupportedFeature") {
							markCapabilityUnsupported("ddns");
						}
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
				"ddns",
			);
			if (epoch === sessionEpoch && error && isUnsupportedErrorCode(error.code)) {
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
				"wifiNetworks",
			),

		refreshWifiAdvanced: async () => {
			if (get().connection.status !== "connected") {
				return null;
			}
			if (!isCapabilitySupported("wifiRadioAdvanced")) {
				set({ wifiAdvanced: null, wifiAdvancedLoading: false });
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
					} else if (epoch === sessionEpoch && apiErr.code === "unsupportedFeature") {
						markCapabilityUnsupported("wifiRadioAdvanced");
						set({ wifiAdvanced: null, wifiAdvancedLoading: false });
						return null;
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
				"wifiRadioAdvanced",
			),

		setWifiRadioSchedule: (schedule) =>
			runSessionMutation(
				() => setWifiRadioScheduleApi(schedule),
				() => get().refreshWifiAdvanced(),
				"wifiRadioAdvanced",
			),

		setBandSteeringEnabled: (enabled) =>
			runSessionMutation(
				() => setBandSteeringEnabledApi(enabled),
				() => get().refreshWifiAdvanced(),
				"wifiRadioAdvanced",
			),

		updateBandSteeringConfig: (config) =>
			runSessionMutation(
				() => updateBandSteeringConfigApi(config),
				() => get().refreshWifiAdvanced(),
				"wifiRadioAdvanced",
			),

		setIsolateAllSsid: (enabled) =>
			runSessionMutation(
				() => setIsolateAllSsidApi(enabled),
				() => get().refreshWifiAdvanced(),
				"wifiRadioAdvanced",
			),

		setWpsEnabled: (enabled) =>
			runSessionMutation(
				() => setWpsEnabledApi(enabled),
				() => get().refreshWifiAdvanced(),
				"wifiRadioAdvanced",
			),

		triggerChannelRefresh: () =>
			runSessionMutation(() => triggerChannelRefreshApi(), undefined, "wifiRadioAdvanced"),

		scanSurroundingWifi: async (band) => {
			if (get().connection.status !== "connected") {
				return null;
			}
			if (!isCapabilitySupported("wifiNearbyScan")) {
				set({
					nearbyNetworks: [],
					nearbyScanBand: band,
					isScanningNearby: false,
					nearbyScanError: null,
				});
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
				if (apiErr.code === "unsupportedFeature") {
					markCapabilityUnsupported("wifiNearbyScan");
					set({
						nearbyNetworks: [],
						isScanningNearby: false,
						nearbyScanError: error,
					});
					return error;
				}
				set({
					isScanningNearby: false,
					nearbyScanError: error,
				});
				return error;
			}
		},

		refreshPonOpticalInfo: async (options) => {
			if (get().connection.status !== "connected") {
				return;
			}
			if (!isCapabilitySupported("ponOptical")) {
				set({
					ponOpticalInfo: null,
					ponOpticalStatus: "unsupported",
					isRefreshingPonOptical: false,
					ponOpticalError: null,
				});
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
						const wasLosActive = lastPonLosActive === true;
						lastPonLosActive = ponOpticalInfo.losActive;
						set((state) => ({
							ponOpticalInfo: isSamePonOpticalInfo(state.ponOpticalInfo, ponOpticalInfo)
								? state.ponOpticalInfo
								: ponOpticalInfo,
							ponOpticalStatus: "ready",
							isRefreshingPonOptical: false,
							ponOpticalError: null,
						}));
						if (!wasLosActive && ponOpticalInfo.losActive) {
							get().pushNotification({
								type: "pon_los",
								title: "Fiber optical signal lost (LOS)",
								description: "The ONT reported Loss of Signal on the GPON fiber line.",
								...(ponOpticalInfo.rxPowerDbm !== null
									? { detail: `RX power: ${ponOpticalInfo.rxPowerDbm.toFixed(2)} dBm` }
									: {}),
								target: { view: "overview" },
							});
						}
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
					if (isUnsupportedErrorCode(apiErr.code)) {
						if (apiErr.code === "unsupportedFeature") {
							markCapabilityUnsupported("ponOptical");
						}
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

		changeAdminPassword: (payload) =>
			runSessionMutation(() => changeAdminPasswordApi(payload), undefined, "adminPasswordChange"),

		saveParentalControl: (payload) =>
			runSessionMutation(
				() => saveParentalControlApi(payload),
				() => get().refreshDashboard({ force: true }),
				"scheduledBlocking",
			),

		deleteParentalControl: (id) =>
			runSessionMutation(
				() => deleteParentalControlApi(id),
				() => get().refreshDashboard({ force: true }),
				"scheduledBlocking",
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
			const epoch = sessionEpoch;
			try {
				await rebootRouterApi();
			} catch (err: unknown) {
				const apiErr = parseRouterError(err);
				if (epoch === sessionEpoch && apiErr.code === "unsupportedFeature") {
					markCapabilityUnsupported("reboot");
				}
				return apiErr.toPayload();
			}

			bumpAllSessionCounters();

			set({
				...createEmptySessionSlice(),
				connection: { status: "idle" },
				activeView: "overview",
				devicesTab: "connected",
				wifiTab: "networks",
				parentalTab: "wlan-mac",
				systemTab: "general",
				inspectedDeviceMac: null,
				globalSearchOpen: false,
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

		setDevicesTab: (tab) => {
			set({ devicesTab: tab });
		},

		setWifiTab: (tab) => {
			set({ wifiTab: tab });
		},

		setParentalTab: (tab) => {
			set({ parentalTab: tab });
		},

		setSystemTab: (tab) => {
			set({ systemTab: tab });
		},

		setInspectedDeviceMac: (mac) => {
			const normalized = mac ? normalizeMac(mac) : "";
			set({ inspectedDeviceMac: normalized.length > 0 ? normalized : null });
		},

		navigateToTarget: (target) => {
			switch (target.view) {
				case "overview":
					set({ activeView: "overview", inspectedDeviceMac: null });
					return;
				case "devices": {
					const normalizedMac = target.deviceMac ? normalizeMac(target.deviceMac) : "";
					if (normalizedMac.length > 0) {
						set({
							activeView: "devices",
							devicesTab: target.tab ?? "connected",
							deviceBandFilter: target.bandFilter ?? "all",
							inspectedDeviceMac: normalizedMac,
						});
						return;
					}
					set((state) => ({
						activeView: "devices",
						devicesTab: target.tab ?? state.devicesTab,
						...(target.bandFilter !== undefined ? { deviceBandFilter: target.bandFilter } : {}),
						inspectedDeviceMac: null,
					}));
					return;
				}
				case "wifi":
					set((state) => ({
						activeView: "wifi",
						wifiTab: target.tab ?? state.wifiTab,
						inspectedDeviceMac: null,
					}));
					return;
				case "parental":
					set((state) => ({
						activeView: "parental",
						parentalTab: target.tab ?? state.parentalTab,
						inspectedDeviceMac: null,
					}));
					return;
				case "system":
					set((state) => ({
						activeView: "system",
						systemTab: target.tab ?? state.systemTab,
						inspectedDeviceMac: null,
					}));
					return;
			}
		},

		setGlobalSearchOpen: (open) => {
			set({ globalSearchOpen: open });
		},

		toggleGlobalSearch: () => {
			set((state) => ({ globalSearchOpen: !state.globalSearchOpen }));
		},

		pushNotification: (input, options) => {
			const prefs = get().notificationPrefs;
			const category = getNotificationCategory(input.type);
			if (!options?.ignoreCategoryFilter && !isNotificationCategoryEnabled(category, prefs)) {
				return null;
			}

			const notification = createNotification(input);
			const next = appendNotification(get().notifications, notification);
			writeNotifications(next);
			set({ notifications: next });

			if ((options?.playSound ?? true) && prefs.soundEnabled) {
				playNotificationSound(getNotificationSoundCue(notification.type), {
					style: prefs.soundStyle,
					volume: prefs.soundVolume,
				});
			}

			return notification;
		},

		markNotificationRead: (id) => {
			const current = get().notifications;
			if (!current.some((item) => item.id === id && !item.read)) {
				return;
			}
			const next = markNotificationReadById(current, id);
			writeNotifications(next);
			set({ notifications: next });
		},

		markAllNotificationsRead: () => {
			const current = get().notifications;
			if (!current.some((item) => !item.read)) {
				return;
			}
			const next = markAllNotificationsAsRead(current);
			writeNotifications(next);
			set({ notifications: next });
		},

		clearNotifications: () => {
			if (get().notifications.length === 0) {
				return;
			}
			writeNotifications([]);
			set({ notifications: [] });
		},

		updateNotificationPrefs: (patch) => {
			const nextPrefs = sanitizeNotificationPrefs({
				...get().notificationPrefs,
				...patch,
			});
			writeNotificationPrefs(nextPrefs);
			writeBooleanPref(PREF_UNKNOWN_DEVICE_ALERTS_KEY, nextPrefs.notifyUnknownDevice);
			writeBooleanPref(PREF_WAN_ALERTS_KEY, nextPrefs.notifyWan);
			if (!nextPrefs.notifyUnknownDevice) {
				notifiedUnknownMacs.clear();
			}
			set({
				notificationPrefs: nextPrefs,
				unknownDeviceAlerts: nextPrefs.notifyUnknownDevice,
				wanAlertsEnabled: nextPrefs.notifyWan,
			});
			if (patch.notifyUnknownDevice === true || patch.notifyWan === true) {
				void requestNotificationPermission();
			}
		},

		playNotificationSoundPreview: (cue = "info", overrides) => {
			const prefs = get().notificationPrefs;
			unlockNotificationAudio();
			return playNotificationSound(cue, {
				style: overrides?.soundStyle ?? prefs.soundStyle,
				volume: overrides?.soundVolume ?? prefs.soundVolume,
				bypassThrottle: true,
			});
		},

		setDeviceBandFilter: (filter) => {
			set({ deviceBandFilter: filter });
		},

		openDevicesWithBand: (filter) => {
			set({
				deviceBandFilter: filter,
				activeView: "devices",
				devicesTab: "connected",
				inspectedDeviceMac: null,
			});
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
			const nextPrefs: NotificationPreferences = {
				...get().notificationPrefs,
				notifyUnknownDevice: enabled,
			};
			writeNotificationPrefs(nextPrefs);
			if (!enabled) {
				notifiedUnknownMacs.clear();
			}
			set({
				unknownDeviceAlerts: enabled,
				notificationPrefs: nextPrefs,
			});
			if (enabled) {
				await requestNotificationPermission();
			}
		},

		setWanAlertsEnabled: async (enabled) => {
			writeBooleanPref(PREF_WAN_ALERTS_KEY, enabled);
			const nextPrefs: NotificationPreferences = {
				...get().notificationPrefs,
				notifyWan: enabled,
			};
			writeNotificationPrefs(nextPrefs);
			set({
				wanAlertsEnabled: enabled,
				notificationPrefs: nextPrefs,
			});
			if (enabled) {
				await requestNotificationPermission();
			}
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
					if (status.updateAvailable && status.latestVersion) {
						const latestVersion = status.latestVersion.trim();
						if (latestVersion.length > 0 && notifiedUpdateVersion !== latestVersion) {
							notifiedUpdateVersion = latestVersion;
							get().pushNotification({
								id: `app-update-${latestVersion}`,
								type: "app_update",
								title: `ZedDeck ${latestVersion} available`,
								description: status.message || `Version ${latestVersion} is ready to install.`,
								detail: `Current: v${status.currentVersion}`,
								target: { view: "system", tab: "updates-backup" },
							});
						}
					}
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
			if (preferences.notifications !== undefined) {
				get().updateNotificationPrefs({
					...preferences.notifications,
					notifyUnknownDevice: preferences.unknownDeviceAlerts,
					notifyWan: preferences.wanAlerts,
				});
			}
			await get().setUnknownDeviceAlerts(preferences.unknownDeviceAlerts);
			await get().setWanAlertsEnabled(preferences.wanAlerts);
		},

		recordUnknownDevices: (devices) => {
			if (devices.length === 0 || !get().unknownDeviceAlerts) {
				return;
			}
			const additions: ConnectedDevice[] = [];
			for (const device of devices) {
				const mac = normalizeMac(device.macAddress);
				if (mac.length === 0 || notifiedUnknownMacs.has(mac)) {
					continue;
				}
				if (notifiedUnknownMacs.size >= MAX_NOTIFIED_UNKNOWN_MACS) {
					const oldest = notifiedUnknownMacs.values().next().value;
					if (oldest !== undefined) {
						notifiedUnknownMacs.delete(oldest);
					}
				}
				notifiedUnknownMacs.add(mac);
				additions.push(device);
			}
			if (additions.length === 0) {
				return;
			}

			const first = additions[0];
			const firstMac = normalizeMac(first.macAddress);
			const labels = readDeviceLabels();
			const deviceContext: NotificationDeviceContext = {
				macAddress: firstMac,
				...(first.hostname.trim() ? { hostname: first.hostname.trim() } : {}),
				...(additions.length > 1 ? { batchCount: additions.length } : {}),
			};
			const description = formatDeviceNotificationDescription(
				"unknown_device",
				deviceContext,
				labels,
			);
			if (additions.length === 1) {
				const detailParts = [
					first.ipAddress.trim(),
					first.ssidName?.trim() || first.lanPort?.trim() || "",
				].filter(Boolean);
				get().pushNotification({
					type: "unknown_device",
					title: "New device joined your network",
					description,
					...(detailParts.length > 0 ? { detail: detailParts.join(" · ") } : {}),
					device: deviceContext,
					target: {
						view: "devices",
						tab: "connected",
						deviceMac: firstMac,
					},
				});
			} else {
				get().pushNotification({
					type: "unknown_device",
					title: `${additions.length} new devices joined your network`,
					description,
					detail: additions.map((d) => d.macAddress).join(", "),
					device: deviceContext,
					target: { view: "devices", tab: "connected" },
				});
			}
		},

		resetKnownDevices: () => {
			const devices = get().dashboard?.devices ?? [];
			if (devices.length > 0) {
				writeKnownMacs(devices.map((device) => device.macAddress));
			} else {
				clearKnownMacs();
			}
			notifiedUnknownMacs.clear();
		},

		clearDeviceActivityEvents: () => {
			clearDeviceEvents();
			set({ deviceEvents: [] });
		},

		rehydrateScopedState: () => {
			bumpAllSessionCounters();
			++profileSeq;
			++updateCheckSeq;
			notifiedUpdateVersion = null;
			refreshDeviceLabels();
			const syncedNotificationPrefs = readSyncedNotificationPrefs();
			set({
				deviceEvents: readDeviceEvents(),
				notifications: readNotifications(),
				notificationPrefs: syncedNotificationPrefs,
				pollingIntervalMs: readPollingIntervalPref(),
				minimizeToTray: readBooleanPref(PREF_MINIMIZE_TO_TRAY_KEY, false),
				unknownDeviceAlerts: syncedNotificationPrefs.notifyUnknownDevice,
				wanAlertsEnabled: syncedNotificationPrefs.notifyWan,
				autoCheckUpdates: readBooleanPref(PREF_AUTO_CHECK_UPDATES_KEY, false),
				inspectedDeviceMac: null,
				globalSearchOpen: false,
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
				savedProfile: null,
				savedProfileLoaded: false,
				savedProfiles: { activeProfileId: null, profiles: [] },
				savedProfilesLoaded: false,
			});
		},

		clearError: () => {
			lastNotifiedSyncErrorKey = null;
			if (get().connection.status === "error") {
				set({ connection: { status: "idle" }, refreshError: null });
				return;
			}
			set({ refreshError: null });
		},
	};
});
