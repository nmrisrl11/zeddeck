import { useId } from "react";
import { ClockIcon, ShieldBanIcon } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
	ALL_DAYS_MASK,
	ALWAYS_END_TIME,
	ALWAYS_START_TIME,
	countUtf8Bytes,
	formatRuleSchedule,
	MAX_RULE_NAME_BYTES,
} from "@/features/parental/parental-schedule";
import type { ScheduleMode } from "@/features/parental/parental-schedule-fields";
import { cn } from "@/lib/utils";
import { validateMacAddress, validateParentalControlPayload } from "@/lib/validators";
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
	const trimmedName = draft.name.trim();
	if (trimmedName.length === 0) {
		errors.name = "Rule name cannot be empty.";
	} else if (countUtf8Bytes(trimmedName) > MAX_RULE_NAME_BYTES) {
		errors.name = "Rule name must be 32 bytes or fewer.";
	}

	const macCheck = validateMacAddress(draft.macAddress);
	if (!macCheck.valid) {
		errors.macAddress = macCheck.error;
	}

	const fullCheck = validateParentalControlPayload({
		id: draft.id,
		name: trimmedName,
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
	const nameBytes = countUtf8Bytes(name.trim());

	return (
		<div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
			<div className="space-y-1.5">
				<div className="flex items-center justify-between gap-2">
					<Label htmlFor={nameId} className="text-xs font-medium text-foreground">
						Rule Name
					</Label>
					<span
						className={cn(
							"font-mono text-[11px] tabular-nums",
							nameBytes > MAX_RULE_NAME_BYTES ? "text-destructive" : "text-muted-foreground",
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
					aria-required="true"
					aria-invalid={Boolean(nameError)}
					aria-describedby={nameError ? nameErrorId : undefined}
					onChange={(event) => onNameChange(event.target.value)}
					className="h-9 rounded-md border-border bg-background text-sm"
				/>
				{nameError ? (
					<p id={nameErrorId} role="alert" className="text-xs text-destructive">
						{nameError}
					</p>
				) : null}
			</div>

			<div className="space-y-1.5">
				<Label htmlFor={macId} className="text-xs font-medium text-foreground">
					Device MAC Address
				</Label>
				<Input
					id={macId}
					type="text"
					value={macAddress}
					disabled={disabled}
					placeholder="AA:BB:CC:DD:EE:FF"
					spellCheck={false}
					autoComplete="off"
					aria-required="true"
					aria-invalid={Boolean(macError)}
					aria-describedby={macError ? macErrorId : undefined}
					onChange={(event) => onMacAddressChange(event.target.value)}
					className="h-9 rounded-md border-border bg-background font-mono text-sm uppercase"
				/>
				{macError ? (
					<p id={macErrorId} role="alert" className="text-xs text-destructive">
						{macError}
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
				<Badge
					variant="outline"
					className="shrink-0 rounded-md border-border bg-muted/60 text-[11px] font-medium text-muted-foreground"
				>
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
			<Badge
				variant="outline"
				className="shrink-0 rounded-md border-destructive/30 bg-destructive/10 text-[11px] font-medium text-destructive"
			>
				<ShieldBanIcon className="size-3" aria-hidden="true" />
				<span>Always Blocked</span>
			</Badge>
		);
	}

	return (
		<div className="flex min-w-0 flex-wrap items-center gap-2">
			<Badge
				variant="outline"
				className="max-w-44 min-w-0 shrink-0 justify-start rounded-md border-band-24g/30 bg-band-24g/10 text-[11px] font-medium text-band-24g"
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
