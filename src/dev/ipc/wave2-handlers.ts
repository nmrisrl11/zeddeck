import type { DevPrivilegeMode } from "@/dev/ipc/network-handlers";
import {
	createRouterDiagnosticMockResult,
	DEFAULT_SIM_ROUTER_LOGS,
} from "@/dev/scenarios/diagnostics";
import { DEFAULT_SIM_DDNS_CONFIG, DEFAULT_SIM_URL_FILTER_STATE } from "@/dev/scenarios/network";
import type {
	DdnsConfig,
	DdnsUpdatePayload,
	RouterDiagnosticRequest,
	RouterLogState,
	UrlFilterPolicyPayload,
	UrlFilterRule,
	UrlFilterRulePayload,
	UrlFilterState,
} from "@/types/router";

let nextUrlRuleId = 900;
let simUrlFilter: UrlFilterState = structuredClone(DEFAULT_SIM_URL_FILTER_STATE);
let simDdnsConfig: DdnsConfig = structuredClone(DEFAULT_SIM_DDNS_CONFIG);
let simRouterLogs: RouterLogState = structuredClone(DEFAULT_SIM_ROUTER_LOGS);

export interface DevWave2UnsupportedFlags {
	urlFilter: boolean;
	ddns: boolean;
	routerDiag: boolean;
	routerLogs: boolean;
}

let simUnsupported: DevWave2UnsupportedFlags = {
	urlFilter: false,
	ddns: false,
	routerDiag: false,
	routerLogs: false,
};

function clone<T>(value: T): T {
	return structuredClone(value);
}

function throwSuperadminUnsupported(feature: string): never {
	throw {
		code: "unsupportedPrivilege",
		message: `${feature} requires superadmin (adminpldt) access on PLDT ZTE F670L.`,
	};
}

export function resetDevWave2State(): void {
	simUrlFilter = clone(DEFAULT_SIM_URL_FILTER_STATE);
	simDdnsConfig = clone(DEFAULT_SIM_DDNS_CONFIG);
	simRouterLogs = clone(DEFAULT_SIM_ROUTER_LOGS);
	simUnsupported = { urlFilter: false, ddns: false, routerDiag: false, routerLogs: false };
}

export function syncDevWave2State(patch: {
	urlFilter?: UrlFilterState;
	ddnsConfig?: DdnsConfig;
	routerLogs?: RouterLogState;
	unsupported?: Partial<DevWave2UnsupportedFlags>;
}): void {
	if (patch.urlFilter) simUrlFilter = clone(patch.urlFilter);
	if (patch.ddnsConfig) simDdnsConfig = clone(patch.ddnsConfig);
	if (patch.routerLogs) simRouterLogs = clone(patch.routerLogs);
	if (patch.unsupported) simUnsupported = { ...simUnsupported, ...patch.unsupported };
}

export function dispatchDevWave2Command(
	cmd: string,
	args: Record<string, unknown>,
	privilegeMode: DevPrivilegeMode = "adminpldt",
): { handled: boolean; result?: unknown } {
	switch (cmd) {
		case "get_url_filter_state": {
			if (privilegeMode === "admin" || simUnsupported.urlFilter) {
				throwSuperadminUnsupported("URL Filtering");
			}
			return { handled: true, result: clone(simUrlFilter) };
		}
		case "set_url_filter_policy": {
			if (privilegeMode === "admin" || simUnsupported.urlFilter) {
				throwSuperadminUnsupported("URL Filtering");
			}
			const p = args.payload as UrlFilterPolicyPayload;
			simUrlFilter = {
				...simUrlFilter,
				enabled: p.enabled,
				mode: p.mode,
			};
			return { handled: true };
		}
		case "save_url_filter_rule": {
			if (privilegeMode === "admin" || simUnsupported.urlFilter) {
				throwSuperadminUnsupported("URL Filtering");
			}
			const p = args.payload as UrlFilterRulePayload;
			const nextRules: UrlFilterRule[] =
				p.id === null
					? [
							...simUrlFilter.rules,
							{
								id: `IGD.FWURL.SIM${nextUrlRuleId++}`,
								name: p.name.trim(),
								url: p.url.trim(),
							},
						]
					: simUrlFilter.rules.map((rule) =>
							rule.id === p.id ? { ...rule, name: p.name.trim(), url: p.url.trim() } : rule,
						);
			simUrlFilter = { ...simUrlFilter, rules: nextRules };
			return { handled: true };
		}
		case "delete_url_filter_rule": {
			if (privilegeMode === "admin" || simUnsupported.urlFilter) {
				throwSuperadminUnsupported("URL Filtering");
			}
			const id = String(args.id ?? "");
			simUrlFilter = {
				...simUrlFilter,
				rules: simUrlFilter.rules.filter((rule) => rule.id !== id),
			};
			return { handled: true };
		}
		case "run_router_diagnostic": {
			if (privilegeMode === "admin" || simUnsupported.routerDiag) {
				throwSuperadminUnsupported("Router-side network diagnostics");
			}
			const request = args.request as RouterDiagnosticRequest;
			return { handled: true, result: createRouterDiagnosticMockResult(request) };
		}
		case "get_router_logs": {
			if (privilegeMode === "admin" || simUnsupported.routerLogs) {
				throwSuperadminUnsupported("Router system logs");
			}
			return { handled: true, result: clone(simRouterLogs) };
		}
		case "get_ddns_config": {
			if (privilegeMode === "admin" || simUnsupported.ddns) {
				throwSuperadminUnsupported("Dynamic DNS (DDNS)");
			}
			return { handled: true, result: clone(simDdnsConfig) };
		}
		case "update_ddns_config": {
			if (privilegeMode === "admin" || simUnsupported.ddns) {
				throwSuperadminUnsupported("Dynamic DNS (DDNS)");
			}
			const p = args.payload as DdnsUpdatePayload;
			const hasNewPassword = typeof p.password === "string" && p.password.length > 0;
			simDdnsConfig = {
				...simDdnsConfig,
				enabled: p.enabled,
				provider: p.provider.trim() || simDdnsConfig.provider,
				username: p.username.trim(),
				domainName: p.domainName.trim(),
				status: p.enabled ? "Connected" : "Disconnected",
				hasPassword: hasNewPassword ? true : simDdnsConfig.hasPassword,
			};
			return { handled: true };
		}
		default:
			return { handled: false };
	}
}
