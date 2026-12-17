import {
	ALL_DAYS_MASK,
	ALWAYS_END_TIME,
	ALWAYS_START_TIME,
	buildDefaultRuleName,
	toParentalControlPayload,
} from "@/features/parental/scheduled-blocking/parental-schedule";
import {
	buildPairedRuleName,
	partitionWlanPolicies,
} from "@/features/parental/mac-filter/wlan-mac-helpers";
import { validateMacAddress, validateWlanMacFilterRule } from "@/lib/validators";
import type {
	ConnectedDevice,
	ParentalControlPayload,
	ParentalControlRule,
	RouterErrorPayload,
	WifiNetwork,
	WlanMacFilterMode,
	WlanMacFilterPolicy,
	WlanMacFilterRule,
	WlanMacFilterRulePayload,
} from "@/types/router";

export type QuickBlockMethod = "wlan_blacklist" | "scheduled";

export interface QuickBlockTarget {
	device: ConnectedDevice;
	nickname: string | undefined;
	existingParentalRule: ParentalControlRule | undefined;
	existingWlanRules: readonly WlanMacFilterRule[];
	activeWlanBanRules: readonly WlanMacFilterRule[];
	mode: "block" | "unblock";
}

export interface QuickBlockExecutors {
	wlanPolicies: readonly WlanMacFilterPolicy[];
	wifiNetworks: readonly WifiNetwork[];
	onSaveParentalRule: (payload: ParentalControlPayload) => Promise<RouterErrorPayload | null>;
	onSaveWlanRule: (payload: WlanMacFilterRulePayload) => Promise<RouterErrorPayload | null>;
	onDeleteWlanRule: (id: string) => Promise<RouterErrorPayload | null>;
	onSetWlanPolicy: (ssidId: string, mode: WlanMacFilterMode) => Promise<RouterErrorPayload | null>;
}

/**
 * Resolves the primary SSIDs eligible for Wi-Fi Blacklist quick-blocking.
 * Never flips an SSID that is already in White List (`allow`) mode.
 */
export function getBlacklistTargetPolicies(
	policies: readonly WlanMacFilterPolicy[],
	wifiNetworks: readonly WifiNetwork[],
): WlanMacFilterPolicy[] {
	const { primary24g, primary5g } = partitionWlanPolicies(policies, wifiNetworks);
	const candidates: WlanMacFilterPolicy[] = [];
	if (primary24g && primary24g.mode !== "allow") candidates.push(primary24g);
	if (primary5g && primary5g.mode !== "allow" && primary5g !== primary24g) {
		candidates.push(primary5g);
	}
	return candidates;
}

export async function executeQuickBlock(
	target: QuickBlockTarget,
	method: QuickBlockMethod,
	executors: QuickBlockExecutors,
): Promise<RouterErrorPayload | null> {
	if (target.mode === "unblock") {
		for (const rule of target.activeWlanBanRules) {
			const err = await executors.onDeleteWlanRule(rule.id);
			if (err) return err;
		}
		if (target.existingParentalRule?.enabled) {
			const err = await executors.onSaveParentalRule(
				toParentalControlPayload(target.existingParentalRule, { enabled: false }),
			);
			if (err) return err;
		}
		return null;
	}

	const macCheck = validateMacAddress(target.device.macAddress);
	if (!macCheck.valid) {
		return { code: "validationError", message: macCheck.error };
	}

	if (method === "scheduled") {
		const payload: ParentalControlPayload = target.existingParentalRule
			? toParentalControlPayload(target.existingParentalRule, { enabled: true })
			: {
					id: null,
					name: buildDefaultRuleName(target.device, target.nickname),
					macAddress: macCheck.value,
					enabled: true,
					daysMask: ALL_DAYS_MASK,
					startTime: ALWAYS_START_TIME,
					endTime: ALWAYS_END_TIME,
				};
		return executors.onSaveParentalRule(payload);
	}

	const targetPolicies = getBlacklistTargetPolicies(executors.wlanPolicies, executors.wifiNetworks);
	if (targetPolicies.length === 0) {
		return {
			code: "validationError",
			message:
				"No primary Wi-Fi SSID is available for Black List mode. Use Scheduled Internet Block or update your SSID policies.",
		};
	}

	const existingSsidIds = new Set(target.existingWlanRules.map((r) => r.ssidId));
	const baseName = buildDefaultRuleName(target.device, target.nickname);
	const usePairedNames = targetPolicies.length > 1;

	for (let idx = 0; idx < targetPolicies.length; idx += 1) {
		const policy = targetPolicies[idx];
		if (!existingSsidIds.has(policy.ssidId)) {
			const ruleName = usePairedNames
				? buildPairedRuleName(baseName, idx === 0 ? "-A" : "-B")
				: baseName;
			const checked = validateWlanMacFilterRule({
				id: null,
				name: ruleName,
				ssidId: policy.ssidId,
				macAddress: macCheck.value,
			});
			if (!checked.valid) {
				return { code: "validationError", message: checked.error };
			}
			const saveErr = await executors.onSaveWlanRule(checked.value);
			if (saveErr) return saveErr;
		}

		if (policy.mode === "disabled") {
			const policyErr = await executors.onSetWlanPolicy(policy.ssidId, "ban");
			if (policyErr) return policyErr;
		}
	}

	return null;
}
