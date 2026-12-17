import { invoke } from "@tauri-apps/api/core";

import {
	ROUTER_ERROR_CODES,
	type AdminPasswordPayload,
	type AppUpdateStatus,
	type BandSteeringConfig,
	type ConnectRouterPayload,
	type DashboardState,
	type DiagnosticRequest,
	type DiagnosticResult,
	type NearbyWifiNetwork,
	type NetworkTelemetry,
	type NotificationStatus,
	type ParentalControlPayload,
	type ParentalControlRule,
	type PortForwardingPayload,
	type PortForwardingRule,
	type ProjectLinkTarget,
	type RouterErrorCode,
	type RouterErrorPayload,
	type RouterInfo,
	type SavedProfile,
	type SavedProfilesStore,
	type SavedRouterProfile,
	type SaveRouterProfilePayload,
	type WakeOnLanResult,
	type WifiAdvancedSettings,
	type WifiBand,
	type WifiRadioSchedule,
	type WifiUpdatePayload,
	type WlanMacFilterMode,
	type WlanMacFilterRulePayload,
	type WlanMacFilterState,
} from "@/types/router";

const ROUTER_ERROR_CODE_SET: ReadonlySet<string> = new Set(ROUTER_ERROR_CODES);
const FALLBACK_ERROR_MESSAGE = "Unexpected error while communicating with the router.";

function isRouterErrorCode(value: unknown): value is RouterErrorCode {
	return typeof value === "string" && ROUTER_ERROR_CODE_SET.has(value);
}

function isRouterErrorPayload(value: unknown): value is RouterErrorPayload {
	if (typeof value !== "object" || value === null) {
		return false;
	}
	const record = value as Record<string, unknown>;
	return isRouterErrorCode(record.code) && typeof record.message === "string";
}

/**
 * Typed error raised by all Tauri router IPC commands.
 */
export class RouterApiError extends Error {
	readonly code: RouterErrorCode;

	constructor(code: RouterErrorCode, message: string) {
		super(message);
		this.name = "RouterApiError";
		this.code = code;
		Object.setPrototypeOf(this, new.target.prototype);
	}

	toPayload(): RouterErrorPayload {
		return {
			code: this.code,
			message: this.message,
		};
	}
}

/**
 * Normalizes any rejected Tauri IPC value into a structured `RouterApiError`.
 */
export function parseRouterError(err: unknown): RouterApiError {
	if (err instanceof RouterApiError) {
		return err;
	}

	if (isRouterErrorPayload(err)) {
		return new RouterApiError(err.code, err.message);
	}

	if (typeof err === "string") {
		try {
			const parsed: unknown = JSON.parse(err);
			if (isRouterErrorPayload(parsed)) {
				return new RouterApiError(parsed.code, parsed.message);
			}
		} catch {
			// Not JSON; fall through and treat as plain error text.
		}
		return new RouterApiError("httpError", err.trim() || FALLBACK_ERROR_MESSAGE);
	}

	if (err instanceof Error) {
		return new RouterApiError("httpError", err.message.trim() || FALLBACK_ERROR_MESSAGE);
	}

	return new RouterApiError("httpError", FALLBACK_ERROR_MESSAGE);
}

/**
 * Returns `true` when executing inside a Tauri desktop runtime (or Playwright Tauri IPC mock).
 */
export function isTauriRuntime(): boolean {
	if (typeof window === "undefined") {
		return false;
	}
	return (
		Boolean(window.isTauri) ||
		(typeof window.__TAURI_INTERNALS__ === "object" && window.__TAURI_INTERNALS__ !== null)
	);
}

/**
 * Shared IPC wrapper that invokes a Rust Tauri command and normalizes errors.
 */
async function invokeRouter<T>(command: string, args?: Record<string, unknown>): Promise<T> {
	try {
		return await invoke<T>(command, args);
	} catch (err: unknown) {
		throw parseRouterError(err);
	}
}

export function connectRouter(payload: ConnectRouterPayload): Promise<RouterInfo> {
	return invokeRouter<RouterInfo>("connect_router", { payload });
}

export function connectSavedRouter(): Promise<RouterInfo> {
	return invokeRouter<RouterInfo>("connect_saved_router");
}

export function disconnectRouter(): Promise<void> {
	return invokeRouter<void>("disconnect_router");
}

export function getSavedProfile(): Promise<SavedProfile | null> {
	return invokeRouter<SavedProfile | null>("get_saved_profile");
}

export function clearSavedProfile(): Promise<void> {
	return invokeRouter<void>("clear_saved_profile");
}

export function getSavedProfiles(): Promise<SavedProfilesStore> {
	return invokeRouter<SavedProfilesStore>("get_saved_profiles");
}

export function saveRouterProfile(payload: SaveRouterProfilePayload): Promise<SavedRouterProfile> {
	return invokeRouter<SavedRouterProfile>("save_router_profile", { payload });
}

export function deleteRouterProfile(profileId: string): Promise<void> {
	return invokeRouter<void>("delete_router_profile", { profileId });
}

export function connectSavedProfile(profileId: string): Promise<RouterInfo> {
	return invokeRouter<RouterInfo>("connect_saved_profile", { profileId });
}

export function fetchDashboardState(): Promise<DashboardState> {
	return invokeRouter<DashboardState>("fetch_dashboard_state");
}

export function getParentalControls(): Promise<ParentalControlRule[]> {
	return invokeRouter<ParentalControlRule[]>("get_parental_controls");
}

export function saveParentalControl(payload: ParentalControlPayload): Promise<void> {
	return invokeRouter<void>("save_parental_control", { payload });
}

export function deleteParentalControl(id: string): Promise<void> {
	return invokeRouter<void>("delete_parental_control", { id });
}

export function getWlanMacFilterState(): Promise<WlanMacFilterState> {
	return invokeRouter<WlanMacFilterState>("get_wlan_mac_filter_state");
}

export function setWlanMacFilterPolicy(ssidId: string, mode: WlanMacFilterMode): Promise<void> {
	return invokeRouter<void>("set_wlan_mac_filter_policy", { ssidId, mode });
}

export function saveWlanMacFilterRule(payload: WlanMacFilterRulePayload): Promise<void> {
	return invokeRouter<void>("save_wlan_mac_filter_rule", { payload });
}

export function deleteWlanMacFilterRule(id: string): Promise<void> {
	return invokeRouter<void>("delete_wlan_mac_filter_rule", { id });
}

export function getPortForwardingRules(): Promise<PortForwardingRule[]> {
	return invokeRouter<PortForwardingRule[]>("get_port_forwarding_rules");
}

export function savePortForwardingRule(payload: PortForwardingPayload): Promise<void> {
	return invokeRouter<void>("save_port_forwarding_rule", { payload });
}

export function deletePortForwardingRule(id: string): Promise<void> {
	return invokeRouter<void>("delete_port_forwarding_rule", { id });
}

export function updateWifiNetwork(payload: WifiUpdatePayload): Promise<void> {
	return invokeRouter<void>("update_wifi_network", { payload });
}

export function getWifiAdvancedSettings(): Promise<WifiAdvancedSettings> {
	return invokeRouter<WifiAdvancedSettings>("get_wifi_advanced_settings");
}

export function setWifiRadioEnabled(radioId: string, enabled: boolean): Promise<void> {
	return invokeRouter<void>("set_wifi_radio_enabled", { radioId, enabled });
}

export function setWifiRadioSchedule(schedule: WifiRadioSchedule): Promise<void> {
	return invokeRouter<void>("set_wifi_radio_schedule", { schedule });
}

export function setBandSteeringEnabled(enabled: boolean): Promise<void> {
	return invokeRouter<void>("set_band_steering_enabled", { enabled });
}

export function updateBandSteeringConfig(config: BandSteeringConfig): Promise<void> {
	return invokeRouter<void>("update_band_steering_config", { config });
}

export function setIsolateAllSsid(enabled: boolean): Promise<void> {
	return invokeRouter<void>("set_isolate_all_ssid", { enabled });
}

export function setWpsEnabled(enabled: boolean): Promise<void> {
	return invokeRouter<void>("set_wps_enabled", { enabled });
}

export function triggerChannelRefresh(): Promise<void> {
	return invokeRouter<void>("trigger_channel_refresh");
}

export function scanSurroundingWifi(band: WifiBand): Promise<NearbyWifiNetwork[]> {
	return invokeRouter<NearbyWifiNetwork[]>("scan_surrounding_wifi", { band });
}

export function getNetworkTelemetry(): Promise<NetworkTelemetry> {
	return invokeRouter<NetworkTelemetry>("get_network_telemetry");
}

export function changeAdminPassword(payload: AdminPasswordPayload): Promise<void> {
	return invokeRouter<void>("change_admin_password", { payload });
}

export function setMinimizeToTray(enabled: boolean): Promise<void> {
	return invokeRouter<void>("set_minimize_to_tray", { enabled });
}

export function updateTrayStatus(label: string): Promise<void> {
	return invokeRouter<void>("update_tray_status", { label });
}

export function getNativeNotificationStatus(): Promise<NotificationStatus> {
	return invokeRouter<NotificationStatus>("get_native_notification_status");
}

export function sendNativeNotification(title: string, body: string): Promise<boolean> {
	return invokeRouter<boolean>("send_native_notification", { title, body });
}

export function getAutostartEnabled(): Promise<boolean> {
	return invokeRouter<boolean>("get_autostart_enabled");
}

export function setAutostartEnabled(enabled: boolean): Promise<boolean> {
	return invokeRouter<boolean>("set_autostart_enabled", { enabled });
}

export function checkForAppUpdate(): Promise<AppUpdateStatus> {
	return invokeRouter<AppUpdateStatus>("check_for_app_update");
}

export function installAppUpdate(): Promise<void> {
	return invokeRouter<void>("install_app_update");
}

export function sendWakeOnLan(
	macAddress: string,
	broadcastIp?: string | null,
): Promise<WakeOnLanResult> {
	return invokeRouter<WakeOnLanResult>("send_wake_on_lan", {
		macAddress,
		broadcastIp: broadcastIp ?? null,
	});
}

export function runLocalDiagnostic(request: DiagnosticRequest): Promise<DiagnosticResult> {
	return invokeRouter<DiagnosticResult>("run_local_diagnostic", { request });
}

export function openProjectLink(target: ProjectLinkTarget): Promise<void> {
	return invokeRouter<void>("open_project_link", { target });
}

export function rebootRouter(): Promise<void> {
	return invokeRouter<void>("reboot_router");
}
