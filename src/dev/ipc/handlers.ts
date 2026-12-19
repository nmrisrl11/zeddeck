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
	cloneDevRouterInfo,
	CONNECT_ERROR_PRESETS,
	getDevRouterPreset,
	NOTIFICATION_STATUS_PRESETS,
	toLegacyProfile,
	UPDATER_STATUS_PRESETS,
	type DevRouterPresetId,
} from "@/dev/scenarios/session";
import { createNetworkTelemetry } from "@/dev/scenarios/telemetry";
import { resolveRouterCapabilities, type RouterCapabilityKey } from "@/lib/router-capabilities";
import { normalizeLoginPath, validateLoginPath } from "@/lib/validators";
import { useRouterStore } from "@/stores/router-store";
import type {
	AdminPasswordPayload,
	ConnectRouterPayload,
	DashboardState,
	DiagnosticRequest,
	RouterErrorPayload,
	SavedRouterProfile,
	SaveRouterProfilePayload,
	WakeOnLanResult,
	WifiBand,
} from "@/types/router";

export interface DevIpcDispatchContext {
	readonly privilegeMode: DevPrivilegeMode;
	readonly routerPreset: DevRouterPresetId;
	readonly simulateUnsupportedRouter: boolean;
}

interface CommandCapabilityRequirement {
	readonly key: RouterCapabilityKey;
	readonly label: string;
}

const SUPPORTED_MOCK_ADAPTER_IDS: ReadonlySet<string> = new Set(["zte_lua_v9"]);
const CONTROL_CHAR_PATTERN = /\p{Cc}/u;

const COMMAND_CAPABILITY_REQUIREMENTS: Readonly<Record<string, CommandCapabilityRequirement>> = {
	get_pon_optical_info: { key: "ponOptical", label: "Fiber / PON optical telemetry" },
	get_dhcp_state: { key: "dhcpStaticLeases", label: "DHCP & static IP leases" },
	save_dhcp_static_lease: { key: "dhcpStaticLeases", label: "DHCP & static IP leases" },
	delete_dhcp_static_lease: { key: "dhcpStaticLeases", label: "DHCP & static IP leases" },
	update_wifi_network: { key: "wifiNetworks", label: "Wi-Fi network configuration" },
	get_wifi_advanced_settings: { key: "wifiRadioAdvanced", label: "Advanced Wi-Fi radio controls" },
	set_wifi_radio_enabled: { key: "wifiRadioAdvanced", label: "Advanced Wi-Fi radio controls" },
	set_wifi_radio_schedule: { key: "wifiRadioAdvanced", label: "Advanced Wi-Fi radio controls" },
	set_band_steering_enabled: { key: "wifiRadioAdvanced", label: "Advanced Wi-Fi radio controls" },
	update_band_steering_config: {
		key: "wifiRadioAdvanced",
		label: "Advanced Wi-Fi radio controls",
	},
	set_isolate_all_ssid: { key: "wifiRadioAdvanced", label: "Advanced Wi-Fi radio controls" },
	set_wps_enabled: { key: "wifiRadioAdvanced", label: "Advanced Wi-Fi radio controls" },
	trigger_channel_refresh: { key: "wifiRadioAdvanced", label: "Advanced Wi-Fi radio controls" },
	get_wifi_rf_configs: { key: "wifiManualRf", label: "Manual Wi-Fi RF channel & power controls" },
	update_wifi_rf_config: {
		key: "wifiManualRf",
		label: "Manual Wi-Fi RF channel & power controls",
	},
	scan_surrounding_wifi: { key: "wifiNearbyScan", label: "Nearby Wi-Fi spectrum scan" },
	get_wlan_mac_filter_state: { key: "wlanMacFilter", label: "WLAN MAC filtering" },
	set_wlan_mac_filter_policy: { key: "wlanMacFilter", label: "WLAN MAC filtering" },
	save_wlan_mac_filter_rule: { key: "wlanMacFilter", label: "WLAN MAC filtering" },
	delete_wlan_mac_filter_rule: { key: "wlanMacFilter", label: "WLAN MAC filtering" },
	save_parental_control: { key: "scheduledBlocking", label: "Scheduled internet blocking" },
	delete_parental_control: { key: "scheduledBlocking", label: "Scheduled internet blocking" },
	get_port_forwarding_rules: { key: "portForwarding", label: "Port Forwarding (NAT)" },
	save_port_forwarding_rule: { key: "portForwarding", label: "Port Forwarding (NAT)" },
	delete_port_forwarding_rule: { key: "portForwarding", label: "Port Forwarding (NAT)" },
	get_url_filter_state: { key: "urlFilter", label: "URL & website filtering" },
	set_url_filter_policy: { key: "urlFilter", label: "URL & website filtering" },
	save_url_filter_rule: { key: "urlFilter", label: "URL & website filtering" },
	delete_url_filter_rule: { key: "urlFilter", label: "URL & website filtering" },
	get_router_security_state: { key: "routerSecurity", label: "Firewall, DMZ & UPnP controls" },
	update_dmz_config: { key: "routerSecurity", label: "Firewall, DMZ & UPnP controls" },
	update_firewall_config: { key: "routerSecurity", label: "Firewall, DMZ & UPnP controls" },
	update_upnp_config: { key: "routerSecurity", label: "Firewall, DMZ & UPnP controls" },
	get_ddns_config: { key: "ddns", label: "Dynamic DNS (DDNS)" },
	update_ddns_config: { key: "ddns", label: "Dynamic DNS (DDNS)" },
	run_router_diagnostic: { key: "routerDiagnostics", label: "Router-side network diagnostics" },
	get_router_logs: { key: "routerLogs", label: "Router system logs" },
	change_admin_password: { key: "adminPasswordChange", label: "Router admin password change" },
	reboot_router: { key: "reboot", label: "Remote router reboot" },
};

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

function assertSimulatedCapability(cmd: string, routerPreset: DevRouterPresetId): void {
	const requirement = COMMAND_CAPABILITY_REQUIREMENTS[cmd];
	if (!requirement) return;
	const preset = getDevRouterPreset(routerPreset);
	const capabilities = resolveRouterCapabilities(preset.info);
	if (!capabilities[requirement.key]) {
		const error: RouterErrorPayload = {
			code: "unsupportedFeature",
			message: `Not supported on this router model or firmware: ${requirement.label} is unavailable on ${preset.info.model}.`,
		};
		throw error;
	}
}

function validateAndNormalizeMockLoginPath(raw: string | null | undefined): string | null {
	const validationError = validateLoginPath(raw);
	if (validationError !== null) {
		const error: RouterErrorPayload = {
			code: "validationError",
			message: `Validation error: ${validationError}`,
		};
		throw error;
	}
	return normalizeLoginPath(raw);
}

function validateAndNormalizeMockAdapterId(
	raw: string | null | undefined,
	requireSupported: boolean,
): string | null {
	if (raw == null) return null;
	const trimmed = raw.trim();
	if (trimmed.length === 0) return null;
	if (trimmed.length > 64 || CONTROL_CHAR_PATTERN.test(trimmed)) {
		const error: RouterErrorPayload = {
			code: "validationError",
			message: "Validation error: Adapter identifier is invalid.",
		};
		throw error;
	}
	if (requireSupported && !SUPPORTED_MOCK_ADAPTER_IDS.has(trimmed)) {
		const error: RouterErrorPayload = {
			code: "unsupportedRouter",
			message: `Unsupported router model or firmware: Adapter "${trimmed}" is not supported.`,
		};
		throw error;
	}
	return trimmed;
}

function assertSupportedRouterOnConnect(simulateUnsupportedRouter: boolean): void {
	if (simulateUnsupportedRouter) {
		throw { ...CONNECT_ERROR_PRESETS.unsupportedRouter };
	}
}

function getCurrentDashboard(routerPreset: DevRouterPresetId): DashboardState {
	const current = useRouterStore.getState().dashboard;
	const presetInfo = cloneDevRouterInfo(routerPreset);
	if (current) {
		const cloned = clone(current);
		return {
			...cloned,
			info: {
				...cloned.info,
				capabilities: cloned.info.capabilities
					? { ...cloned.info.capabilities }
					: presetInfo.capabilities,
			},
			status: { ...current.status, lastSyncedAt: Math.floor(Date.now() / 1000) },
		};
	}
	const devices = getDevicesForPreset("typical");
	const { wifi } = buildWifiPreset("default");
	const { parentalControls } = buildAccessControlPreset("default");
	return {
		info: presetInfo,
		status: buildRouterStatus(devices),
		devices,
		wifi,
		parentalControls,
	};
}

export function dispatchDevIpcCommand(
	cmd: string,
	args: Record<string, unknown>,
	context: Partial<DevIpcDispatchContext> = {},
): unknown {
	const privilegeMode: DevPrivilegeMode = context.privilegeMode ?? "adminpldt";
	const routerPreset: DevRouterPresetId = context.routerPreset ?? "pldtF670l";
	const simulateUnsupportedRouter = context.simulateUnsupportedRouter ?? false;

	assertSimulatedCapability(cmd, routerPreset);

	const networkMatch = dispatchDevNetworkCommand(
		cmd,
		args,
		() => getCurrentDashboard(routerPreset),
		privilegeMode,
	);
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
			const trimmedGateway = payload.gatewayUrl.trim();
			const trimmedUser = payload.username.trim();
			const loginPath = validateAndNormalizeMockLoginPath(payload.loginPath);
			const validatedAdapterId = validateAndNormalizeMockAdapterId(payload.adapterId, false);
			const requestedId = payload.id?.trim() ?? "";
			const existingProfile =
				(requestedId
					? store.savedProfiles.profiles.find((p) => p.id === requestedId)
					: store.savedProfiles.profiles.find(
							(p) => p.gatewayUrl === trimmedGateway && p.username === trimmedUser,
						)) ?? null;
			const resolvedAdapterId =
				validatedAdapterId ??
				(existingProfile && existingProfile.gatewayUrl === trimmedGateway
					? (existingProfile.adapterId ?? null)
					: null);

			const saved: SavedRouterProfile = {
				id: requestedId || existingProfile?.id || `sim-profile-${nextProfileId++}`,
				name: payload.name.trim(),
				gatewayUrl: trimmedGateway,
				username: trimmedUser,
				hasSavedPassword: payload.savePassword !== false,
				lastConnectedAt: existingProfile?.lastConnectedAt ?? Math.floor(Date.now() / 1000),
				loginPath,
				adapterId: resolvedAdapterId,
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
			assertSupportedRouterOnConnect(simulateUnsupportedRouter);
			const payload = args.payload as ConnectRouterPayload;
			const loginPath = validateAndNormalizeMockLoginPath(payload.loginPath);
			const adapterId = validateAndNormalizeMockAdapterId(payload.adapterId, true);
			const info = cloneDevRouterInfo(routerPreset, payload.gateway);
			const resolvedAdapterId = adapterId ?? info.capabilities?.adapterId ?? "zte_lua_v9";

			if (payload.save) {
				const trimmedUser = payload.username.trim();
				const requestedId = payload.profileId?.trim() ?? "";
				const matched =
					(requestedId
						? store.savedProfiles.profiles.find((p) => p.id === requestedId)
						: store.savedProfiles.profiles.find(
								(p) => p.gatewayUrl === info.gatewayUrl && p.username === trimmedUser,
							)) ?? null;
				const saved: SavedRouterProfile = {
					id: requestedId || matched?.id || `sim-profile-${nextProfileId++}`,
					name: payload.profileName?.trim() || matched?.name || `Router (${info.gatewayUrl})`,
					gatewayUrl: info.gatewayUrl,
					username: trimmedUser,
					hasSavedPassword: true,
					lastConnectedAt: Date.now(),
					loginPath,
					adapterId: resolvedAdapterId,
				};
				const remaining = store.savedProfiles.profiles.filter((p) => p.id !== saved.id);
				const nextStore = { activeProfileId: saved.id, profiles: [...remaining, saved] };
				useRouterStore.setState({
					savedProfiles: nextStore,
					savedProfile: toLegacyProfile(nextStore),
				});
			}

			return info;
		}
		case "connect_saved_router": {
			assertSupportedRouterOnConnect(simulateUnsupportedRouter);
			const active =
				store.savedProfiles.profiles.find((p) => p.id === store.savedProfiles.activeProfileId) ??
				store.savedProfiles.profiles[0] ??
				null;
			const loginPath = active?.loginPath ?? store.savedProfile?.loginPath;
			const adapterId = active?.adapterId ?? store.savedProfile?.adapterId;
			validateAndNormalizeMockLoginPath(loginPath);
			const validatedAdapterId = validateAndNormalizeMockAdapterId(adapterId, true);
			const info = cloneDevRouterInfo(
				routerPreset,
				active?.gatewayUrl ?? store.savedProfile?.gatewayUrl,
			);
			const resolvedAdapterId = validatedAdapterId ?? info.capabilities?.adapterId ?? "zte_lua_v9";

			if (active) {
				const nextProfiles = store.savedProfiles.profiles.map((p) =>
					p.id === active.id
						? { ...p, lastConnectedAt: Date.now(), adapterId: resolvedAdapterId }
						: p,
				);
				const nextStore = { activeProfileId: active.id, profiles: nextProfiles };
				useRouterStore.setState({
					savedProfiles: nextStore,
					savedProfile: toLegacyProfile(nextStore),
				});
			}
			return info;
		}
		case "connect_saved_profile": {
			assertSupportedRouterOnConnect(simulateUnsupportedRouter);
			const profileId = String(args.profileId ?? "").trim();
			const matched =
				store.savedProfiles.profiles.find((p) => p.id === profileId) ??
				store.savedProfiles.profiles.find((p) => p.id === store.savedProfiles.activeProfileId) ??
				null;
			const loginPath = matched?.loginPath ?? store.savedProfile?.loginPath;
			const adapterId = matched?.adapterId ?? store.savedProfile?.adapterId;
			validateAndNormalizeMockLoginPath(loginPath);
			const validatedAdapterId = validateAndNormalizeMockAdapterId(adapterId, true);
			const info = cloneDevRouterInfo(
				routerPreset,
				matched?.gatewayUrl ?? store.savedProfile?.gatewayUrl,
			);
			const resolvedAdapterId = validatedAdapterId ?? info.capabilities?.adapterId ?? "zte_lua_v9";

			if (matched) {
				const nextProfiles = store.savedProfiles.profiles.map((p) =>
					p.id === matched.id
						? { ...p, lastConnectedAt: Date.now(), adapterId: resolvedAdapterId }
						: p,
				);
				const nextStore = { activeProfileId: matched.id, profiles: nextProfiles };
				useRouterStore.setState({
					savedProfiles: nextStore,
					savedProfile: toLegacyProfile(nextStore),
				});
			}
			return info;
		}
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
					message: "Standard router account does not permit remote reboot. Sign in as superadmin.",
				};
			}
			return undefined;
		}
		case "fetch_dashboard_state":
			return getCurrentDashboard(routerPreset);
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
