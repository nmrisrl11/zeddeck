import type { ReactNode } from "react";
import { CheckIcon, CopyIcon, EyeIcon, EyeOffIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
						props.counterInvalid ? "text-destructive" : "text-muted-foreground",
					)}
				>
					{props.counter}
				</span>
			</div>
			{props.children}
			{props.error ? (
				<p id={props.errorId} role="alert" className="text-xs text-destructive">
					{props.error}
				</p>
			) : null}
		</div>
	);
}

export interface IconTooltipButtonProps {
	label: string;
	tooltip: string;
	size?: "icon" | "icon-xs";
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
					className="shrink-0 text-muted-foreground transition-colors duration-150 hover:text-foreground"
				>
					{props.children}
				</Button>
			</TooltipTrigger>
			<TooltipContent side="top">{props.tooltip}</TooltipContent>
		</Tooltip>
	);
}

export interface WifiPasswordFieldProps {
	id: string;
	errorId: string;
	bandLabel: string;
	value: string;
	hasStoredPassword: boolean;
	showPassword: boolean;
	isCopied: boolean;
	error: string | null;
	onChange: (value: string) => void;
	onToggleShow: () => void;
	onCopy: () => void;
}

export function WifiPasswordField(props: WifiPasswordFieldProps) {
	const toggleAction = props.showPassword ? "Hide" : "Show";
	const copyAction = props.isCopied ? "Copied" : "Copy";

	return (
		<WifiField
			id={props.id}
			errorId={props.errorId}
			label="Wi-Fi Password"
			counter={`${props.value.length} / 63`}
			counterInvalid={props.error !== null}
			error={props.error}
		>
			<div className="flex items-center gap-1.5">
				<Input
					id={props.id}
					type={props.showPassword ? "text" : "password"}
					value={props.value}
					onChange={(event) => props.onChange(event.target.value)}
					placeholder={props.hasStoredPassword ? undefined : "Enter 8–63 character passphrase"}
					autoComplete="new-password"
					spellCheck={false}
					aria-invalid={props.error !== null}
					aria-describedby={props.error ? props.errorId : undefined}
					className="min-w-0 flex-1 font-mono [&::-ms-clear]:hidden [&::-ms-reveal]:hidden"
				/>
				<IconTooltipButton
					label={`${toggleAction} ${props.bandLabel} Wi-Fi password`}
					tooltip={`${toggleAction} password`}
					pressed={props.showPassword}
					onClick={props.onToggleShow}
				>
					{props.showPassword ? (
						<EyeOffIcon className="size-4" aria-hidden="true" />
					) : (
						<EyeIcon className="size-4" aria-hidden="true" />
					)}
				</IconTooltipButton>
				<IconTooltipButton
					label={`${copyAction} ${props.bandLabel} Wi-Fi password`}
					tooltip={`${copyAction} password`}
					disabled={props.value.length === 0}
					onClick={props.onCopy}
				>
					{props.isCopied ? (
						<CheckIcon className="size-4 text-primary" aria-hidden="true" />
					) : (
						<CopyIcon className="size-4" aria-hidden="true" />
					)}
				</IconTooltipButton>
			</div>
			<span className="sr-only" role="status" aria-live="polite">
				{props.isCopied ? `${props.bandLabel} Wi-Fi password copied to clipboard.` : ""}
			</span>
		</WifiField>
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
