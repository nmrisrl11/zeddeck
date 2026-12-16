import { useId } from "react";

import { Label } from "@/components/ui/label";
import {
	BOTH_PRIMARY_SSID_TARGET,
	buildPairedRuleName,
	formatWlanFilterModeLabel,
} from "@/features/parental/wlan-mac-helpers";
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
	essidById: ReadonlyMap<string, string>;
	canPairBoth: boolean;
	primary24g: WlanMacFilterPolicy | undefined;
	primary5g: WlanMacFilterPolicy | undefined;
	disabled: boolean;
	error?: string;
	onChange: (value: string) => void;
}

export function WlanSsidSelectField({
	value,
	ruleName,
	policies,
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

	return (
		<div className="space-y-1.5">
			<Label htmlFor={selectId} className="text-xs font-medium text-foreground">
				Target Wi-Fi SSID
			</Label>
			<select
				id={selectId}
				value={value}
				disabled={disabled || policies.length === 0}
				aria-invalid={Boolean(error)}
				aria-describedby={error ? errorId : undefined}
				onChange={(event) => onChange(event.target.value)}
				className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/60 disabled:opacity-50"
			>
				{canPairBoth ? (
					<option value={BOTH_PRIMARY_SSID_TARGET}>
						Both primary bands (2.4G {primary24g?.alias} + 5G {primary5g?.alias})
					</option>
				) : null}
				{policies.map((policy) => {
					const essid = essidById.get(policy.ssidId);
					return (
						<option key={policy.ssidId} value={policy.ssidId}>
							{policy.alias} ({policy.band}
							{essid ? ` · ${essid}` : ""}) — {formatWlanFilterModeLabel(policy.mode)}
						</option>
					);
				})}
			</select>
			{isBothSelected && ruleName.trim().length > 0 ? (
				<p className="font-mono text-[11px] wrap-anywhere text-muted-foreground">
					Creates &ldquo;{buildPairedRuleName(ruleName, "-A")}&rdquo; ({primary24g.alias}) and
					&ldquo;{buildPairedRuleName(ruleName, "-B")}&rdquo; ({primary5g.alias}).
				</p>
			) : null}
			{error ? (
				<p id={errorId} role="alert" className="text-xs text-destructive">
					{error}
				</p>
			) : null}
		</div>
	);
}
