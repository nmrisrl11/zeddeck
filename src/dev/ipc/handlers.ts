import { dispatchDevLanSecurityCommand } from "@/dev/ipc/lan-security-handlers";
import { dispatchDevNetworkCommand, type DevPrivilegeMode } from "@/dev/ipc/network-handlers";
import { dispatchDevWave2Command } from "@/dev/ipc/wave2-handlers";
import { buildRouterStatus, getDevicesForPreset } from "@/dev/scenarios/devices";
import { createDiagnosticPreset } from "@/dev/scenarios/diagnostics";
import {
	buildAccessControlPreset,
	buildWifiPreset,
	SIM_NEARBY_24G,
	SIM_NEARBY_5G,
} from "@/dev/scenarios/network";
import {
	DEV_ROUTER_INFO,
	NOTIFICATION_STATUS_PRESETS,
	toLegacyProfile,
	UPDATER_STATUS_PRESETS,
} from "@/dev/scenarios/session";
import { createNetworkTelemetry } from "@/dev/scenarios/telemetry";
import { useRouterStore } from "@/stores/router-store";
import type {
	AdminPasswordPayload,
	ConnectRouterPayload,
	DashboardState,
	DiagnosticRequest,
	SavedRouterProfile,
	SaveRouterProfilePayload,
	WakeOnLanResult,
	WifiBand,
} from "@/types/router";

let nextProfileId = 500;
let demoDisconnectHook: (() => void) | null = null;

export function registerDemoDisconnectHook(hook: (() => void) | null): void {
	demoDisconnectHook = hook;
}

export const MUTATING_IPC_COMMANDS: ReadonlySet<string> = new Set([
	"update_wifi_network",
	"save_parental_control",
	"delete_parental_control",
	"set_wlan_mac_filter_policy",
	"save_wlan_mac_filter_rule",
	"delete_wlan_mac_filter_rule",
	"save_port_forwarding_rule",
	"delete_port_forwarding_rule",
	"save_dhcp_static_lease",
	"delete_dhcp_static_lease",
	"update_wifi_rf_config",
	"update_dmz_config",
	"update_firewall_config",
	"update_upnp_config",
	"set_url_filter_policy",
	"save_url_filter_rule",
	"delete_url_filter_rule",
	"run_router_diagnostic",
	"update_ddns_config",
	"set_wifi_radio_enabled",
	"set_wifi_radio_schedule",
	"set_band_steering_enabled",
	"update_band_steering_config",
	"set_isolate_all_ssid",
	"set_wps_enabled",
	"trigger_channel_refresh",
	"change_admin_password",
	"save_router_profile",
	"delete_router_profile",
	"clear_saved_profile",
	"reboot_router",
	"set_autostart_enabled",
	"install_app_update",
	"send_wake_on_lan",
	"run_local_diagnostic",
]);

function clone<T>(value: T): T {
	return structuredClone(value);
}

function getCurrentDashboard(): DashboardState {
	const current = useRouterStore.getState().dashboard;
	if (current) {
		return {
			...clone(current),
			status: { ...current.status, lastSyncedAt: Math.floor(Date.now() / 1000) },
		};
	}
	const devices = getDevicesForPreset("typical");
	const { wifi } = buildWifiPreset("default");
	const { parentalControls } = buildAccessControlPreset("default");
	return {
		info: { ...DEV_ROUTER_INFO },
		status: buildRouterStatus(devices),
		devices,
		wifi,
		parentalControls,
	};
}

export function dispatchDevIpcCommand(
	cmd: string,
	args: Record<string, unknown>,
	privilegeMode: DevPrivilegeMode = "adminpldt",
): unknown {
	const networkMatch = dispatchDevNetworkCommand(cmd, args, getCurrentDashboard, privilegeMode);
	if (networkMatch.handled) {
		return networkMatch.result;
	}

	const lanSecurityMatch = dispatchDevLanSecurityCommand(cmd, args, privilegeMode);
	if (lanSecurityMatch.handled) {
		return lanSecurityMatch.result;
	}

	const wave2Match = dispatchDevWave2Command(cmd, args, privilegeMode);
	if (wave2Match.handled) {
		return wave2Match.result;
	}

	const store = useRouterStore.getState();

	switch (cmd) {
		case "get_saved_profile":
			return store.savedProfile ? clone(store.savedProfile) : null;
		case "get_saved_profiles":
			return clone(store.savedProfiles);
		case "save_router_profile": {
			const payload = args.payload as SaveRouterProfilePayload;
			const saved: SavedRouterProfile = {
				id: payload.id || `sim-profile-${nextProfileId++}`,
				name: payload.name.trim(),
				gatewayUrl: payload.gatewayUrl.trim(),
				username: payload.username.trim(),
				hasSavedPassword: payload.savePassword !== false,
				lastConnectedAt: Math.floor(Date.now() / 1000),
			};
			const existing = store.savedProfiles.profiles.filter((p) => p.id !== saved.id);
			const nextStore = { activeProfileId: saved.id, profiles: [...existing, saved] };
			useRouterStore.setState({
				savedProfiles: nextStore,
				savedProfile: toLegacyProfile(nextStore),
			});
			return clone(saved);
		}
		case "delete_router_profile": {
			const id = String(args.profileId ?? "");
			const profiles = store.savedProfiles.profiles.filter((p) => p.id !== id);
			const nextStore = {
				activeProfileId:
					store.savedProfiles.activeProfileId === id
						? (profiles[0]?.id ?? null)
						: store.savedProfiles.activeProfileId,
				profiles,
			};
			useRouterStore.setState({
				savedProfiles: nextStore,
				savedProfile: toLegacyProfile(nextStore),
			});
			return undefined;
		}
		case "clear_saved_profile":
			useRouterStore.setState({
				savedProfiles: { activeProfileId: null, profiles: [] },
				savedProfile: null,
			});
			return undefined;
		case "connect_router": {
			const payload = args.payload as ConnectRouterPayload;
			return { ...DEV_ROUTER_INFO, gatewayUrl: payload.gateway };
		}
		case "connect_saved_router":
		case "connect_saved_profile":
			return {
				...DEV_ROUTER_INFO,
				gatewayUrl: store.savedProfile?.gatewayUrl ?? DEV_ROUTER_INFO.gatewayUrl,
			};
		case "disconnect_router": {
			if (demoDisconnectHook) {
				const hook = demoDisconnectHook;
				queueMicrotask(hook);
			}
			return undefined;
		}
		case "trigger_channel_refresh":
		case "set_minimize_to_tray":
		case "update_tray_status":
		case "install_app_update":
		case "open_project_link":
			return undefined;
		case "reboot_router": {
			if (privilegeMode === "admin") {
				throw {
					code: "unsupportedPrivilege",
					message: "Standard router account does not permit remote reboot. Sign in with adminpldt.",
				};
			}
			return undefined;
		}
		case "fetch_dashboard_state":
			return getCurrentDashboard();
		case "scan_surrounding_wifi":
			return clone((args.band as WifiBand) === "5G" ? SIM_NEARBY_5G : SIM_NEARBY_24G);
		case "get_network_telemetry":
			return clone(store.networkTelemetry ?? createNetworkTelemetry("healthy"));
		case "change_admin_password": {
			const payload = args.payload as AdminPasswordPayload;
			if (!payload.currentPassword || !payload.newPassword) {
				throw { code: "validationError", message: "Password fields cannot be empty." };
			}
			return undefined;
		}
		case "get_native_notification_status":
			return clone(store.notificationStatus ?? NOTIFICATION_STATUS_PRESETS.granted);
		case "send_native_notification":
			return true;
		case "get_autostart_enabled":
			return store.autostartEnabled;
		case "set_autostart_enabled":
			return Boolean(args.enabled);
		case "check_for_app_update":
			return clone(store.appUpdateStatus ?? UPDATER_STATUS_PRESETS.upToDate);
		case "send_wake_on_lan": {
			const result: WakeOnLanResult = {
				macAddress: String(args.macAddress ?? "").toUpperCase(),
				broadcastAddress: String(args.broadcastIp ?? "255.255.255.255"),
				sentAt: Date.now(),
			};
			return result;
		}
		case "run_local_diagnostic": {
			const req = args.request as DiagnosticRequest;
			const key =
				req.kind === "gatewayLatency"
					? "gatewayLatency"
					: req.kind === "dnsLookup"
						? "dnsLookup"
						: req.kind === "traceroute"
							? "traceroute"
							: "pingOk";
			return { ...createDiagnosticPreset(key), target: req.target };
		}
		default:
			throw { code: "httpError", message: `Unhandled dev mock IPC command: ${cmd}` };
	}
}
