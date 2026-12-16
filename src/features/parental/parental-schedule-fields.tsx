import { useId } from "react";
import { ClockIcon, ShieldBanIcon } from "lucide-react";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
	ALL_DAYS_MASK,
	PARENTAL_DAY_OPTIONS,
	WEEKDAYS_MASK,
	WEEKENDS_MASK,
} from "@/features/parental/parental-schedule";
import { cn } from "@/lib/utils";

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
	const startId = useId();
	const endId = useId();
	const errorId = useId();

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
					className="grid grid-cols-2 gap-1 rounded-lg border border-border bg-muted/50 p-1"
				>
					<button
						type="button"
						disabled={disabled}
						aria-pressed={mode === "always"}
						onClick={() => onModeChange("always")}
						className={cn(
							"flex items-center justify-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-[color,background-color,border-color,transform] duration-150 outline-none focus-visible:ring-2 focus-visible:ring-ring/60 active:scale-[0.98] disabled:opacity-50 motion-reduce:active:scale-100",
							mode === "always"
								? "border-white/10 bg-card text-foreground"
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
							"flex items-center justify-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-[color,background-color,border-color,transform] duration-150 outline-none focus-visible:ring-2 focus-visible:ring-ring/60 active:scale-[0.98] disabled:opacity-50 motion-reduce:active:scale-100",
							mode === "custom"
								? "border-white/10 bg-card text-foreground"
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
								{DAY_PRESETS.map((preset) => (
									<button
										key={preset.label}
										type="button"
										disabled={disabled}
										aria-pressed={daysMask === preset.mask}
										onClick={() => onDaysMaskChange(preset.mask)}
										className={cn(
											"rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors duration-150 outline-none focus-visible:ring-2 focus-visible:ring-ring/60 disabled:opacity-50",
											daysMask === preset.mask
												? "border-primary/40 bg-primary/15 text-primary"
												: "border-border bg-card text-muted-foreground hover:text-foreground",
										)}
									>
										{preset.label}
									</button>
								))}
							</div>
						</div>

						<div role="group" aria-label="Days of week" className="grid grid-cols-7 gap-1">
							{PARENTAL_DAY_OPTIONS.map((day) => {
								const selected = (daysMask & day.bit) !== 0;
								return (
									<button
										key={day.short}
										type="button"
										disabled={disabled}
										aria-label={day.label}
										aria-pressed={selected}
										onClick={() => handleToggleDay(day.bit)}
										className={cn(
											"rounded-md border py-1.5 text-center font-mono text-xs font-medium transition-[color,background-color,border-color,transform] duration-150 outline-none focus-visible:ring-2 focus-visible:ring-ring/60 active:scale-[0.96] disabled:opacity-50 motion-reduce:active:scale-100",
											selected
												? "border-primary/40 bg-primary/15 text-foreground"
												: "border-border bg-card text-muted-foreground hover:text-foreground",
										)}
									>
										{day.short}
									</button>
								);
							})}
						</div>
					</div>

					<div className="grid grid-cols-2 gap-3">
						<div className="space-y-1.5">
							<Label htmlFor={startId} className="text-xs font-medium text-foreground">
								Start Time
							</Label>
							<Input
								id={startId}
								type="time"
								value={startTime}
								disabled={disabled}
								aria-invalid={Boolean(error)}
								aria-describedby={error ? errorId : undefined}
								onChange={(event) => onStartTimeChange(event.target.value)}
								className="h-8 rounded-md border-border bg-background font-mono text-xs tabular-nums"
							/>
						</div>

						<div className="space-y-1.5">
							<Label htmlFor={endId} className="text-xs font-medium text-foreground">
								End Time
							</Label>
							<Input
								id={endId}
								type="time"
								value={endTime}
								disabled={disabled}
								aria-invalid={Boolean(error)}
								aria-describedby={error ? errorId : undefined}
								onChange={(event) => onEndTimeChange(event.target.value)}
								className="h-8 rounded-md border-border bg-background font-mono text-xs tabular-nums"
							/>
						</div>
					</div>

					{error ? (
						<p id={errorId} role="alert" className="text-xs text-destructive">
							{error}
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
