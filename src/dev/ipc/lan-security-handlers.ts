import type { DevPrivilegeMode } from "@/dev/ipc/network-handlers";
import {
	DEFAULT_SIM_DHCP_STATE,
	DEFAULT_SIM_SECURITY_STATE,
	DEFAULT_SIM_WIFI_RF_CONFIGS,
} from "@/dev/scenarios/network";
import { useRouterStore } from "@/stores/router-store";
import type {
	DhcpState,
	DhcpStaticLease,
	DhcpStaticLeasePayload,
	DmzPayload,
	FirewallConfigPayload,
	RouterSecurityState,
	UpnpConfigPayload,
	WifiRadioRfConfig,
	WifiRadioRfPayload,
} from "@/types/router";

let nextDhcpLeaseId = 800;

function clone<T>(value: T): T {
	return structuredClone(value);
}

function throwSuperadminUnsupported(feature: string): never {
	throw {
		code: "unsupportedPrivilege",
		message: `${feature} requires superadmin (adminpldt) access on PLDT ZTE F670L.`,
	};
}

function getCurrentDhcpState(): DhcpState {
	const store = useRouterStore.getState();
	if (store.dhcpStatus === "ready" && store.dhcpState) {
		return clone(store.dhcpState);
	}
	const seeded = clone(DEFAULT_SIM_DHCP_STATE);
	useRouterStore.setState({
		dhcpState: seeded,
		dhcpStatus: "ready",
		dhcpError: null,
	});
	return clone(seeded);
}

function getCurrentWifiRfConfigs(): WifiRadioRfConfig[] {
	const store = useRouterStore.getState();
	if (store.wifiRfStatus === "ready" && store.wifiRfConfigs.length > 0) {
		return clone(store.wifiRfConfigs);
	}
	const seeded = clone(DEFAULT_SIM_WIFI_RF_CONFIGS) as WifiRadioRfConfig[];
	useRouterStore.setState({
		wifiRfConfigs: seeded,
		wifiRfStatus: "ready",
		wifiRfError: null,
	});
	return clone(seeded);
}

function getCurrentSecurityState(): RouterSecurityState {
	const store = useRouterStore.getState();
	if (store.securityStatus === "ready" && store.securityState) {
		return clone(store.securityState);
	}
	const seeded = clone(DEFAULT_SIM_SECURITY_STATE);
	useRouterStore.setState({
		securityState: seeded,
		securityStatus: "ready",
		securityError: null,
	});
	return clone(seeded);
}

export function dispatchDevLanSecurityCommand(
	cmd: string,
	args: Record<string, unknown>,
	privilegeMode: DevPrivilegeMode = "adminpldt",
): { handled: boolean; result?: unknown } {
	switch (cmd) {
		case "get_dhcp_state": {
			if (privilegeMode === "admin") {
				throwSuperadminUnsupported("DHCP pool & static leases");
			}
			return { handled: true, result: getCurrentDhcpState() };
		}
		case "save_dhcp_static_lease": {
			if (privilegeMode === "admin") {
				throwSuperadminUnsupported("DHCP static leases");
			}
			const p = args.payload as DhcpStaticLeasePayload;
			const current = getCurrentDhcpState();
			const normalizedMac = p.macAddress.trim().toUpperCase();
			const nextLeases: DhcpStaticLease[] =
				p.id === null
					? [
							...current.staticLeases,
							{
								id: `IGD.DHCPBIND.SIM${nextDhcpLeaseId++}`,
								name: p.name.trim(),
								macAddress: normalizedMac,
								ipAddress: p.ipAddress.trim(),
							},
						]
					: current.staticLeases.map((lease) =>
							lease.id === p.id
								? {
										...lease,
										name: p.name.trim(),
										macAddress: normalizedMac,
										ipAddress: p.ipAddress.trim(),
									}
								: lease,
						);
			useRouterStore.setState({
				dhcpState: { ...current, staticLeases: nextLeases },
				dhcpStatus: "ready",
				dhcpError: null,
			});
			return { handled: true };
		}
		case "delete_dhcp_static_lease": {
			if (privilegeMode === "admin") {
				throwSuperadminUnsupported("DHCP static leases");
			}
			const id = String(args.id ?? "");
			const current = getCurrentDhcpState();
			useRouterStore.setState({
				dhcpState: {
					...current,
					staticLeases: current.staticLeases.filter((lease) => lease.id !== id),
				},
				dhcpStatus: "ready",
				dhcpError: null,
			});
			return { handled: true };
		}
		case "get_wifi_rf_configs": {
			return { handled: true, result: getCurrentWifiRfConfigs() };
		}
		case "update_wifi_rf_config": {
			const p = args.payload as WifiRadioRfPayload;
			const current = getCurrentWifiRfConfigs();
			const next = current.map((radio) =>
				radio.id === p.id
					? {
							...radio,
							autoChannel: p.autoChannel,
							autoChannelSkipDfs: p.autoChannelSkipDfs,
							channel: p.channel,
							bandwidth: p.bandwidth,
							txPowerPercent: p.txPowerPercent,
						}
					: radio,
			);
			useRouterStore.setState({
				wifiRfConfigs: next,
				wifiRfStatus: "ready",
				wifiRfError: null,
			});
			return { handled: true };
		}
		case "get_router_security_state": {
			if (privilegeMode === "admin") {
				throwSuperadminUnsupported("Firewall, DMZ, and UPnP controls");
			}
			return { handled: true, result: getCurrentSecurityState() };
		}
		case "update_dmz_config": {
			if (privilegeMode === "admin") {
				throwSuperadminUnsupported("DMZ Host configuration");
			}
			const p = args.payload as DmzPayload;
			const current = getCurrentSecurityState();
			useRouterStore.setState({
				securityState: {
					...current,
					dmz: {
						...current.dmz,
						enabled: p.enabled,
						internalClient: p.internalClient.trim(),
					},
				},
				securityStatus: "ready",
				securityError: null,
			});
			return { handled: true };
		}
		case "update_firewall_config": {
			if (privilegeMode === "admin") {
				throwSuperadminUnsupported("Firewall & Anti-DoS configuration");
			}
			const p = args.payload as FirewallConfigPayload;
			const current = getCurrentSecurityState();
			useRouterStore.setState({
				securityState: {
					...current,
					firewall: {
						enabled: p.enabled,
						level: p.level,
						dosEnabled: p.dosEnabled,
						dosThreshold: p.dosThreshold,
					},
				},
				securityStatus: "ready",
				securityError: null,
			});
			return { handled: true };
		}
		case "update_upnp_config": {
			if (privilegeMode === "admin") {
				throwSuperadminUnsupported("UPnP IGD configuration");
			}
			const p = args.payload as UpnpConfigPayload;
			const current = getCurrentSecurityState();
			useRouterStore.setState({
				securityState: {
					...current,
					upnp: {
						enabled: p.enabled,
						advertisementPeriodMinutes: p.advertisementPeriodMinutes,
						ttl: p.ttl,
					},
				},
				securityStatus: "ready",
				securityError: null,
			});
			return { handled: true };
		}
		default:
			return { handled: false };
	}
}
