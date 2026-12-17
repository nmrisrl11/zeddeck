import { installDevIpcMock, uninstallDevIpcMock } from "@/dev/dev-ipc-mock";
import {
	buildDemoSessionSlice,
	CONNECT_ERROR_PRESETS,
	createDiagnosticPreset,
	DEV_MULTI_PROFILES,
	DEV_SINGLE_PROFILES,
	NOTIFICATION_STATUS_PRESETS,
	toLegacyProfile,
	UPDATER_STATUS_PRESETS,
	type ConnectErrorPresetId,
	type DiagnosticPresetId,
	type NotificationPresetId,
	type UpdaterPresetId,
} from "@/dev/scenarios";
import { WORST_CASE_DEVICE_LABELS } from "@/dev/scenarios-devices";
import { createSyntheticDeviceEvent, UNKNOWN_SAMPLE_DEVICES } from "@/dev/scenarios-events";
import { focusAffectedView, setDevAutoNavigate, useDevAutoNavigate } from "@/dev/sim-navigation";
import { appendDeviceEvents, type DeviceEventType, writeDeviceEvents } from "@/lib/device-events";
import { removeDeviceLabel } from "@/lib/device-labels";
import { useRouterStore } from "@/stores/router-store";

export { focusAffectedView, setDevAutoNavigate, useDevAutoNavigate };

let eventSeq = 1;
let savedAutoRefreshBeforeSim: boolean | null = null;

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

export function ensureDemoConnected(): void {
	installDevIpcMock();
	pauseAutoRefreshForSimulation();
	const state = useRouterStore.getState();
	if (state.connection.status !== "connected" || state.dashboard === null) {
		useRouterStore.setState({ ...buildDemoSessionSlice(), autoRefresh: false });
	}
}

export function enterDemoSession(): void {
	installDevIpcMock();
	pauseAutoRefreshForSimulation();
	const slice = buildDemoSessionSlice();
	if (slice.deviceEvents) {
		writeDeviceEvents(slice.deviceEvents);
	}
	useRouterStore.setState({ ...slice, autoRefresh: false });
}

export function exitSimulationAndRestoreReal(): void {
	for (const mac of Object.keys(WORST_CASE_DEVICE_LABELS)) {
		removeDeviceLabel(mac);
	}
	uninstallDevIpcMock();
	const restoredAutoRefresh = restoreAutoRefreshAfterSimulation();
	useRouterStore.setState({
		connection: { status: "idle" },
		dashboard: null,
		wlanMacFilter: null,
		wifiAdvanced: null,
		wifiAdvancedLoading: false,
		networkTelemetry: null,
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
	void useRouterStore.getState().loadSavedProfiles();
}

export function applyConnectPreset(
	preset: "idle" | "singleProfile" | "multiProfile" | "connecting" | ConnectErrorPresetId,
): void {
	installDevIpcMock();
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
	ensureDemoConnected();
	useRouterStore.setState({
		recentUnknownDevices:
			count === 0 ? [] : UNKNOWN_SAMPLE_DEVICES.slice(0, count).map((d) => ({ ...d })),
	});
}

export function applyWanBanner(status: "offline" | "restored" | "clear"): void {
	ensureDemoConnected();
	useRouterStore.setState({
		wanAlert:
			status === "clear"
				? null
				: { status, wanName: "1_INTERNET_R_VID_1030", timestamp: Date.now() },
	});
}

export function applyRefreshErrorBanner(kind: "sessionExpired" | "unreachable" | "clear"): void {
	ensureDemoConnected();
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
	ensureDemoConnected();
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
	ensureDemoConnected();
	const evt = createSyntheticDeviceEvent(type, Date.now(), eventSeq++);
	const merged = appendDeviceEvents(useRouterStore.getState().deviceEvents, [evt]);
	writeDeviceEvents(merged);
	useRouterStore.setState({ deviceEvents: merged });
	focusAffectedView("devices");
}

export function applyUpdaterPreset(preset: UpdaterPresetId): void {
	ensureDemoConnected();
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
	ensureDemoConnected();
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
