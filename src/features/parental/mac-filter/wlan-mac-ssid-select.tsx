import { useId } from "react";

import { Label } from "@/components/ui/label";
import {
	Select,
	SelectContent,
	SelectGroup,
	SelectItem,
	SelectLabel,
	SelectSeparator,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import {
	BOTH_PRIMARY_SSID_TARGET,
	buildPairedRuleName,
	formatWlanFilterModeLabel,
} from "@/features/parental/mac-filter/wlan-mac-helpers";
import { validateMacAddress, validateWlanMacFilterRule } from "@/lib/validators";
import type { WlanMacFilterPolicy, WlanMacFilterRulePayload } from "@/types/router";

export interface WlanRuleFormErrors {
	name?: string;
	macAddress?: string;
	ssidId?: string;
}

export function buildWlanRulePayloads(params: {
	editingId: string | null;
	name: string;
	macAddress: string;
	targetSsid: string;
	primary24g: WlanMacFilterPolicy | undefined;
	primary5g: WlanMacFilterPolicy | undefined;
}): { ok: true; payloads: WlanMacFilterRulePayload[] } | { ok: false; errors: WlanRuleFormErrors } {
	const errors: WlanRuleFormErrors = {};
	const macCheck = validateMacAddress(params.macAddress);
	if (!macCheck.valid) errors.macAddress = macCheck.error;
	const mac = macCheck.valid ? macCheck.value : params.macAddress;

	if (params.targetSsid === BOTH_PRIMARY_SSID_TARGET && params.primary24g && params.primary5g) {
		const base = params.name.trim();
		if (!base) {
			errors.name = "Rule name cannot be empty.";
			return { ok: false, errors };
		}
		const a = validateWlanMacFilterRule({
			id: null,
			name: buildPairedRuleName(base, "-A"),
			ssidId: params.primary24g.ssidId,
			macAddress: mac,
		});
		const b = validateWlanMacFilterRule({
			id: null,
			name: buildPairedRuleName(base, "-B"),
			ssidId: params.primary5g.ssidId,
			macAddress: mac,
		});
		if (!a.valid) errors.name = a.error;
		else if (!b.valid) errors.name = b.error;
		if (errors.name || errors.macAddress || !a.valid || !b.valid) return { ok: false, errors };
		return { ok: true, payloads: [a.value, b.value] };
	}

	if (!params.targetSsid.trim()) errors.ssidId = "Select a target Wi-Fi SSID.";
	const checked = validateWlanMacFilterRule({
		id: params.editingId,
		name: params.name,
		ssidId: params.targetSsid,
		macAddress: mac,
	});
	if (!checked.valid && !errors.macAddress && !errors.ssidId) errors.name = checked.error;
	if (errors.name || errors.macAddress || errors.ssidId || !checked.valid) {
		return { ok: false, errors };
	}
	return { ok: true, payloads: [checked.value] };
}

export interface WlanSsidSelectFieldProps {
	value: string;
	ruleName: string;
	policies: readonly WlanMacFilterPolicy[];
	primaryPolicies?: readonly WlanMacFilterPolicy[];
	secondaryPolicies?: readonly WlanMacFilterPolicy[];
	essidById: ReadonlyMap<string, string>;
	canPairBoth: boolean;
	primary24g: WlanMacFilterPolicy | undefined;
	primary5g: WlanMacFilterPolicy | undefined;
	disabled: boolean;
	error?: string;
	onChange: (value: string) => void;
}

function formatPolicyOptionLabel(
	policy: WlanMacFilterPolicy,
	essidById: ReadonlyMap<string, string>,
): string {
	const essid = essidById.get(policy.ssidId);
	return `${policy.alias} (${policy.band}${essid ? ` · ${essid}` : ""}) — ${formatWlanFilterModeLabel(policy.mode)}`;
}

export function WlanSsidSelectField({
	value,
	ruleName,
	policies,
	primaryPolicies,
	secondaryPolicies,
	essidById,
	canPairBoth,
	primary24g,
	primary5g,
	disabled,
	error,
	onChange,
}: WlanSsidSelectFieldProps) {
	const selectId = useId();
	const errorId = useId();
	const isBothSelected = value === BOTH_PRIMARY_SSID_TARGET && primary24g && primary5g;

	const primaryList = primaryPolicies ?? policies;
	const secondaryList = secondaryPolicies ?? [];
	const hasGroups = secondaryList.length > 0;

	return (
		<div className="space-y-1.5">
			<Label htmlFor={selectId} className="text-xs font-medium text-foreground">
				Target Wi-Fi SSID
			</Label>
			<Select
				value={value || undefined}
				disabled={disabled || policies.length === 0}
				onValueChange={onChange}
			>
				<SelectTrigger
					id={selectId}
					aria-invalid={Boolean(error)}
					aria-describedby={error ? errorId : undefined}
					className="w-full"
				>
					<SelectValue placeholder="Select a target Wi-Fi SSID" />
				</SelectTrigger>
				<SelectContent className="max-h-72">
					{canPairBoth ? (
						<>
							<SelectGroup>
								<SelectLabel>Quick Target</SelectLabel>
								<SelectItem value={BOTH_PRIMARY_SSID_TARGET}>
									Both primary bands (2.4G {primary24g?.alias} + 5G {primary5g?.alias})
								</SelectItem>
							</SelectGroup>
							{policies.length > 0 ? <SelectSeparator /> : null}
						</>
					) : null}

					{primaryList.length > 0 ? (
						<SelectGroup>
							<SelectLabel>{hasGroups ? "Primary SSIDs" : "Wi-Fi SSIDs"}</SelectLabel>
							{primaryList.map((policy) => (
								<SelectItem key={policy.ssidId} value={policy.ssidId}>
									{formatPolicyOptionLabel(policy, essidById)}
								</SelectItem>
							))}
						</SelectGroup>
					) : null}

					{hasGroups ? (
						<>
							{primaryList.length > 0 ? <SelectSeparator /> : null}
							<SelectGroup>
								<SelectLabel>Secondary SSIDs</SelectLabel>
								{secondaryList.map((policy) => (
									<SelectItem key={policy.ssidId} value={policy.ssidId}>
										{formatPolicyOptionLabel(policy, essidById)}
									</SelectItem>
								))}
							</SelectGroup>
						</>
					) : null}
				</SelectContent>
			</Select>
			{isBothSelected && ruleName.trim().length > 0 ? (
				<p className="font-mono text-[11px] wrap-anywhere text-muted-foreground">
					Creates &ldquo;{buildPairedRuleName(ruleName, "-A")}&rdquo; ({primary24g.alias}) and
					&ldquo;{buildPairedRuleName(ruleName, "-B")}&rdquo; ({primary5g.alias}).
				</p>
			) : null}
			{error ? (
				<p id={errorId} role="alert" className="text-xs text-destructive-text">
					{error}
				</p>
			) : null}
		</div>
	);
}
