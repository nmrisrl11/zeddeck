import { useId } from "react";

import { Label } from "@/components/ui/label";
import {
	Select,
	SelectContent,
	SelectGroup,
	SelectItem,
	SelectLabel,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";

const HOURS = Array.from({ length: 24 }, (_, index) => String(index).padStart(2, "0"));
const MINUTES = Array.from({ length: 60 }, (_, index) => String(index).padStart(2, "0"));

function parseTimeParts(value: string): { hour: string; minute: string } {
	const match = /^(\d{2}):(\d{2})$/.exec(value.trim());
	if (match) {
		const h = Number(match[1]);
		const m = Number(match[2]);
		if (h >= 0 && h <= 23 && m >= 0 && m <= 59) {
			return { hour: match[1], minute: match[2] };
		}
	}
	return { hour: "00", minute: "00" };
}

export interface TimeSelectFieldProps {
	label: string;
	value: string;
	disabled: boolean;
	invalid?: boolean;
	describedBy?: string;
	onChange: (value: string) => void;
}

export function TimeSelectField({
	label,
	value,
	disabled,
	invalid = false,
	describedBy,
	onChange,
}: TimeSelectFieldProps) {
	const hourId = useId();
	const { hour, minute } = parseTimeParts(value);

	return (
		<div className="space-y-1.5">
			<Label htmlFor={hourId} className="text-xs font-medium text-foreground">
				{label}
			</Label>
			<div role="group" aria-label={label} className="flex items-center gap-1.5">
				<Select
					value={hour}
					disabled={disabled}
					onValueChange={(nextHour) => onChange(`${nextHour}:${minute}`)}
				>
					<SelectTrigger
						id={hourId}
						size="sm"
						aria-label={`${label} hour`}
						aria-invalid={invalid}
						aria-describedby={describedBy}
						className="flex-1 font-mono text-xs tabular-nums"
					>
						<SelectValue />
					</SelectTrigger>
					<SelectContent className="max-h-56 min-w-20">
						<SelectGroup>
							<SelectLabel>Hour (24h)</SelectLabel>
							{HOURS.map((h) => (
								<SelectItem key={h} value={h} className="font-mono text-xs tabular-nums">
									{h}
								</SelectItem>
							))}
						</SelectGroup>
					</SelectContent>
				</Select>

				<span
					aria-hidden="true"
					className="shrink-0 font-mono text-xs font-medium text-muted-foreground select-none"
				>
					:
				</span>

				<Select
					value={minute}
					disabled={disabled}
					onValueChange={(nextMinute) => onChange(`${hour}:${nextMinute}`)}
				>
					<SelectTrigger
						size="sm"
						aria-label={`${label} minute`}
						aria-invalid={invalid}
						aria-describedby={describedBy}
						className="flex-1 font-mono text-xs tabular-nums"
					>
						<SelectValue />
					</SelectTrigger>
					<SelectContent className="max-h-56 min-w-20">
						<SelectGroup>
							<SelectLabel>Minute</SelectLabel>
							{MINUTES.map((m) => (
								<SelectItem key={m} value={m} className="font-mono text-xs tabular-nums">
									{m}
								</SelectItem>
							))}
						</SelectGroup>
					</SelectContent>
				</Select>
			</div>
		</div>
	);
}
