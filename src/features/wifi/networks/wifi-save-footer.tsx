import { AlertCircleIcon, Loader2Icon, RotateCcwIcon } from "lucide-react";

import {
	isUnsupportedFeatureError,
	UnsupportedCapabilityAlert,
} from "@/components/unsupported-capability-alert";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CardFooter } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { WifiSuccessNotice } from "@/features/wifi/networks/wifi-card-controls";
import { getRouterErrorGuidance } from "@/lib/formatters";
import type { RouterErrorPayload } from "@/types/router";

export interface WifiSaveFooterProps {
	statusText: string;
	canReset: boolean;
	canSave: boolean;
	isSaving?: boolean;
	saveLabel: string;
	savingLabel?: string;
	onReset: () => void;
	onSave: () => void;
}

export function WifiSaveFooter({
	statusText,
	canReset,
	canSave,
	isSaving = false,
	saveLabel,
	savingLabel = "Saving…",
	onReset,
	onSave,
}: WifiSaveFooterProps) {
	return (
		<CardFooter className="flex items-center justify-between gap-2 border-t border-border px-5 py-3.5">
			<span className="min-w-0 truncate font-mono text-xs text-muted-foreground tabular-nums">
				{statusText}
			</span>
			<div className="flex shrink-0 items-center gap-2">
				<Button type="button" variant="ghost" size="sm" disabled={!canReset} onClick={onReset}>
					<RotateCcwIcon className="size-3.5" aria-hidden="true" />
					<span>Reset</span>
				</Button>
				<Button type="button" size="sm" disabled={!canSave} onClick={onSave}>
					{isSaving ? (
						<>
							<Loader2Icon className="size-3.5 motion-safe:animate-spin" aria-hidden="true" />
							<span>{savingLabel}</span>
						</>
					) : (
						<span>{saveLabel}</span>
					)}
				</Button>
			</div>
		</CardFooter>
	);
}

export interface WifiFeatureStatusBadgeProps {
	available: boolean;
	isInitialLoading: boolean;
	active: boolean;
	inactiveLabel: string;
}

export function WifiFeatureStatusBadge({
	available,
	isInitialLoading,
	active,
	inactiveLabel,
}: WifiFeatureStatusBadgeProps) {
	if (available) {
		return (
			<Badge
				variant={active ? "status" : "outline"}
				className="shrink-0 rounded-md font-mono text-xs"
			>
				{active ? "Active" : inactiveLabel}
			</Badge>
		);
	}
	if (isInitialLoading) {
		return null;
	}
	return (
		<Badge
			variant="outline"
			className="shrink-0 rounded-md border-border text-xs text-muted-foreground"
		>
			Unavailable
		</Badge>
	);
}

export interface WifiRssiFieldProps {
	id: string;
	label: string;
	value: string;
	disabled: boolean;
	error: string | null;
	onChange: (value: string) => void;
}

export function WifiRssiField({ id, label, value, disabled, error, onChange }: WifiRssiFieldProps) {
	const errorId = `${id}-err`;

	return (
		<div className="space-y-1.5">
			<div className="flex items-center justify-between gap-2">
				<Label htmlFor={id} className="text-xs font-medium text-foreground">
					{label}
				</Label>
				<span className="shrink-0 font-mono text-[11px] text-muted-foreground tabular-nums">
					dBm
				</span>
			</div>
			<Input
				id={id}
				type="text"
				inputMode="text"
				maxLength={4}
				value={value}
				disabled={disabled}
				onChange={(event) => onChange(event.target.value)}
				autoComplete="off"
				spellCheck={false}
				aria-invalid={error !== null}
				aria-describedby={error ? errorId : undefined}
				className="h-8 font-mono text-xs tabular-nums"
			/>
			{error ? (
				<p id={errorId} role="alert" className="text-xs text-destructive-text">
					{error}
				</p>
			) : null}
		</div>
	);
}

export interface WifiFeatureSwitchRowProps {
	id: string;
	label: string;
	description: string;
	checked: boolean;
	disabled: boolean;
	onCheckedChange: (checked: boolean) => void;
}

export function WifiFeatureSwitchRow({
	id,
	label,
	description,
	checked,
	disabled,
	onCheckedChange,
}: WifiFeatureSwitchRowProps) {
	const descId = `${id}-desc`;

	return (
		<div className="flex items-center justify-between gap-4 rounded-lg border border-border bg-muted/30 px-3.5 py-2.5">
			<div className="min-w-0 space-y-0.5">
				<Label htmlFor={id} className="cursor-pointer text-sm font-medium text-foreground">
					{label}
				</Label>
				<p id={descId} className="text-xs text-muted-foreground">
					{description}
				</p>
			</div>
			<Switch
				id={id}
				checked={checked}
				disabled={disabled}
				aria-describedby={descId}
				onCheckedChange={onCheckedChange}
				className="shrink-0"
			/>
		</div>
	);
}

export interface WifiMutationFeedbackProps {
	error: RouterErrorPayload | null;
	successMessage: string | null;
	dismissLabel: string;
	onDismissSuccess: () => void;
}

export function WifiMutationFeedback({
	error,
	successMessage,
	dismissLabel,
	onDismissSuccess,
}: WifiMutationFeedbackProps) {
	const errorGuidance =
		error && !isUnsupportedFeatureError(error) ? getRouterErrorGuidance(error) : null;

	return (
		<>
			{isUnsupportedFeatureError(error) ? (
				<UnsupportedCapabilityAlert feature="Wi-Fi Advanced Setting" description={error?.message} />
			) : errorGuidance ? (
				<Alert variant="destructive" className="rounded-lg">
					<AlertCircleIcon className="size-4" aria-hidden="true" />
					<AlertTitle>{errorGuidance.title}</AlertTitle>
					<AlertDescription>{errorGuidance.description}</AlertDescription>
				</Alert>
			) : null}
			{successMessage ? (
				<WifiSuccessNotice
					message={successMessage}
					dismissLabel={dismissLabel}
					onDismiss={onDismissSuccess}
				/>
			) : null}
		</>
	);
}
