import {
	buildAccessControlPreset,
	buildWifiPreset,
	DEFAULT_SIM_PON_OPTICAL,
} from "@/dev/scenarios/network";
import { useRouterStore } from "@/stores/router-store";
import type {
	BandSteeringConfig,
	DashboardState,
	ParentalControlPayload,
	PortForwardingPayload,
	PortForwardingRule,
	WifiRadioSchedule,
	WifiUpdatePayload,
	WlanMacFilterMode,
	WlanMacFilterRulePayload,
} from "@/types/router";

export type DevPrivilegeMode = "adminpldt" | "admin";

let nextNetId = 700;

function clone<T>(value: T): T {
	return structuredClone(value);
}

function throwPortForwardingUnsupported(): never {
	throw {
		code: "unsupportedPrivilege",
		message: "Port Forwarding requires superadmin (adminpldt) access on PLDT ZTE F670L.",
	};
}

function getCurrentPortForwardingRules(): PortForwardingRule[] {
	const store = useRouterStore.getState();
	if (store.portForwardingStatus === "ready") {
		return clone(store.portForwardingRules);
	}
	const seeded = buildAccessControlPreset("default").portForwardingRules;
	useRouterStore.setState({
		portForwardingRules: seeded,
		portForwardingStatus: "ready",
		portForwardingError: null,
	});
	return clone(seeded);
}

export function dispatchDevNetworkCommand(
	cmd: string,
	args: Record<string, unknown>,
	getCurrentDashboard: () => DashboardState,
	privilegeMode: DevPrivilegeMode = "adminpldt",
): { handled: boolean; result?: unknown } {
	const store = useRouterStore.getState();

	switch (cmd) {
		case "update_wifi_network": {
			const p = args.payload as WifiUpdatePayload;
			const dash = getCurrentDashboard();
			const wifi = dash.wifi.map((w) =>
				w.id === p.id
					? {
							...w,
							ssid: p.ssid,
							password: p.password,
							enabled: p.enabled,
							hidden: p.hidden,
							...(p.vapIsolationEnabled !== undefined
								? { vapIsolationEnabled: p.vapIsolationEnabled }
								: {}),
							...(p.maxClients !== undefined ? { maxClients: p.maxClients } : {}),
						}
					: w,
			);
			useRouterStore.setState({ dashboard: { ...dash, wifi } });
			return { handled: true };
		}
		case "get_parental_controls":
			return { handled: true, result: clone(getCurrentDashboard().parentalControls) };
		case "save_parental_control": {
			const p = args.payload as ParentalControlPayload;
			const dash = getCurrentDashboard();
			const next =
				p.id === null
					? [
							...dash.parentalControls,
							{
								...p,
								id: `IGD.PC.SIM${nextNetId++}`,
								macAddress: p.macAddress.toUpperCase(),
								action: "block_internet" as const,
							},
						]
					: dash.parentalControls.map((r) =>
							r.id === p.id ? { ...r, ...p, id: r.id, macAddress: p.macAddress.toUpperCase() } : r,
						);
			useRouterStore.setState({ dashboard: { ...dash, parentalControls: next } });
			return { handled: true };
		}
		case "delete_parental_control": {
			const id = String(args.id ?? "");
			const dash = getCurrentDashboard();
			useRouterStore.setState({
				dashboard: {
					...dash,
					parentalControls: dash.parentalControls.filter((r) => r.id !== id),
				},
			});
			return { handled: true };
		}
		case "get_wlan_mac_filter_state":
			return {
				handled: true,
				result: clone(store.wlanMacFilter ?? buildAccessControlPreset("default").wlanMacFilter),
			};
		case "set_wlan_mac_filter_policy": {
			const ssidId = String(args.ssidId ?? "");
			const mode = args.mode as WlanMacFilterMode;
			const current = store.wlanMacFilter ?? buildAccessControlPreset("default").wlanMacFilter;
			useRouterStore.setState({
				wlanMacFilter: {
					...current,
					policies: current.policies.map((p) => (p.ssidId === ssidId ? { ...p, mode } : p)),
				},
			});
			return { handled: true };
		}
		case "save_wlan_mac_filter_rule": {
			const p = args.payload as WlanMacFilterRulePayload;
			const current = store.wlanMacFilter ?? buildAccessControlPreset("default").wlanMacFilter;
			const alias = current.policies.find((x) => x.ssidId === p.ssidId)?.alias ?? p.ssidId;
			const rules =
				p.id === null
					? [
							...current.rules,
							{
								id: `IGD.ACL.SIM${nextNetId++}`,
								name: p.name,
								ssidId: p.ssidId,
								ssidAlias: alias,
								macAddress: p.macAddress.toUpperCase(),
							},
						]
					: current.rules.map((r) =>
							r.id === p.id
								? {
										...r,
										name: p.name,
										ssidId: p.ssidId,
										ssidAlias: alias,
										macAddress: p.macAddress.toUpperCase(),
									}
								: r,
						);
			useRouterStore.setState({ wlanMacFilter: { ...current, rules } });
			return { handled: true };
		}
		case "delete_wlan_mac_filter_rule": {
			const id = String(args.id ?? "");
			const current = store.wlanMacFilter ?? buildAccessControlPreset("default").wlanMacFilter;
			useRouterStore.setState({
				wlanMacFilter: { ...current, rules: current.rules.filter((r) => r.id !== id) },
			});
			return { handled: true };
		}
		case "get_port_forwarding_rules": {
			if (privilegeMode === "admin") {
				throwPortForwardingUnsupported();
			}
			return { handled: true, result: getCurrentPortForwardingRules() };
		}
		case "save_port_forwarding_rule": {
			if (privilegeMode === "admin") {
				throwPortForwardingUnsupported();
			}
			const p = args.payload as PortForwardingPayload;
			const current = getCurrentPortForwardingRules();
			const remoteHostStart = p.remoteHostStart?.trim() || "0.0.0.0";
			const remoteHostEnd = p.remoteHostEnd?.trim() || "0.0.0.0";
			const next: PortForwardingRule[] =
				p.id === null
					? [
							...current,
							{
								id: `IGD.FWPM.SIM${nextNetId++}`,
								name: p.name.trim(),
								enabled: p.enabled,
								protocol: p.protocol,
								internalClient: p.internalClient.trim(),
								externalPortStart: p.externalPortStart,
								externalPortEnd: p.externalPortEnd,
								internalPortStart: p.internalPortStart,
								internalPortEnd: p.internalPortEnd,
								remoteHostStart,
								remoteHostEnd,
								allInterface: true,
								interfaceId: null,
							},
						]
					: current.map((r) =>
							r.id === p.id
								? {
										...r,
										name: p.name.trim(),
										enabled: p.enabled,
										protocol: p.protocol,
										internalClient: p.internalClient.trim(),
										externalPortStart: p.externalPortStart,
										externalPortEnd: p.externalPortEnd,
										internalPortStart: p.internalPortStart,
										internalPortEnd: p.internalPortEnd,
										remoteHostStart,
										remoteHostEnd,
									}
								: r,
						);
			useRouterStore.setState({
				portForwardingRules: next,
				portForwardingStatus: "ready",
				portForwardingError: null,
			});
			return { handled: true };
		}
		case "delete_port_forwarding_rule": {
			if (privilegeMode === "admin") {
				throwPortForwardingUnsupported();
			}
			const id = String(args.id ?? "");
			const current = getCurrentPortForwardingRules();
			useRouterStore.setState({
				portForwardingRules: current.filter((r) => r.id !== id),
				portForwardingStatus: "ready",
				portForwardingError: null,
			});
			return { handled: true };
		}
		case "get_pon_optical_info": {
			if (privilegeMode === "admin") {
				throw {
					code: "unsupportedPrivilege",
					message:
						"Fiber / PON optical telemetry requires superadmin (adminpldt) access on PLDT ZTE F670L.",
				};
			}
			return { handled: true, result: clone(store.ponOpticalInfo ?? DEFAULT_SIM_PON_OPTICAL) };
		}
		case "get_wifi_advanced_settings":
			return {
				handled: true,
				result: clone(store.wifiAdvanced ?? buildWifiPreset("default").wifiAdvanced),
			};
		case "set_wifi_radio_enabled": {
			const current = store.wifiAdvanced ?? buildWifiPreset("default").wifiAdvanced;
			const radioId = String(args.radioId ?? "");
			const enabled = Boolean(args.enabled);
			useRouterStore.setState({
				wifiAdvanced: {
					...current,
					radios: current.radios.map((r) => (r.id === radioId ? { ...r, enabled } : r)),
				},
			});
			return { handled: true };
		}
		case "set_wifi_radio_schedule": {
			const current = store.wifiAdvanced ?? buildWifiPreset("default").wifiAdvanced;
			useRouterStore.setState({
				wifiAdvanced: { ...current, radioSchedule: clone(args.schedule as WifiRadioSchedule) },
			});
			return { handled: true };
		}
		case "set_band_steering_enabled": {
			const current = store.wifiAdvanced ?? buildWifiPreset("default").wifiAdvanced;
			const enabled = Boolean(args.enabled);
			useRouterStore.setState({
				wifiAdvanced: {
					...current,
					bandSteeringEnabled: enabled,
					bandSteeringConfig: current.bandSteeringConfig
						? { ...current.bandSteeringConfig, enabled }
						: { enabled, loadBalanceEnabled: false, rssiLimit24g: -75, rssiLimit5g: -70 },
				},
			});
			return { handled: true };
		}
		case "update_band_steering_config": {
			const current = store.wifiAdvanced ?? buildWifiPreset("default").wifiAdvanced;
			const config = args.config as BandSteeringConfig;
			useRouterStore.setState({
				wifiAdvanced: {
					...current,
					bandSteeringEnabled: config.enabled,
					bandSteeringConfig: clone(config),
				},
			});
			return { handled: true };
		}
		case "set_isolate_all_ssid": {
			const current = store.wifiAdvanced ?? buildWifiPreset("default").wifiAdvanced;
			useRouterStore.setState({
				wifiAdvanced: { ...current, isolateAllSsid: Boolean(args.enabled) },
			});
			return { handled: true };
		}
		case "set_wps_enabled": {
			const current = store.wifiAdvanced ?? buildWifiPreset("default").wifiAdvanced;
			useRouterStore.setState({
				wifiAdvanced: { ...current, wpsEnabled: Boolean(args.enabled) },
			});
			return { handled: true };
		}
		default:
			return { handled: false };
	}
}
