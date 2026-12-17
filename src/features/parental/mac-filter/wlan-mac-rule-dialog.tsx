import { useMemo, useState } from "react";
import { AlertCircleIcon, Loader2Icon, ShieldBanIcon } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import {
	QuickDevicePicker,
	SelfBlockWarning,
} from "@/features/parental/scheduled-blocking/parental-dialog-parts";
import { ParentalIdentityFields } from "@/features/parental/scheduled-blocking/parental-rule-fields";
import { buildDefaultRuleName } from "@/features/parental/scheduled-blocking/parental-schedule";
import {
	BOTH_PRIMARY_SSID_TARGET,
	partitionWlanPolicies,
} from "@/features/parental/mac-filter/wlan-mac-helpers";
import {
	buildWlanRulePayloads,
	type WlanRuleFormErrors,
	WlanSsidSelectField,
} from "@/features/parental/mac-filter/wlan-mac-ssid-select";
import { getDeviceLabel, normalizeMac } from "@/lib/device-labels";
import { getRouterErrorGuidance } from "@/lib/formatters";
import {
	clampUtf8Bytes,
	formatMacAddressInput,
	MAX_RULE_NAME_BYTES,
	stripControlChars,
} from "@/lib/validators";
import type {
	ConnectedDevice,
	RouterErrorPayload,
	WifiNetwork,
	WlanMacFilterPolicy,
	WlanMacFilterRule,
	WlanMacFilterRulePayload,
} from "@/types/router";

export interface WlanMacRuleDialogProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	rule: WlanMacFilterRule | null;
	policies: readonly WlanMacFilterPolicy[];
	wifiNetworks: readonly WifiNetwork[];
	devices: readonly ConnectedDevice[];
	deviceLabels: Record<string, string>;
	onSaveRule: (payload: WlanMacFilterRulePayload) => Promise<RouterErrorPayload | null>;
}

export function WlanMacRuleDialog({
	open,
	onOpenChange,
	rule,
	policies,
	wifiNetworks,
	devices,
	deviceLabels,
	onSaveRule,
}: WlanMacRuleDialogProps) {
	const { primary, secondary, primary24g, primary5g } = useMemo(
		() => partitionWlanPolicies(policies, wifiNetworks),
		[policies, wifiNetworks],
	);
	const canPairBoth = rule === null && Boolean(primary24g && primary5g);

	const [name, setName] = useState(
		rule ? clampUtf8Bytes(stripControlChars(rule.name), MAX_RULE_NAME_BYTES) : "",
	);
	const [macAddress, setMacAddress] = useState(rule ? formatMacAddressInput(rule.macAddress) : "");
	const [targetSsid, setTargetSsid] = useState(
		rule?.ssidId ?? (canPairBoth ? BOTH_PRIMARY_SSID_TARGET : (policies[0]?.ssidId ?? "")),
	);
	const [fieldErrors, setFieldErrors] = useState<WlanRuleFormErrors>({});
	const [submitError, setSubmitError] = useState<RouterErrorPayload | null>(null);
	const [isSaving, setIsSaving] = useState(false);

	const isEditing = rule !== null;
	const errorGuidance = submitError ? getRouterErrorGuidance(submitError) : null;
	const essidById = useMemo(
		() => new Map(wifiNetworks.filter((n) => n.ssid.trim()).map((n) => [n.id, n.ssid.trim()])),
		[wifiNetworks],
	);

	function handlePickDevice(device: ConnectedDevice) {
		const nickname = getDeviceLabel(deviceLabels, device.macAddress);
		setName(
			clampUtf8Bytes(
				stripControlChars(buildDefaultRuleName(device, nickname)),
				MAX_RULE_NAME_BYTES,
			),
		);
		setMacAddress(formatMacAddressInput(device.macAddress));
		setFieldErrors((prev) => ({ ...prev, name: undefined, macAddress: undefined }));
	}

	async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (isSaving) return;

		const built = buildWlanRulePayloads({
			editingId: rule ? rule.id : null,
			name,
			macAddress,
			targetSsid,
			primary24g,
			primary5g,
		});
		if (!built.ok) {
			setFieldErrors(built.errors);
			return;
		}

		setFieldErrors({});
		setSubmitError(null);
		setIsSaving(true);
		for (const payload of built.payloads) {
			const err = await onSaveRule(payload);
			if (err) {
				setSubmitError(err);
				setIsSaving(false);
				return;
			}
		}
		setIsSaving(false);
		onOpenChange(false);
	}

	return (
		<Dialog open={open} onOpenChange={(nextOpen) => !isSaving && onOpenChange(nextOpen)}>
			<DialogContent
				showCloseButton={!isSaving}
				onEscapeKeyDown={(event) => isSaving && event.preventDefault()}
				onPointerDownOutside={(event) => isSaving && event.preventDefault()}
				className="max-h-[90vh] overflow-y-auto rounded-xl border-border bg-card sm:max-w-lg"
			>
				<DialogHeader>
					<DialogTitle className="flex items-center gap-2 text-base font-semibold text-foreground">
						<ShieldBanIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
						<span>{isEditing ? "Edit Wi-Fi MAC Rule" : "Add Wi-Fi MAC Rule"}</span>
					</DialogTitle>
					<DialogDescription className="text-sm text-muted-foreground">
						Assign a device MAC address to a Wi-Fi SSID filter list on your router.
					</DialogDescription>
				</DialogHeader>

				<form onSubmit={(event) => void handleSubmit(event)} noValidate className="space-y-4">
					<QuickDevicePicker
						devices={devices}
						deviceLabels={deviceLabels}
						selectedMac={normalizeMac(macAddress)}
						disabled={isSaving}
						onPickDevice={handlePickDevice}
					/>
					<ParentalIdentityFields
						name={name}
						macAddress={macAddress}
						disabled={isSaving}
						nameError={fieldErrors.name}
						macError={fieldErrors.macAddress}
						onNameChange={(next) => {
							setName(next);
							setFieldErrors((prev) => ({ ...prev, name: undefined }));
						}}
						onMacAddressChange={(next) => {
							setMacAddress(next);
							setFieldErrors((prev) => ({ ...prev, macAddress: undefined }));
						}}
					/>
					<WlanSsidSelectField
						value={targetSsid}
						ruleName={name}
						policies={policies}
						primaryPolicies={primary}
						secondaryPolicies={secondary}
						essidById={essidById}
						canPairBoth={canPairBoth}
						primary24g={primary24g}
						primary5g={primary5g}
						disabled={isSaving}
						error={fieldErrors.ssidId}
						onChange={(next) => {
							setTargetSsid(next);
							setFieldErrors((prev) => ({ ...prev, ssidId: undefined }));
						}}
					/>
					<SelfBlockWarning description="If the target SSID uses Black List mode, adding this computer's Wi-Fi MAC will immediately disconnect it from that network." />

					{errorGuidance ? (
						<Alert variant="destructive" className="rounded-lg">
							<AlertCircleIcon className="size-4" aria-hidden="true" />
							<AlertTitle>{errorGuidance.title}</AlertTitle>
							<AlertDescription>{errorGuidance.description}</AlertDescription>
						</Alert>
					) : null}

					<DialogFooter>
						<Button
							type="button"
							variant="outline"
							disabled={isSaving}
							onClick={() => onOpenChange(false)}
						>
							Cancel
						</Button>
						<Button type="submit" disabled={isSaving || policies.length === 0}>
							{isSaving ? (
								<>
									<Loader2Icon className="size-4 motion-safe:animate-spin" aria-hidden="true" />
									<span>Saving…</span>
								</>
							) : (
								<span>{isEditing ? "Save Changes" : "Add MAC Rule"}</span>
							)}
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}
