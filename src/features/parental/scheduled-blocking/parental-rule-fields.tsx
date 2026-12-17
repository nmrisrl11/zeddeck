import { useId, useState } from "react";
import { ClockIcon, ShieldBanIcon } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
	ALL_DAYS_MASK,
	ALWAYS_END_TIME,
	ALWAYS_START_TIME,
	formatRuleSchedule,
} from "@/features/parental/scheduled-blocking/parental-schedule";
import type { ScheduleMode } from "@/features/parental/scheduled-blocking/parental-schedule-fields";
import { cn } from "@/lib/utils";
import {
	clampUtf8Bytes,
	countMacHexChars,
	formatMacAddressInput,
	getUtf8ByteLength,
	MAX_MAC_FORMATTED_LENGTH,
	MAX_MAC_HEX_LENGTH,
	MAX_RULE_NAME_BYTES,
	stripControlChars,
	validateMacAddress,
	validateParentalControlPayload,
	validateRuleName,
} from "@/lib/validators";
import type { ParentalControlPayload, ParentalControlRule } from "@/types/router";

export interface ParentalFormErrors {
	name?: string;
	macAddress?: string;
	schedule?: string;
}

export interface ParentalFormDraft {
	id: string | null;
	name: string;
	macAddress: string;
	enabled: boolean;
	scheduleMode: ScheduleMode;
	daysMask: number;
	startTime: string;
	endTime: string;
}

export function validateParentalFormDraft(
	draft: ParentalFormDraft,
): { valid: true; payload: ParentalControlPayload } | { valid: false; errors: ParentalFormErrors } {
	const errors: ParentalFormErrors = {};
	const nameCheck = validateRuleName(draft.name);
	if (!nameCheck.valid) {
		errors.name = nameCheck.error;
	}

	const macCheck = validateMacAddress(draft.macAddress);
	if (!macCheck.valid) {
		errors.macAddress = macCheck.error;
	}

	const fullCheck = validateParentalControlPayload({
		id: draft.id,
		name: nameCheck.valid ? nameCheck.value : draft.name.trim(),
		macAddress: macCheck.valid ? macCheck.value : draft.macAddress,
		enabled: draft.enabled,
		daysMask: draft.scheduleMode === "always" ? ALL_DAYS_MASK : draft.daysMask,
		startTime: draft.scheduleMode === "always" ? ALWAYS_START_TIME : draft.startTime,
		endTime: draft.scheduleMode === "always" ? ALWAYS_END_TIME : draft.endTime,
	});
	if (!fullCheck.valid && !errors.name && !errors.macAddress) {
		errors.schedule = fullCheck.error;
	}

	if (errors.name || errors.macAddress || errors.schedule || !fullCheck.valid) {
		return { valid: false, errors };
	}

	return { valid: true, payload: fullCheck.value };
}

export interface ParentalIdentityFieldsProps {
	name: string;
	macAddress: string;
	disabled: boolean;
	nameError?: string;
	macError?: string;
	onNameChange: (value: string) => void;
	onMacAddressChange: (value: string) => void;
}

export function ParentalIdentityFields({
	name,
	macAddress,
	disabled,
	nameError,
	macError,
	onNameChange,
	onMacAddressChange,
}: ParentalIdentityFieldsProps) {
	const nameId = useId();
	const nameErrorId = useId();
	const macId = useId();
	const macErrorId = useId();

	const [nameTouched, setNameTouched] = useState(false);
	const [nameDirty, setNameDirty] = useState(false);
	const [macTouched, setMacTouched] = useState(false);
	const [macDirty, setMacDirty] = useState(false);

	const nameBytes = getUtf8ByteLength(name.trim());
	const macHexCount = countMacHexChars(macAddress);

	const nameValidation = validateRuleName(name);
	const shouldShowLiveNameError = nameDirty && (nameTouched || name.trim().length > 0);
	const resolvedNameError =
		nameError ??
		(shouldShowLiveNameError && !nameValidation.valid ? nameValidation.error : undefined);

	const macValidation = validateMacAddress(macAddress);
	const shouldShowLiveMacError =
		(macTouched && macDirty) || (macHexCount >= MAX_MAC_HEX_LENGTH && !macValidation.valid);
	const resolvedMacError =
		macError ?? (shouldShowLiveMacError && !macValidation.valid ? macValidation.error : undefined);

	return (
		<div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
			<div className="space-y-1.5">
				<div className="flex items-center justify-between gap-2">
					<Label htmlFor={nameId} className="text-xs font-medium text-foreground">
						Rule Name
					</Label>
					<span
						title={`${nameBytes} of ${MAX_RULE_NAME_BYTES} UTF-8 bytes`}
						className={cn(
							"shrink-0 font-mono text-[11px] tabular-nums",
							nameBytes > MAX_RULE_NAME_BYTES || resolvedNameError
								? "text-destructive-text"
								: "text-muted-foreground",
						)}
					>
						{nameBytes}/{MAX_RULE_NAME_BYTES}B
					</span>
				</div>
				<Input
					id={nameId}
					type="text"
					value={name}
					maxLength={MAX_RULE_NAME_BYTES}
					disabled={disabled}
					placeholder="e.g. Kids Tablet"
					autoComplete="off"
					aria-required="true"
					aria-invalid={Boolean(resolvedNameError)}
					aria-describedby={resolvedNameError ? nameErrorId : undefined}
					onBlur={() => setNameTouched(true)}
					onChange={(event) => {
						const sanitized = clampUtf8Bytes(
							stripControlChars(event.target.value),
							MAX_RULE_NAME_BYTES,
						);
						setNameDirty(true);
						onNameChange(sanitized);
					}}
					className="text-sm"
				/>
				{resolvedNameError ? (
					<p id={nameErrorId} role="alert" className="text-xs text-destructive-text">
						{resolvedNameError}
					</p>
				) : null}
			</div>

			<div className="space-y-1.5">
				<div className="flex items-center justify-between gap-2">
					<Label htmlFor={macId} className="text-xs font-medium text-foreground">
						Device MAC Address
					</Label>
					<span
						title={`${macHexCount} of ${MAX_MAC_HEX_LENGTH} hexadecimal digits`}
						className={cn(
							"shrink-0 font-mono text-[11px] tabular-nums",
							resolvedMacError ? "text-destructive-text" : "text-muted-foreground",
						)}
					>
						{macHexCount}/{MAX_MAC_HEX_LENGTH} hex
					</span>
				</div>
				<Input
					id={macId}
					type="text"
					value={macAddress}
					maxLength={MAX_MAC_FORMATTED_LENGTH}
					disabled={disabled}
					placeholder="AA:BB:CC:DD:EE:FF"
					autoCapitalize="characters"
					spellCheck={false}
					autoComplete="off"
					aria-required="true"
					aria-invalid={Boolean(resolvedMacError)}
					aria-describedby={resolvedMacError ? macErrorId : undefined}
					onBlur={() => setMacTouched(true)}
					onPaste={(event) => {
						const pasted = event.clipboardData.getData("text");
						if (!pasted) {
							return;
						}
						event.preventDefault();
						const input = event.currentTarget;
						const start = input.selectionStart ?? macAddress.length;
						const end = input.selectionEnd ?? macAddress.length;
						const merged = `${macAddress.slice(0, start)}${pasted}${macAddress.slice(end)}`;
						setMacDirty(true);
						onMacAddressChange(formatMacAddressInput(merged));
					}}
					onChange={(event) => {
						setMacDirty(true);
						onMacAddressChange(formatMacAddressInput(event.target.value));
					}}
					className="font-mono text-sm uppercase"
				/>
				{resolvedMacError ? (
					<p id={macErrorId} role="alert" className="text-xs text-destructive-text">
						{resolvedMacError}
					</p>
				) : null}
			</div>
		</div>
	);
}

export interface ParentalRuleScheduleBadgeProps {
	rule: Pick<ParentalControlRule, "enabled" | "daysMask" | "startTime" | "endTime">;
}

export function ParentalRuleScheduleBadge({ rule }: ParentalRuleScheduleBadgeProps) {
	const schedule = formatRuleSchedule(rule);

	if (!rule.enabled) {
		return (
			<div className="flex min-w-0 flex-wrap items-center gap-2">
				<Badge variant="secondary" className="shrink-0 text-[11px]">
					<span>Paused</span>
				</Badge>
				<span className="max-w-44 truncate font-mono text-xs text-muted-foreground tabular-nums">
					{schedule.timeRange ? `${schedule.label} · ${schedule.timeRange}` : "24/7"}
				</span>
			</div>
		);
	}

	if (schedule.isAlways) {
		return (
			<Badge variant="destructive" className="shrink-0 text-[11px]">
				<ShieldBanIcon className="size-3" aria-hidden="true" />
				<span>Always Blocked</span>
			</Badge>
		);
	}

	return (
		<div className="flex min-w-0 flex-wrap items-center gap-2">
			<Badge
				variant="warning"
				className="max-w-44 min-w-0 shrink-0 justify-start text-[11px]"
				title={schedule.label}
			>
				<ClockIcon className="size-3 shrink-0" aria-hidden="true" />
				<span className="truncate">{schedule.label}</span>
			</Badge>
			{schedule.timeRange ? (
				<span className="shrink-0 font-mono text-xs text-muted-foreground tabular-nums">
					{schedule.timeRange}
				</span>
			) : null}
		</div>
	);
}
