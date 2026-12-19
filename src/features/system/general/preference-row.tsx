import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";

import { Label } from "@/components/ui/label";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";

export interface PreferenceRowProps {
	icon: LucideIcon;
	controlId?: string;
	descId?: string;
	title: string;
	description: ReactNode;
	note?: ReactNode;
	control: ReactNode;
}

export function PreferenceRow({
	icon: Icon,
	controlId,
	descId,
	title,
	description,
	note,
	control,
}: PreferenceRowProps) {
	return (
		<div className="flex flex-col gap-2 rounded-lg border border-border bg-muted/35 p-3.5">
			<div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
				<div className="flex min-w-0 flex-1 items-center gap-2.5">
					<div className="flex size-7 shrink-0 items-center justify-center rounded-md border border-border bg-card">
						<Icon className="size-3.5 text-muted-foreground" aria-hidden="true" />
					</div>
					{controlId ? (
						<Label
							htmlFor={controlId}
							className="cursor-pointer text-xs font-medium text-foreground"
						>
							{title}
						</Label>
					) : (
						<p className="text-xs font-medium text-foreground">{title}</p>
					)}
				</div>
				<div className="shrink-0">{control}</div>
			</div>
			<p id={descId} className="text-xs leading-relaxed text-muted-foreground">
				{description}
			</p>
			{note}
		</div>
	);
}

export interface PreferenceSwitchRowProps {
	icon: LucideIcon;
	id: string;
	title: string;
	description: ReactNode;
	note?: ReactNode;
	checked: boolean;
	disabled?: boolean;
	onCheckedChange: (checked: boolean) => void;
}

export function PreferenceSwitchRow({
	icon,
	id,
	title,
	description,
	note,
	checked,
	disabled,
	onCheckedChange,
}: PreferenceSwitchRowProps) {
	const descId = `${id}-desc`;

	return (
		<PreferenceRow
			icon={icon}
			controlId={id}
			descId={descId}
			title={title}
			description={description}
			note={note}
			control={
				<Switch
					id={id}
					checked={checked}
					disabled={disabled}
					aria-describedby={descId}
					onCheckedChange={onCheckedChange}
				/>
			}
		/>
	);
}

export interface PreferenceSelectOption {
	value: string;
	label: string;
}

export interface PreferenceSelectRowProps {
	icon: LucideIcon;
	id: string;
	title: string;
	description: ReactNode;
	value: string;
	options: readonly PreferenceSelectOption[];
	disabled?: boolean;
	triggerClassName?: string;
	itemClassName?: string;
	onValueChange: (value: string) => void;
}

export function PreferenceSelectRow({
	icon,
	id,
	title,
	description,
	value,
	options,
	disabled,
	triggerClassName,
	itemClassName,
	onValueChange,
}: PreferenceSelectRowProps) {
	const descId = `${id}-desc`;

	return (
		<PreferenceRow
			icon={icon}
			controlId={id}
			descId={descId}
			title={title}
			description={description}
			control={
				<Select value={value} disabled={disabled} onValueChange={onValueChange}>
					<SelectTrigger
						id={id}
						size="sm"
						aria-describedby={descId}
						className={cn("w-20", triggerClassName)}
					>
						<SelectValue />
					</SelectTrigger>
					<SelectContent align="end">
						{options.map((option) => (
							<SelectItem key={option.value} value={option.value} className={itemClassName}>
								{option.label}
							</SelectItem>
						))}
					</SelectContent>
				</Select>
			}
		/>
	);
}
