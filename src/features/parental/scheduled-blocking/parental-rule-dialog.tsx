import { useId, useState } from "react";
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
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
	applyScheduleMode,
	createInitialParentalDraft,
	QuickDevicePicker,
	SelfBlockWarning,
} from "@/features/parental/scheduled-blocking/parental-dialog-parts";
import {
	type ParentalFormDraft,
	type ParentalFormErrors,
	ParentalIdentityFields,
	validateParentalFormDraft,
} from "@/features/parental/scheduled-blocking/parental-rule-fields";
import { buildDefaultRuleName } from "@/features/parental/scheduled-blocking/parental-schedule";
import {
	ParentalScheduleFields,
	type ScheduleMode,
} from "@/features/parental/scheduled-blocking/parental-schedule-fields";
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
	ParentalControlPayload,
	ParentalControlRule,
	RouterErrorPayload,
} from "@/types/router";

export interface ParentalRuleDialogProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	rule: ParentalControlRule | null;
	devices: readonly ConnectedDevice[];
	deviceLabels: Record<string, string>;
	onSave: (payload: ParentalControlPayload) => Promise<RouterErrorPayload | null>;
}

export function ParentalRuleDialog({
	open,
	onOpenChange,
	rule,
	devices,
	deviceLabels,
	onSave,
}: ParentalRuleDialogProps) {
	const [draft, setDraft] = useState<ParentalFormDraft>(() => {
		const initial = createInitialParentalDraft(rule);
		return {
			...initial,
			name: clampUtf8Bytes(stripControlChars(initial.name), MAX_RULE_NAME_BYTES),
			macAddress: initial.macAddress ? formatMacAddressInput(initial.macAddress) : "",
		};
	});
	const [fieldErrors, setFieldErrors] = useState<ParentalFormErrors>({});
	const [submitError, setSubmitError] = useState<RouterErrorPayload | null>(null);
	const [isSaving, setIsSaving] = useState(false);

	const enabledId = useId();
	const isEditing = rule !== null;
	const errorGuidance = submitError ? getRouterErrorGuidance(submitError) : null;

	function updateDraft(patch: Partial<ParentalFormDraft>, clearKey?: keyof ParentalFormErrors) {
		setDraft((prev) => ({ ...prev, ...patch }));
		if (clearKey) setFieldErrors((prev) => ({ ...prev, [clearKey]: undefined }));
	}

	function handlePickDevice(device: ConnectedDevice) {
		const nickname = getDeviceLabel(deviceLabels, device.macAddress);
		setDraft((prev) => ({
			...prev,
			macAddress: formatMacAddressInput(device.macAddress),
			name: clampUtf8Bytes(
				stripControlChars(buildDefaultRuleName(device, nickname)),
				MAX_RULE_NAME_BYTES,
			),
		}));
		setFieldErrors((prev) => ({ ...prev, name: undefined, macAddress: undefined }));
	}

	function handleScheduleModeChange(nextMode: ScheduleMode) {
		setDraft((prev) => applyScheduleMode(prev, nextMode));
		setFieldErrors((prev) => ({ ...prev, schedule: undefined }));
	}

	async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (isSaving) return;

		const checked = validateParentalFormDraft(draft);
		if (!checked.valid) {
			setFieldErrors(checked.errors);
			return;
		}

		setFieldErrors({});
		setSubmitError(null);
		setIsSaving(true);
		const saveError = await onSave(checked.payload);
		if (saveError) {
			setSubmitError(saveError);
			setIsSaving(false);
			return;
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
						<span>{isEditing ? "Edit Access Control Rule" : "Add Access Control Rule"}</span>
					</DialogTitle>
					<DialogDescription className="text-sm text-muted-foreground">
						Block internet access on the router for a specific device MAC address.
					</DialogDescription>
				</DialogHeader>

				<form onSubmit={(event) => void handleSubmit(event)} noValidate className="space-y-4">
					<QuickDevicePicker
						devices={devices}
						deviceLabels={deviceLabels}
						selectedMac={normalizeMac(draft.macAddress)}
						disabled={isSaving}
						onPickDevice={handlePickDevice}
					/>
					<ParentalIdentityFields
						name={draft.name}
						macAddress={draft.macAddress}
						disabled={isSaving}
						nameError={fieldErrors.name}
						macError={fieldErrors.macAddress}
						onNameChange={(name) => updateDraft({ name }, "name")}
						onMacAddressChange={(macAddress) => updateDraft({ macAddress }, "macAddress")}
					/>
					<ParentalScheduleFields
						mode={draft.scheduleMode}
						daysMask={draft.daysMask}
						startTime={draft.startTime}
						endTime={draft.endTime}
						disabled={isSaving}
						error={fieldErrors.schedule}
						onModeChange={handleScheduleModeChange}
						onDaysMaskChange={(daysMask) => updateDraft({ daysMask }, "schedule")}
						onStartTimeChange={(startTime) => updateDraft({ startTime }, "schedule")}
						onEndTimeChange={(endTime) => updateDraft({ endTime }, "schedule")}
					/>

					<div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-muted/35 px-3 py-2.5">
						<Label
							htmlFor={enabledId}
							className="cursor-pointer text-xs font-medium text-foreground"
						>
							Enable rule on router
						</Label>
						<Switch
							id={enabledId}
							checked={draft.enabled}
							disabled={isSaving}
							onCheckedChange={(enabled) => updateDraft({ enabled })}
						/>
					</div>

					<SelfBlockWarning description="Double-check the MAC address before saving. Blocking this computer's MAC will interrupt its internet access until the rule is disabled." />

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
						<Button type="submit" disabled={isSaving}>
							{isSaving ? (
								<>
									<Loader2Icon className="size-4 motion-safe:animate-spin" aria-hidden="true" />
									<span>Saving…</span>
								</>
							) : (
								<span>{isEditing ? "Save Changes" : "Add Rule"}</span>
							)}
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}
