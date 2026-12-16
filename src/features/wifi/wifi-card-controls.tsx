import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

export interface WifiFieldProps {
	id: string;
	errorId: string;
	label: string;
	counter: string;
	counterTitle?: string;
	counterInvalid: boolean;
	error: string | null;
	children: ReactNode;
}

export function WifiField(props: WifiFieldProps) {
	return (
		<div className="space-y-1.5">
			<div className="flex items-center justify-between gap-2">
				<Label htmlFor={props.id}>{props.label}</Label>
				<span
					title={props.counterTitle}
					className={cn(
						"shrink-0 font-mono text-xs tabular-nums",
						props.counterInvalid ? "text-destructive-text" : "text-muted-foreground",
					)}
				>
					{props.counter}
				</span>
			</div>
			{props.children}
			{props.error ? (
				<p id={props.errorId} role="alert" className="text-xs text-destructive-text">
					{props.error}
				</p>
			) : null}
		</div>
	);
}

export interface IconTooltipButtonProps {
	label: string;
	tooltip: string;
	size?: "icon" | "icon-sm" | "icon-xs";
	disabled?: boolean;
	pressed?: boolean;
	onClick: () => void;
	children: ReactNode;
}

export function IconTooltipButton(props: IconTooltipButtonProps) {
	return (
		<Tooltip>
			<TooltipTrigger asChild>
				<Button
					type="button"
					variant="outline"
					size={props.size ?? "icon"}
					disabled={props.disabled}
					aria-label={props.label}
					aria-pressed={props.pressed}
					onClick={props.onClick}
					className="shrink-0 text-muted-foreground hover:text-foreground"
				>
					{props.children}
				</Button>
			</TooltipTrigger>
			<TooltipContent side="top">{props.tooltip}</TooltipContent>
		</Tooltip>
	);
}

export interface WifiToggleGroupProps {
	idPrefix: string;
	enabled: boolean;
	hidden: boolean;
	onEnabledChange: (checked: boolean) => void;
	onHiddenChange: (checked: boolean) => void;
}

export function WifiToggleGroup(props: WifiToggleGroupProps) {
	const items = [
		{
			id: `${props.idPrefix}-enabled`,
			descId: `${props.idPrefix}-enabled-desc`,
			label: "Enable Network",
			description: "Turn this wireless SSID radio on or off.",
			checked: props.enabled,
			onChange: props.onEnabledChange,
		},
		{
			id: `${props.idPrefix}-hidden`,
			descId: `${props.idPrefix}-hidden-desc`,
			label: "Hide SSID",
			description: "Stop broadcasting the network name in nearby Wi-Fi scans.",
			checked: props.hidden,
			onChange: props.onHiddenChange,
		},
	];

	return (
		<div className="divide-y divide-border rounded-lg border border-border bg-muted/30">
			{items.map((item) => (
				<div key={item.id} className="flex items-center justify-between gap-4 px-3.5 py-2.5">
					<div className="min-w-0 space-y-0.5">
						<Label htmlFor={item.id} className="cursor-pointer text-sm font-medium text-foreground">
							{item.label}
						</Label>
						<p id={item.descId} className="text-xs text-muted-foreground">
							{item.description}
						</p>
					</div>
					<Switch
						id={item.id}
						checked={item.checked}
						onCheckedChange={item.onChange}
						aria-describedby={item.descId}
						className="shrink-0"
					/>
				</div>
			))}
		</div>
	);
}
