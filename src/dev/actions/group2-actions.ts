import { ensureDemoConnected, focusAffectedView } from "@/dev/actions/session-actions";
import { syncDevWave2State } from "@/dev/ipc/wave2-handlers";
import { buildRouterStatus, getDevicesForPreset } from "@/dev/scenarios/devices";
import {
	createRouterDiagnosticMockResult,
	DEFAULT_SIM_ROUTER_LOGS,
} from "@/dev/scenarios/diagnostics";
import {
	DEFAULT_SIM_DDNS_CONFIG,
	DEFAULT_SIM_DHCP_STATE,
	DEFAULT_SIM_PORT_FORWARDING,
	DEFAULT_SIM_SECURITY_STATE,
	DEFAULT_SIM_URL_FILTER_STATE,
	DEFAULT_SIM_WIFI_RF_CONFIGS,
} from "@/dev/scenarios/network";
import {
	WORST_CASE_DDNS_CONFIG,
	WORST_CASE_DEVICE_LABELS,
	WORST_CASE_DHCP_STATE,
	WORST_CASE_PORT_FORWARDING,
	WORST_CASE_ROUTER_LOGS,
	WORST_CASE_URL_FILTER,
} from "@/dev/scenarios/stress";
import { setDeviceLabel } from "@/lib/device-labels";
import { useRouterStore } from "@/stores/router-store";
import type {
	FirewallLevel,
	RouterLogState,
	RouterSecurityState,
	WifiRadioRfConfig,
} from "@/types/router";

export type DhcpSimAction = "seed" | "clear" | "toggleUnsupported";
export type WifiRfSimAction = "auto" | "manual80" | "toggleUnsupported";
export type PortForwardingSimAction = "seed" | "clear" | "toggleUnsupported";
export type UrlFilterSimAction = "seed" | "clear" | "toggleWhitelist" | "toggleUnsupported";
export type SecuritySimAction = "toggleDmz" | "cycleFirewall" | "toggleUpnp" | "toggleUnsupported";
export type DdnsSimAction = "cycleStatus" | "toggleUnsupported";
export type RouterDiagSimAction = "normal" | "slowLoss" | "toggleUnsupported";
export type RouterLogsSimAction = "normal" | "errorBurst" | "empty" | "toggleUnsupported";

const FIREWALL_CYCLE: readonly FirewallLevel[] = ["high", "medium", "low"];
const DDNS_STATUS_CYCLE = ["Connected", "Disconnected", "Authentication Failed"] as const;

const ERROR_BURST_ENTRIES: readonly string[] = [
	"2026-12-17 22:10:01 [ERROR] firewall: SYN flood threshold exceeded from 198.51.100.88 (251/3s)",
	"2026-12-17 22:10:03 [ERROR] pppd: LCP echo timeout on WAN interface 1_INTERNET_R_VID_1030",
	"2026-12-17 22:10:08 [WARN] ddns: Dynamic DNS update retry scheduled in 60s",
	"2026-12-17 22:10:14 [ERROR] wlan5g: DFS radar event on channel 52; switching to channel 149",
	"2026-12-17 22:10:20 [INFO] system: Automatic link recovery completed",
];

function clone<T>(value: T): T {
	return structuredClone(value);
}

export function applyDhcpSimAction(action: DhcpSimAction): void {
	if (!ensureDemoConnected()) return;
	const state = useRouterStore.getState();

	if (action === "toggleUnsupported") {
		const nextUnsupported = state.dhcpStatus !== "unsupported";
		useRouterStore.setState({
			dhcpState: nextUnsupported ? null : clone(DEFAULT_SIM_DHCP_STATE),
			dhcpStatus: nextUnsupported ? "unsupported" : "ready",
			dhcpError: null,
		});
	} else if (action === "clear") {
		const pool = state.dhcpState?.pool ?? DEFAULT_SIM_DHCP_STATE.pool;
		useRouterStore.setState({
			dhcpState: { pool: clone(pool), staticLeases: [] },
			dhcpStatus: "ready",
			dhcpError: null,
		});
	} else {
		useRouterStore.setState({
			dhcpState: clone(DEFAULT_SIM_DHCP_STATE),
			dhcpStatus: "ready",
			dhcpError: null,
		});
	}
	focusAffectedView("devices", "DHCP");
}

export function applyWifiRfSimAction(action: WifiRfSimAction): void {
	if (!ensureDemoConnected()) return;
	const state = useRouterStore.getState();

	if (action === "toggleUnsupported") {
		const nextUnsupported = state.wifiRfStatus !== "unsupported";
		useRouterStore.setState({
			wifiRfConfigs: nextUnsupported
				? []
				: (clone(DEFAULT_SIM_WIFI_RF_CONFIGS) as WifiRadioRfConfig[]),
			wifiRfStatus: nextUnsupported ? "unsupported" : "ready",
			wifiRfError: null,
		});
	} else if (action === "manual80") {
		const manual: WifiRadioRfConfig[] = [
			{
				...clone(DEFAULT_SIM_WIFI_RF_CONFIGS[0]),
				autoChannel: false,
				channel: "11",
				bandwidth: "20MHz",
				txPowerPercent: 80,
			},
			{
				...clone(DEFAULT_SIM_WIFI_RF_CONFIGS[1]),
				autoChannel: false,
				autoChannelSkipDfs: false,
				channel: "149",
				bandwidth: "80MHz",
				txPowerPercent: 100,
			},
		];
		useRouterStore.setState({ wifiRfConfigs: manual, wifiRfStatus: "ready", wifiRfError: null });
	} else {
		useRouterStore.setState({
			wifiRfConfigs: clone(DEFAULT_SIM_WIFI_RF_CONFIGS) as WifiRadioRfConfig[],
			wifiRfStatus: "ready",
			wifiRfError: null,
		});
	}
	focusAffectedView("wifi", "Radio & Advanced");
}

export function applyPortForwardingSimAction(action: PortForwardingSimAction): void {
	if (!ensureDemoConnected()) return;
	const state = useRouterStore.getState();

	if (action === "toggleUnsupported") {
		const nextUnsupported = state.portForwardingStatus !== "unsupported";
		useRouterStore.setState({
			portForwardingRules: nextUnsupported ? [] : clone([...DEFAULT_SIM_PORT_FORWARDING]),
			portForwardingStatus: nextUnsupported ? "unsupported" : "ready",
			portForwardingError: null,
		});
	} else if (action === "clear") {
		useRouterStore.setState({
			portForwardingRules: [],
			portForwardingStatus: "ready",
			portForwardingError: null,
		});
	} else {
		useRouterStore.setState({
			portForwardingRules: clone([...DEFAULT_SIM_PORT_FORWARDING]),
			portForwardingStatus: "ready",
			portForwardingError: null,
		});
	}
	focusAffectedView("parental", "Port Forwarding");
}

export function applyUrlFilterSimAction(action: UrlFilterSimAction): void {
	if (!ensureDemoConnected()) return;
	const state = useRouterStore.getState();

	if (action === "toggleUnsupported") {
		const nextUnsupported = state.urlFilterStatus !== "unsupported";
		const nextState = nextUnsupported ? null : clone(DEFAULT_SIM_URL_FILTER_STATE);
		syncDevWave2State({
			...(nextState ? { urlFilter: nextState } : {}),
			unsupported: { urlFilter: nextUnsupported },
		});
		useRouterStore.setState({
			urlFilterState: nextState,
			urlFilterStatus: nextUnsupported ? "unsupported" : "ready",
			urlFilterError: null,
		});
	} else if (action === "clear") {
		const base = state.urlFilterState ?? DEFAULT_SIM_URL_FILTER_STATE;
		const nextState = { ...clone(base), rules: [] };
		syncDevWave2State({ urlFilter: nextState, unsupported: { urlFilter: false } });
		useRouterStore.setState({
			urlFilterState: nextState,
			urlFilterStatus: "ready",
			urlFilterError: null,
		});
	} else if (action === "toggleWhitelist") {
		const base = state.urlFilterState ?? DEFAULT_SIM_URL_FILTER_STATE;
		const nextMode = base.mode === "whitelist" ? "blacklist" : "whitelist";
		const nextState = {
			...clone(base),
			enabled: true,
			mode: nextMode as "blacklist" | "whitelist",
		};
		syncDevWave2State({ urlFilter: nextState, unsupported: { urlFilter: false } });
		useRouterStore.setState({
			urlFilterState: nextState,
			urlFilterStatus: "ready",
			urlFilterError: null,
		});
	} else {
		const nextState = clone(DEFAULT_SIM_URL_FILTER_STATE);
		syncDevWave2State({ urlFilter: nextState, unsupported: { urlFilter: false } });
		useRouterStore.setState({
			urlFilterState: nextState,
			urlFilterStatus: "ready",
			urlFilterError: null,
		});
	}
	focusAffectedView("parental", "URL Filter");
}

export function applySecuritySimAction(action: SecuritySimAction): void {
	if (!ensureDemoConnected()) return;
	const state = useRouterStore.getState();

	if (action === "toggleUnsupported") {
		const nextUnsupported = state.securityStatus !== "unsupported";
		useRouterStore.setState({
			securityState: nextUnsupported ? null : clone(DEFAULT_SIM_SECURITY_STATE),
			securityStatus: nextUnsupported ? "unsupported" : "ready",
			securityError: null,
		});
	} else {
		const current: RouterSecurityState = clone(state.securityState ?? DEFAULT_SIM_SECURITY_STATE);
		if (action === "toggleDmz") {
			const nextEnabled = !current.dmz.enabled;
			current.dmz = {
				...current.dmz,
				enabled: nextEnabled,
				internalClient: nextEnabled ? current.dmz.internalClient || "192.168.1.40" : "",
			};
		} else if (action === "cycleFirewall") {
			const idx = FIREWALL_CYCLE.indexOf(current.firewall.level);
			current.firewall = {
				...current.firewall,
				enabled: true,
				level: FIREWALL_CYCLE[(idx + 1) % FIREWALL_CYCLE.length],
			};
		} else if (action === "toggleUpnp") {
			current.upnp = { ...current.upnp, enabled: !current.upnp.enabled };
		}
		useRouterStore.setState({
			securityState: current,
			securityStatus: "ready",
			securityError: null,
		});
	}
	focusAffectedView("parental", "Security");
}

export function applyDdnsSimAction(action: DdnsSimAction): void {
	if (!ensureDemoConnected()) return;
	const state = useRouterStore.getState();

	if (action === "toggleUnsupported") {
		const nextUnsupported = state.ddnsStatus !== "unsupported";
		const nextCfg = nextUnsupported ? null : clone(DEFAULT_SIM_DDNS_CONFIG);
		syncDevWave2State({
			...(nextCfg ? { ddnsConfig: nextCfg } : {}),
			unsupported: { ddns: nextUnsupported },
		});
		useRouterStore.setState({
			ddnsConfig: nextCfg,
			ddnsStatus: nextUnsupported ? "unsupported" : "ready",
			ddnsError: null,
		});
	} else {
		const base = clone(state.ddnsConfig ?? DEFAULT_SIM_DDNS_CONFIG);
		const curIdx = DDNS_STATUS_CYCLE.indexOf(base.status as (typeof DDNS_STATUS_CYCLE)[number]);
		const nextStatus = DDNS_STATUS_CYCLE[(curIdx + 1) % DDNS_STATUS_CYCLE.length];
		const isEnabled = nextStatus !== "Disconnected";
		const nextCfg = {
			...base,
			enabled: isEnabled,
			status: nextStatus,
			username: base.username || "demo-ddns",
			domainName: base.domainName || "home.example.net",
			hasPassword: isEnabled || base.hasPassword,
		};
		syncDevWave2State({ ddnsConfig: nextCfg, unsupported: { ddns: false } });
		useRouterStore.setState({
			ddnsConfig: nextCfg,
			ddnsStatus: "ready",
			ddnsError: null,
		});
	}
	focusAffectedView("parental", "Security");
}

export function applyRouterDiagSimAction(action: RouterDiagSimAction): void {
	if (!ensureDemoConnected()) return;
	const state = useRouterStore.getState();

	if (action === "toggleUnsupported") {
		const nextUnsupported = !state.routerDiagnosticUnsupported;
		syncDevWave2State({ unsupported: { routerDiag: nextUnsupported } });
		useRouterStore.setState({
			routerDiagnosticUnsupported: nextUnsupported,
			routerDiagnosticError: null,
			...(nextUnsupported ? { routerDiagnosticResult: null } : {}),
		});
	} else if (action === "slowLoss") {
		syncDevWave2State({ unsupported: { routerDiag: false } });
		useRouterStore.setState({
			routerDiagnosticUnsupported: false,
			routerDiagnosticError: null,
			routerDiagnosticResult: {
				kind: "ping",
				target: "203.0.113.10",
				completed: true,
				durationMs: 4_820,
				output: [
					"PING 203.0.113.10 (56 data bytes):",
					"Request timed out for seq 0",
					"64 bytes from 203.0.113.10: seq=1 ttl=51 time=168.4 ms",
					"Request timed out for seq 2",
					"Request timed out for seq 3",
					"4 packets transmitted, 1 packets received, 75% packet loss",
				].join("\n"),
			},
		});
	} else {
		syncDevWave2State({ unsupported: { routerDiag: false } });
		useRouterStore.setState({
			routerDiagnosticUnsupported: false,
			routerDiagnosticError: null,
			routerDiagnosticResult: createRouterDiagnosticMockResult({ kind: "ping", target: "1.1.1.1" }),
		});
	}
	focusAffectedView("system", "Diagnostics");
}

export function applyRouterLogsSimAction(action: RouterLogsSimAction): void {
	if (!ensureDemoConnected()) return;
	const state = useRouterStore.getState();

	if (action === "toggleUnsupported") {
		const nextUnsupported = state.routerLogsStatus !== "unsupported";
		const nextLogs = nextUnsupported ? null : clone(DEFAULT_SIM_ROUTER_LOGS);
		syncDevWave2State({
			...(nextLogs ? { routerLogs: nextLogs } : {}),
			unsupported: { routerLogs: nextUnsupported },
		});
		useRouterStore.setState({
			routerLogs: nextLogs,
			routerLogsStatus: nextUnsupported ? "unsupported" : "ready",
			routerLogsError: null,
		});
	} else if (action === "errorBurst") {
		const nextLogs: RouterLogState = {
			enabled: true,
			level: 3,
			entries: [...ERROR_BURST_ENTRIES],
			rawText: ERROR_BURST_ENTRIES.join("\n"),
		};
		syncDevWave2State({ routerLogs: nextLogs, unsupported: { routerLogs: false } });
		useRouterStore.setState({
			routerLogs: nextLogs,
			routerLogsStatus: "ready",
			routerLogsError: null,
		});
	} else if (action === "empty") {
		const nextLogs: RouterLogState = { enabled: true, level: 6, entries: [], rawText: "" };
		syncDevWave2State({ routerLogs: nextLogs, unsupported: { routerLogs: false } });
		useRouterStore.setState({
			routerLogs: nextLogs,
			routerLogsStatus: "ready",
			routerLogsError: null,
		});
	} else {
		const nextLogs = clone(DEFAULT_SIM_ROUTER_LOGS);
		syncDevWave2State({ routerLogs: nextLogs, unsupported: { routerLogs: false } });
		useRouterStore.setState({
			routerLogs: nextLogs,
			routerLogsStatus: "ready",
			routerLogsError: null,
		});
	}
	focusAffectedView("system", "Logs");
}

/**
 * Seeds worst-case long/non-Latin/unbreakable data across Devices AND every
 * Group 2 view (DHCP, Port Forwarding, URL Filter, DDNS, Router Syslog) in one click.
 */
export function applyWorstCaseStressPreset(): void {
	if (!ensureDemoConnected()) return;
	const devices = getDevicesForPreset("worstCase");
	for (const [mac, label] of Object.entries(WORST_CASE_DEVICE_LABELS)) {
		setDeviceLabel(mac, label);
	}
	const dash = useRouterStore.getState().dashboard;
	if (!dash) return;

	const urlFilter = clone(WORST_CASE_URL_FILTER);
	const ddnsConfig = clone(WORST_CASE_DDNS_CONFIG);
	const routerLogs = clone(WORST_CASE_ROUTER_LOGS);
	syncDevWave2State({
		urlFilter,
		ddnsConfig,
		routerLogs,
		unsupported: { urlFilter: false, ddns: false, routerDiag: false, routerLogs: false },
	});

	useRouterStore.setState({
		dashboard: {
			...dash,
			devices,
			status: buildRouterStatus(devices, {
				cpuUsagePercent: dash.status.cpuUsagePercent,
				memoryUsagePercent: dash.status.memoryUsagePercent,
				uptimeSeconds: dash.status.uptimeSeconds,
			}),
		},
		dhcpState: clone(WORST_CASE_DHCP_STATE),
		dhcpStatus: "ready",
		dhcpError: null,
		portForwardingRules: clone([...WORST_CASE_PORT_FORWARDING]),
		portForwardingStatus: "ready",
		portForwardingError: null,
		urlFilterState: urlFilter,
		urlFilterStatus: "ready",
		urlFilterError: null,
		ddnsConfig,
		ddnsStatus: "ready",
		ddnsError: null,
		routerLogs,
		routerLogsStatus: "ready",
		routerLogsError: null,
	});
}
