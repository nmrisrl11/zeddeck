import type { ReactNode } from "react";
import { CheckCircle2Icon, XIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { MAX_WIFI_MAX_CLIENTS, MIN_WIFI_MAX_CLIENTS } from "@/lib/validators";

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
	vapIsolationEnabled?: boolean | null;
	disabled?: boolean;
	onEnabledChange: (checked: boolean) => void;
	onHiddenChange: (checked: boolean) => void;
	onVapIsolationChange?: (checked: boolean) => void;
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

	if (
		props.vapIsolationEnabled !== undefined &&
		props.vapIsolationEnabled !== null &&
		props.onVapIsolationChange
	) {
		items.push({
			id: `${props.idPrefix}-vap-isolation`,
			descId: `${props.idPrefix}-vap-isolation-desc`,
			label: "Client Isolation (AP Isolation)",
			description: "Block clients on this SSID from reaching LAN devices or each other.",
			checked: props.vapIsolationEnabled,
			onChange: props.onVapIsolationChange,
		});
	}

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
						disabled={props.disabled}
						onCheckedChange={item.onChange}
						aria-describedby={item.descId}
						className="shrink-0"
					/>
				</div>
			))}
		</div>
	);
}

export interface WifiMaxClientsFieldProps {
	id: string;
	value: string;
	disabled?: boolean;
	error: string | null;
	onChange: (value: string) => void;
	onBlur: () => void;
}

export function WifiMaxClientsField({
	id,
	value,
	disabled = false,
	error,
	onChange,
	onBlur,
}: WifiMaxClientsFieldProps) {
	const descId = `${id}-desc`;
	const errorId = `${id}-err`;

	return (
		<div className="space-y-2 rounded-lg border border-border bg-muted/30 px-3.5 py-2.5">
			<div className="flex items-center justify-between gap-4">
				<div className="min-w-0 space-y-0.5">
					<Label htmlFor={id} className="text-sm font-medium text-foreground">
						Max Clients
					</Label>
					<p id={descId} className="text-xs text-muted-foreground">
						Concurrent device limit (
						<span className="font-mono tabular-nums">
							{MIN_WIFI_MAX_CLIENTS}–{MAX_WIFI_MAX_CLIENTS}
						</span>
						).
					</p>
				</div>
				<Input
					id={id}
					type="text"
					inputMode="numeric"
					pattern="[0-9]*"
					maxLength={3}
					value={value}
					disabled={disabled}
					onBlur={onBlur}
					onChange={(event) => onChange(event.target.value)}
					autoComplete="off"
					spellCheck={false}
					aria-invalid={error !== null}
					aria-describedby={error ? `${descId} ${errorId}` : descId}
					className="h-8 w-20 shrink-0 text-right font-mono text-xs tabular-nums"
				/>
			</div>
			{error ? (
				<p id={errorId} role="alert" className="text-xs text-destructive-text">
					{error}
				</p>
			) : null}
		</div>
	);
}

export interface WifiSuccessNoticeProps {
	message: string;
	dismissLabel: string;
	onDismiss: () => void;
}

export function WifiSuccessNotice({ message, dismissLabel, onDismiss }: WifiSuccessNoticeProps) {
	return (
		<div
			role="status"
			aria-live="polite"
			className="flex items-center gap-2 rounded-lg border border-status-online/25 bg-status-online/10 px-3 py-2 text-xs text-foreground"
		>
			<CheckCircle2Icon className="size-4 shrink-0 text-status-online" aria-hidden="true" />
			<span className="min-w-0 flex-1">{message}</span>
			<Button
				type="button"
				variant="ghost"
				size="icon-xs"
				aria-label={dismissLabel}
				onClick={onDismiss}
				className="shrink-0"
			>
				<XIcon className="size-3.5" aria-hidden="true" />
			</Button>
		</div>
	);
}
