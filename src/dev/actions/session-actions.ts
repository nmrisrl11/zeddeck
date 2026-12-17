import {
	focusAffectedView,
	setDevAutoNavigate,
	useDevAutoNavigate,
} from "@/dev/actions/navigation";
import { registerDemoDisconnectHook } from "@/dev/ipc/handlers";
import { getDevIpcMockSnapshot, installDevIpcMock, uninstallDevIpcMock } from "@/dev/ipc/mock";
import { resetDevWave2State } from "@/dev/ipc/wave2-handlers";
import { createDiagnosticPreset, type DiagnosticPresetId } from "@/dev/scenarios/diagnostics";
import { createSyntheticDeviceEvent, UNKNOWN_SAMPLE_DEVICES } from "@/dev/scenarios/events";
import {
	buildDemoSessionSlice,
	CONNECT_ERROR_PRESETS,
	DEV_MULTI_PROFILES,
	DEV_SINGLE_PROFILES,
	NOTIFICATION_STATUS_PRESETS,
	toLegacyProfile,
	UPDATER_STATUS_PRESETS,
	type ConnectErrorPresetId,
	type NotificationPresetId,
	type UpdaterPresetId,
} from "@/dev/scenarios/session";
import { appendDeviceEvents, type DeviceEventType, writeDeviceEvents } from "@/lib/device-events";
import { clearDemoStorage, setStorageScope } from "@/lib/storage-scope";
import { useRouterStore } from "@/stores/router-store";

export { focusAffectedView, setDevAutoNavigate, useDevAutoNavigate };

let eventSeq = 1;
let savedAutoRefreshBeforeSim: boolean | null = null;

/**
 * Returns `true` when the user is authenticated (or authenticating) against a
 * real live router without Demo mock IPC active. Demo actions must never mutate
 * or hijack a live router session.
 */
function isRealLiveSessionActive(): boolean {
	if (getDevIpcMockSnapshot().active) {
		return false;
	}
	const status = useRouterStore.getState().connection.status;
	return status === "connected" || status === "connecting";
}

function pauseAutoRefreshForSimulation(): void {
	const state = useRouterStore.getState();
	if (savedAutoRefreshBeforeSim === null) {
		savedAutoRefreshBeforeSim = state.autoRefresh;
	}
	if (state.autoRefresh) {
		useRouterStore.setState({ autoRefresh: false });
	}
}

function restoreAutoRefreshAfterSimulation(): boolean {
	const restored = savedAutoRefreshBeforeSim ?? true;
	savedAutoRefreshBeforeSim = null;
	return restored;
}

function activateDemoSandbox(): boolean {
	if (isRealLiveSessionActive()) {
		return false;
	}
	if (!getDevIpcMockSnapshot().active) {
		clearDemoStorage();
		setStorageScope("demo");
		installDevIpcMock();
		registerDemoDisconnectHook(() => {
			exitDemoSession();
		});
		useRouterStore.getState().rehydrateScopedState();
	}
	return true;
}

export function enterDemoSession(): boolean {
	if (isRealLiveSessionActive()) {
		return false;
	}
	clearDemoStorage();
	resetDevWave2State();
	setStorageScope("demo");
	installDevIpcMock();
	registerDemoDisconnectHook(() => {
		exitDemoSession();
	});
	pauseAutoRefreshForSimulation();
	useRouterStore.getState().rehydrateScopedState();

	const slice = buildDemoSessionSlice();
	if (slice.deviceEvents) {
		writeDeviceEvents(slice.deviceEvents);
	}
	useRouterStore.setState({ ...slice, autoRefresh: false });
	return true;
}

export function ensureDemoConnected(): boolean {
	if (isRealLiveSessionActive()) {
		return false;
	}
	const mock = getDevIpcMockSnapshot();
	const state = useRouterStore.getState();
	if (!mock.active || state.connection.status !== "connected" || state.dashboard === null) {
		return enterDemoSession();
	}
	pauseAutoRefreshForSimulation();
	return true;
}

export function exitDemoSession(): void {
	registerDemoDisconnectHook(null);
	uninstallDevIpcMock();
	clearDemoStorage();
	resetDevWave2State();
	setStorageScope("live");

	const restoredAutoRefresh = restoreAutoRefreshAfterSimulation();
	useRouterStore.setState({
		connection: { status: "idle" },
		dashboard: null,
		wlanMacFilter: null,
		portForwardingRules: [],
		portForwardingStatus: "idle",
		portForwardingError: null,
		wifiAdvanced: null,
		wifiAdvancedLoading: false,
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
		networkTelemetry: null,
		ponOpticalInfo: null,
		ponOpticalStatus: "idle",
		isRefreshingPonOptical: false,
		ponOpticalError: null,
		nearbyNetworks: [],
		nearbyScanBand: null,
		isScanningNearby: false,
		nearbyScanError: null,
		isRefreshing: false,
		refreshError: null,
		wanAlert: null,
		recentUnknownDevices: [],
		diagnosticResult: null,
		isRunningDiagnostic: false,
		diagnosticError: null,
		appUpdateStatus: null,
		isCheckingUpdates: false,
		isInstallingUpdate: false,
		updateError: null,
		activeView: "overview",
		deviceBandFilter: "all",
		autoRefresh: restoredAutoRefresh,
	});
	useRouterStore.getState().rehydrateScopedState();
	void useRouterStore.getState().loadSavedProfiles();
}

export function applyConnectPreset(
	preset: "idle" | "singleProfile" | "multiProfile" | "connecting" | ConnectErrorPresetId,
): void {
	if (!activateDemoSandbox()) return;
	pauseAutoRefreshForSimulation();

	if (preset === "idle") {
		useRouterStore.setState({
			connection: { status: "idle" },
			dashboard: null,
			savedProfiles: { activeProfileId: null, profiles: [] },
			savedProfile: null,
			savedProfilesLoaded: true,
			savedProfileLoaded: true,
		});
		return;
	}
	if (preset === "singleProfile" || preset === "multiProfile") {
		const source = preset === "singleProfile" ? DEV_SINGLE_PROFILES : DEV_MULTI_PROFILES;
		useRouterStore.setState({
			connection: { status: "idle" },
			dashboard: null,
			savedProfiles: {
				activeProfileId: source.activeProfileId,
				profiles: source.profiles.map((p) => ({ ...p })),
			},
			savedProfile: toLegacyProfile(source),
			savedProfilesLoaded: true,
			savedProfileLoaded: true,
		});
		return;
	}
	if (preset === "connecting") {
		useRouterStore.setState({ connection: { status: "connecting" }, dashboard: null });
		return;
	}
	useRouterStore.setState({
		connection: { status: "error", error: { ...CONNECT_ERROR_PRESETS[preset] } },
		dashboard: null,
	});
}

export function applyUnknownDeviceBanner(count: 0 | 1 | 3): void {
	if (!ensureDemoConnected()) return;
	useRouterStore.setState({
		recentUnknownDevices:
			count === 0 ? [] : UNKNOWN_SAMPLE_DEVICES.slice(0, count).map((d) => ({ ...d })),
	});
}

export function applyWanBanner(status: "offline" | "restored" | "clear"): void {
	if (!ensureDemoConnected()) return;
	useRouterStore.setState({
		wanAlert:
			status === "clear"
				? null
				: { status, wanName: "1_INTERNET_R_VID_1030", timestamp: Date.now() },
	});
}

export function applyRefreshErrorBanner(kind: "sessionExpired" | "unreachable" | "clear"): void {
	if (!ensureDemoConnected()) return;
	if (kind === "clear") {
		useRouterStore.setState({ refreshError: null });
		return;
	}
	useRouterStore.setState({
		refreshError:
			kind === "sessionExpired"
				? {
						code: "sessionExpired",
						message: "Simulated session timeout while dashboard stays mounted.",
					}
				: {
						code: "unreachable",
						message: "Simulated gateway unreachable during background poll.",
					},
	});
}

export function applyNotificationStatusPreset(preset: NotificationPresetId): void {
	if (!ensureDemoConnected()) return;
	const current = useRouterStore.getState();
	const ensureAlertVisible =
		(preset === "denied" || preset === "unsupported") &&
		!current.unknownDeviceAlerts &&
		!current.wanAlertsEnabled;
	useRouterStore.setState({
		notificationStatus: { ...NOTIFICATION_STATUS_PRESETS[preset] },
		...(ensureAlertVisible ? { unknownDeviceAlerts: true } : {}),
	});
	focusAffectedView("system", "General");
}

export function injectSyntheticDeviceEvent(type: DeviceEventType): void {
	if (!ensureDemoConnected()) return;
	const evt = createSyntheticDeviceEvent(type, Date.now(), eventSeq++);
	const merged = appendDeviceEvents(useRouterStore.getState().deviceEvents, [evt]);
	writeDeviceEvents(merged);
	useRouterStore.setState({ deviceEvents: merged });
	focusAffectedView("devices");
}

export function applyUpdaterPreset(preset: UpdaterPresetId): void {
	if (!ensureDemoConnected()) return;
	if (preset === "checking") {
		useRouterStore.setState({ isCheckingUpdates: true, updateError: null });
	} else if (preset === "error") {
		useRouterStore.setState({
			isCheckingUpdates: false,
			updateError: {
				code: "httpError",
				message: "Simulated: GitHub Releases endpoint timed out.",
			},
		});
	} else {
		useRouterStore.setState({
			isCheckingUpdates: false,
			updateError: null,
			appUpdateStatus: { ...UPDATER_STATUS_PRESETS[preset] },
		});
	}
	focusAffectedView("system", "Updates & Backup");
}

export function applyDiagnosticPreset(preset: DiagnosticPresetId): void {
	if (!ensureDemoConnected()) return;
	if (preset === "clear") {
		useRouterStore.setState({
			diagnosticResult: null,
			isRunningDiagnostic: false,
			diagnosticError: null,
		});
	} else if (preset === "running") {
		useRouterStore.setState({ isRunningDiagnostic: true, diagnosticError: null });
	} else if (preset === "rateLimited") {
		useRouterStore.setState({
			isRunningDiagnostic: false,
			diagnosticError: {
				code: "validationError",
				message: "Diagnostics rate-limited. Wait 3 seconds before running another probe.",
			},
		});
	} else {
		useRouterStore.setState({
			isRunningDiagnostic: false,
			diagnosticError: null,
			diagnosticResult: createDiagnosticPreset(preset),
		});
	}
	focusAffectedView("system", "Diagnostics");
}
