import { useId } from "react";
import { ClockIcon, ShieldBanIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
	ALL_DAYS_MASK,
	PARENTAL_DAY_OPTIONS,
	WEEKDAYS_MASK,
	WEEKENDS_MASK,
} from "@/features/parental/scheduled-blocking/parental-schedule";
import { TimeSelectField } from "@/components/time-select-field";
import { cn } from "@/lib/utils";
import { validateParentalSchedule } from "@/lib/validators";

export type ScheduleMode = "always" | "custom";

export interface ParentalScheduleFieldsProps {
	mode: ScheduleMode;
	daysMask: number;
	startTime: string;
	endTime: string;
	disabled: boolean;
	error?: string;
	onModeChange: (mode: ScheduleMode) => void;
	onDaysMaskChange: (mask: number) => void;
	onStartTimeChange: (value: string) => void;
	onEndTimeChange: (value: string) => void;
}

const DAY_PRESETS = [
	{ label: "Everyday", mask: ALL_DAYS_MASK },
	{ label: "Weekdays", mask: WEEKDAYS_MASK },
	{ label: "Weekends", mask: WEEKENDS_MASK },
] as const;

export function ParentalScheduleFields({
	mode,
	daysMask,
	startTime,
	endTime,
	disabled,
	error,
	onModeChange,
	onDaysMaskChange,
	onStartTimeChange,
	onEndTimeChange,
}: ParentalScheduleFieldsProps) {
	const errorId = useId();

	const scheduleCheck =
		mode === "custom" ? validateParentalSchedule(daysMask, startTime, endTime) : null;
	const resolvedError =
		error ?? (scheduleCheck && !scheduleCheck.valid ? scheduleCheck.error : undefined);
	const hasDaysError = mode === "custom" && daysMask === 0;
	const hasTimeError = Boolean(resolvedError) && !hasDaysError;

	function handleToggleDay(bit: number) {
		const nextMask = (daysMask & bit) !== 0 ? daysMask & ~bit : daysMask | bit;
		onDaysMaskChange(nextMask);
	}

	return (
		<div className="space-y-3">
			<div className="space-y-1.5">
				<span className="block text-xs font-medium text-foreground">Block Schedule</span>
				<div
					role="group"
					aria-label="Block schedule mode"
					className="grid grid-cols-2 gap-1 rounded-lg border border-border bg-muted p-0.75"
				>
					<button
						type="button"
						disabled={disabled}
						aria-pressed={mode === "always"}
						onClick={() => onModeChange("always")}
						className={cn(
							"flex items-center justify-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-[color,background-color,border-color,box-shadow,transform] duration-150 ease-out outline-none focus-visible:ring-2 focus-visible:ring-ring/60 active:scale-[0.98] disabled:opacity-50 motion-reduce:active:scale-100",
							mode === "always"
								? "border-border bg-card text-foreground shadow-2xs"
								: "border-transparent text-muted-foreground hover:text-foreground",
						)}
					>
						<ShieldBanIcon className="size-3.5 shrink-0" aria-hidden="true" />
						<span>Always (24/7)</span>
					</button>
					<button
						type="button"
						disabled={disabled}
						aria-pressed={mode === "custom"}
						onClick={() => onModeChange("custom")}
						className={cn(
							"flex items-center justify-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-[color,background-color,border-color,box-shadow,transform] duration-150 ease-out outline-none focus-visible:ring-2 focus-visible:ring-ring/60 active:scale-[0.98] disabled:opacity-50 motion-reduce:active:scale-100",
							mode === "custom"
								? "border-border bg-card text-foreground shadow-2xs"
								: "border-transparent text-muted-foreground hover:text-foreground",
						)}
					>
						<ClockIcon className="size-3.5 shrink-0" aria-hidden="true" />
						<span>Custom Hours</span>
					</button>
				</div>
			</div>

			{mode === "custom" ? (
				<div className="space-y-3 rounded-lg border border-border bg-muted/25 p-3">
					<div className="space-y-2">
						<div className="flex flex-wrap items-center justify-between gap-2">
							<span className="text-xs font-medium text-foreground">Active Days</span>
							<div className="flex items-center gap-1">
								{DAY_PRESETS.map((preset) => {
									const selected = daysMask === preset.mask;
									return (
										<Button
											key={preset.label}
											type="button"
											variant={selected ? "default" : "outline"}
											size="xs"
											disabled={disabled}
											aria-pressed={selected}
											onClick={() => onDaysMaskChange(preset.mask)}
											className={cn("text-[11px]", !selected && "text-muted-foreground")}
										>
											{preset.label}
										</Button>
									);
								})}
							</div>
						</div>

						<div
							role="group"
							aria-label="Days of week"
							aria-describedby={hasDaysError ? errorId : undefined}
							className="grid grid-cols-7 gap-1"
						>
							{PARENTAL_DAY_OPTIONS.map((day) => {
								const selected = (daysMask & day.bit) !== 0;
								return (
									<Button
										key={day.short}
										type="button"
										variant={selected ? "default" : "outline"}
										size="xs"
										disabled={disabled}
										aria-label={day.label}
										aria-pressed={selected}
										onClick={() => handleToggleDay(day.bit)}
										className={cn(
											"h-7 w-full px-0 font-mono text-xs",
											!selected && "text-muted-foreground",
										)}
									>
										{day.short}
									</Button>
								);
							})}
						</div>
					</div>

					<div className="grid grid-cols-2 gap-3">
						<TimeSelectField
							label="Start Time"
							value={startTime}
							disabled={disabled}
							invalid={hasTimeError}
							describedBy={hasTimeError ? errorId : undefined}
							onChange={onStartTimeChange}
						/>

						<TimeSelectField
							label="End Time"
							value={endTime}
							disabled={disabled}
							invalid={hasTimeError}
							describedBy={hasTimeError ? errorId : undefined}
							onChange={onEndTimeChange}
						/>
					</div>

					{resolvedError ? (
						<p id={errorId} role="alert" className="text-xs text-destructive-text">
							{resolvedError}
						</p>
					) : (
						<p className="text-xs text-muted-foreground">
							Uses the router&apos;s 24-hour clock. End time must be later than start time.
						</p>
					)}
				</div>
			) : null}
		</div>
	);
}
