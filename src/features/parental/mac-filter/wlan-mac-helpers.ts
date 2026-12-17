import {
	clampUtf8Bytes,
	MAX_RULE_NAME_BYTES,
} from "@/features/parental/scheduled-blocking/parental-schedule";
import { normalizeMac } from "@/lib/device-labels";
import type {
	ParentalControlRule,
	WifiBand,
	WifiNetwork,
	WlanMacFilterMode,
	WlanMacFilterPolicy,
	WlanMacFilterRule,
	WlanMacFilterState,
} from "@/types/router";

export interface WlanMacModeOption {
	readonly value: WlanMacFilterMode;
	readonly label: string;
}

export const WLAN_MAC_MODE_OPTIONS: readonly WlanMacModeOption[] = [
	{ value: "disabled", label: "No Filter" },
	{ value: "ban", label: "Black List" },
	{ value: "allow", label: "White List" },
] as const;

export const BOTH_PRIMARY_SSID_TARGET = "__both_primary__";

export function formatWlanFilterModeLabel(mode: WlanMacFilterMode): string {
	switch (mode) {
		case "disabled":
			return "No Filter";
		case "ban":
			return "Black List";
		case "allow":
			return "White List";
	}
}

export interface PartitionedWlanPolicies {
	primary: WlanMacFilterPolicy[];
	secondary: WlanMacFilterPolicy[];
	primary24g: WlanMacFilterPolicy | undefined;
	primary5g: WlanMacFilterPolicy | undefined;
}

function isPrimaryAliasOrId(policy: WlanMacFilterPolicy): boolean {
	const aliasUpper = policy.alias.trim().toUpperCase();
	const idUpper = policy.ssidId.trim().toUpperCase();
	return (
		aliasUpper === "SSID1" ||
		aliasUpper === "SSID5" ||
		idUpper.endsWith(".AP1") ||
		idUpper.endsWith(".AP5") ||
		idUpper.endsWith("WLAN1") ||
		idUpper.endsWith("WLAN5")
	);
}

export function partitionWlanPolicies(
	policies: readonly WlanMacFilterPolicy[],
	wifiNetworks: readonly WifiNetwork[],
): PartitionedWlanPolicies {
	const enabledIds = new Set(wifiNetworks.filter((n) => n.enabled).map((n) => n.id));
	const primary24g =
		policies.find((p) => p.band === "2.4G" && isPrimaryAliasOrId(p)) ??
		policies.find((p) => p.band === "2.4G");
	const primary5g =
		policies.find((p) => p.band === "5G" && isPrimaryAliasOrId(p)) ??
		policies.find((p) => p.band === "5G");

	const primary: WlanMacFilterPolicy[] = [];
	const secondary: WlanMacFilterPolicy[] = [];
	for (const policy of policies) {
		const isPrimary =
			policy === primary24g ||
			policy === primary5g ||
			isPrimaryAliasOrId(policy) ||
			enabledIds.has(policy.ssidId) ||
			policy.mode !== "disabled";
		(isPrimary ? primary : secondary).push(policy);
	}
	return { primary, secondary, primary24g, primary5g };
}

export function inferRuleBand(
	rule: Pick<WlanMacFilterRule, "ssidId" | "ssidAlias">,
	policyById: ReadonlyMap<string, WlanMacFilterPolicy>,
): WifiBand {
	const matched = policyById.get(rule.ssidId);
	if (matched) return matched.band;
	const combined = `${rule.ssidAlias} ${rule.ssidId}`.toUpperCase();
	return /[5-8]\b/.test(combined) || combined.includes("5G") ? "5G" : "2.4G";
}

export function buildPairedRuleName(baseName: string, suffix: "-A" | "-B"): string {
	const clamped = clampUtf8Bytes(baseName.trim(), MAX_RULE_NAME_BYTES - suffix.length);
	return `${clamped.length > 0 ? clamped : "Device"}${suffix}`;
}

function indexRulesByMac(rules: readonly WlanMacFilterRule[]): Map<string, WlanMacFilterRule[]> {
	const map = new Map<string, WlanMacFilterRule[]>();
	for (const rule of rules) {
		const mac = normalizeMac(rule.macAddress);
		if (!mac) continue;
		const existing = map.get(mac);
		if (existing) existing.push(rule);
		else map.set(mac, [rule]);
	}
	return map;
}

export function buildActiveWlanBanRulesByMac(
	state: WlanMacFilterState | null,
): Map<string, WlanMacFilterRule[]> {
	if (!state) return new Map();
	const banned = new Set(state.policies.filter((p) => p.mode === "ban").map((p) => p.ssidId));
	if (banned.size === 0) return new Map();
	return indexRulesByMac(state.rules.filter((r) => banned.has(r.ssidId)));
}

export function buildAllWlanRulesByMac(
	state: WlanMacFilterState | null,
): Map<string, WlanMacFilterRule[]> {
	return state ? indexRulesByMac(state.rules) : new Map();
}

export function isDeviceBlockedByAny(
	parentalRule: ParentalControlRule | undefined,
	wlanBanRules: readonly WlanMacFilterRule[] | undefined,
): boolean {
	return Boolean(parentalRule?.enabled) || (wlanBanRules !== undefined && wlanBanRules.length > 0);
}

export function formatDeviceBlockTooltip(
	parentalRule: ParentalControlRule | undefined,
	wlanBanRules: readonly WlanMacFilterRule[] | undefined,
): string {
	const hasWlan = Boolean(wlanBanRules && wlanBanRules.length > 0);
	const hasParental = Boolean(parentalRule?.enabled);
	if (hasWlan && hasParental) return "Remove Wi-Fi Blacklist and scheduled block";
	if (hasWlan) return "Remove Wi-Fi Blacklist MAC rule";
	return hasParental
		? "Disable scheduled internet block"
		: "Block device via Wi-Fi Blacklist or schedule";
}

export function areWlanRulesEqual(
	a: readonly WlanMacFilterRule[] | undefined,
	b: readonly WlanMacFilterRule[] | undefined,
): boolean {
	if (a === b) return true;
	const len = a?.length ?? 0;
	if (len !== (b?.length ?? 0)) return false;
	if (!a || !b) return true;
	for (let i = 0; i < len; i += 1) {
		if (
			a[i].id !== b[i].id ||
			a[i].name !== b[i].name ||
			a[i].ssidId !== b[i].ssidId ||
			a[i].ssidAlias !== b[i].ssidAlias ||
			a[i].macAddress !== b[i].macAddress
		) {
			return false;
		}
	}
	return true;
}
