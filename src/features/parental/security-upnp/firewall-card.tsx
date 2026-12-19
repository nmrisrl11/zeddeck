import { useId, useState } from "react";
import {
	AlertCircleIcon,
	AlertTriangleIcon,
	Loader2Icon,
	RotateCcwIcon,
	ShieldIcon,
} from "lucide-react";

import {
	isUnsupportedFeatureError,
	UnsupportedCapabilityAlert,
} from "@/components/unsupported-capability-alert";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { getRouterErrorGuidance } from "@/lib/formatters";
import {
	MAX_DOS_THRESHOLD,
	MIN_DOS_THRESHOLD,
	validateFirewallConfigPayload,
} from "@/lib/validators";
import type {
	FirewallConfig,
	FirewallConfigPayload,
	FirewallLevel,
	RouterErrorPayload,
} from "@/types/router";

const FIREWALL_LEVEL_OPTIONS: readonly { readonly value: FirewallLevel; readonly label: string }[] =
	[
		{ value: "high", label: "High" },
		{ value: "medium", label: "Medium" },
		{ value: "low", label: "Low" },
	];

export interface FirewallCardProps {
	config: FirewallConfig;
	disabled: boolean;
	onSave: (payload: FirewallConfigPayload) => Promise<RouterErrorPayload | null>;
}

export function FirewallCard({ config, disabled, onSave }: FirewallCardProps) {
	const [enabled, setEnabled] = useState(config.enabled);
	const [level, setLevel] = useState<FirewallLevel>(config.level);
	const [dosEnabled, setDosEnabled] = useState(config.dosEnabled);
	const [thresholdInput, setThresholdInput] = useState(String(config.dosThreshold));
	const [validationError, setValidationError] = useState<string | null>(null);
	const [submitError, setSubmitError] = useState<RouterErrorPayload | null>(null);
	const [pendingConfirm, setPendingConfirm] = useState<FirewallConfigPayload | null>(null);
	const [isSaving, setIsSaving] = useState(false);

	const idPrefix = useId();
	const parsedThreshold = Number(thresholdInput.trim());
	const isDirty =
		enabled !== config.enabled ||
		level !== config.level ||
		dosEnabled !== config.dosEnabled ||
		thresholdInput.trim() !== String(config.dosThreshold);

	const errorGuidance = submitError ? getRouterErrorGuidance(submitError) : null;

	function handleReset() {
		setEnabled(config.enabled);
		setLevel(config.level);
		setDosEnabled(config.dosEnabled);
		setThresholdInput(String(config.dosThreshold));
		setValidationError(null);
		setSubmitError(null);
	}

	async function commitSave(payload: FirewallConfigPayload) {
		setIsSaving(true);
		setSubmitError(null);
		const err = await onSave(payload);
		if (err) {
			setSubmitError(err);
		}
		setIsSaving(false);
		setPendingConfirm(null);
	}

	function handleApply() {
		const checked = validateFirewallConfigPayload({
			enabled,
			level,
			dosEnabled,
			dosThreshold: /^\d+$/.test(thresholdInput.trim()) ? parsedThreshold : Number.NaN,
		});
		if (!checked.valid) {
			setValidationError(checked.error);
			return;
		}
		setValidationError(null);

		const isWeakening =
			(!checked.value.enabled && config.enabled) ||
			(checked.value.enabled && checked.value.level === "low" && config.level !== "low");
		if (isWeakening) {
			setPendingConfirm(checked.value);
			return;
		}
		void commitSave(checked.value);
	}

	return (
		<Card className="flex flex-col justify-between gap-0 rounded-xl border-border bg-card py-0 shadow-none">
			<div>
				<CardHeader className="flex flex-row items-start justify-between gap-3 border-b border-border px-5 py-4">
					<div className="min-w-0 space-y-1">
						<CardTitle>
							<h3 className="flex items-center gap-2 text-sm leading-none font-semibold text-foreground">
								<ShieldIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
								<span>Firewall &amp; Anti-DoS</span>
							</h3>
						</CardTitle>
						<CardDescription className="text-xs text-muted-foreground">
							SPI packet filtering level and WAN flood rate protection.
						</CardDescription>
					</div>
					{isDirty ? (
						<Badge variant="warning" className="shrink-0 text-[11px]">
							Unsaved
						</Badge>
					) : null}
				</CardHeader>

				<CardContent className="space-y-3.5 px-5 py-4">
					<div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-muted/35 px-3 py-2.5">
						<Label
							htmlFor={`${idPrefix}-fw-en`}
							className="cursor-pointer text-xs font-medium text-foreground"
						>
							Enable Router Firewall
						</Label>
						<Switch
							id={`${idPrefix}-fw-en`}
							checked={enabled}
							disabled={disabled || isSaving}
							onCheckedChange={(checked) => {
								setEnabled(checked);
								setValidationError(null);
							}}
						/>
					</div>

					<div className="space-y-1.5">
						<Label htmlFor={`${idPrefix}-fw-lvl`} className="text-xs font-medium text-foreground">
							Protection Level
						</Label>
						<Select
							value={level}
							disabled={disabled || isSaving || !enabled}
							onValueChange={(value) => {
								setLevel(value as FirewallLevel);
								setValidationError(null);
							}}
						>
							<SelectTrigger id={`${idPrefix}-fw-lvl`} size="sm" className="w-full text-xs">
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								{FIREWALL_LEVEL_OPTIONS.map((opt) => (
									<SelectItem key={opt.value} value={opt.value} className="text-xs">
										{opt.label}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
					</div>

					<div className="space-y-2.5 rounded-lg border border-border bg-muted/25 p-3">
						<div className="flex items-center justify-between gap-3">
							<Label
								htmlFor={`${idPrefix}-dos-en`}
								className="cursor-pointer text-xs font-medium text-foreground"
							>
								Anti-DoS Protection
							</Label>
							<Switch
								id={`${idPrefix}-dos-en`}
								checked={dosEnabled}
								disabled={disabled || isSaving}
								onCheckedChange={(checked) => {
									setDosEnabled(checked);
									setValidationError(null);
								}}
							/>
						</div>

						<div className="space-y-1">
							<div className="flex items-center justify-between gap-2">
								<Label htmlFor={`${idPrefix}-dos-th`} className="text-xs text-muted-foreground">
									Connection Threshold (per 3s)
								</Label>
								<span className="font-mono text-[11px] text-muted-foreground tabular-nums">
									{MIN_DOS_THRESHOLD}–{MAX_DOS_THRESHOLD}
								</span>
							</div>
							<Input
								id={`${idPrefix}-dos-th`}
								type="text"
								inputMode="numeric"
								value={thresholdInput}
								disabled={disabled || isSaving || !dosEnabled}
								aria-invalid={Boolean(validationError)}
								aria-describedby={validationError ? `${idPrefix}-error` : undefined}
								onChange={(event) => {
									setThresholdInput(event.target.value.replace(/\D+/g, "").slice(0, 5));
									setValidationError(null);
								}}
								className="h-8 font-mono text-xs tabular-nums"
							/>
						</div>
					</div>

					{validationError ? (
						<p id={`${idPrefix}-error`} role="alert" className="text-xs text-destructive-text">
							{validationError}
						</p>
					) : null}

					{isUnsupportedFeatureError(submitError) ? (
						<UnsupportedCapabilityAlert
							feature="Firewall & Anti-DoS"
							description={submitError?.message}
						/>
					) : errorGuidance ? (
						<Alert variant="destructive" className="rounded-lg">
							<AlertCircleIcon className="size-4" aria-hidden="true" />
							<AlertTitle>{errorGuidance.title}</AlertTitle>
							<AlertDescription>{errorGuidance.description}</AlertDescription>
						</Alert>
					) : null}
				</CardContent>
			</div>

			<div className="flex items-center justify-end gap-2 border-t border-border px-5 py-3">
				<Button
					type="button"
					variant="ghost"
					size="sm"
					disabled={disabled || isSaving || !isDirty}
					onClick={handleReset}
				>
					<RotateCcwIcon className="size-3.5" aria-hidden="true" />
					<span>Reset</span>
				</Button>
				<Button
					type="button"
					size="sm"
					disabled={disabled || isSaving || !isDirty}
					onClick={handleApply}
				>
					{isSaving ? (
						<>
							<Loader2Icon className="size-3.5 motion-safe:animate-spin" aria-hidden="true" />
							<span>Saving…</span>
						</>
					) : (
						<span>Save Firewall</span>
					)}
				</Button>
			</div>

			<Dialog
				open={pendingConfirm !== null}
				onOpenChange={(open) => !open && !isSaving && setPendingConfirm(null)}
			>
				<DialogContent
					showCloseButton={!isSaving}
					onEscapeKeyDown={(event) => isSaving && event.preventDefault()}
					onPointerDownOutside={(event) => isSaving && event.preventDefault()}
					className="rounded-xl border-border bg-card sm:max-w-md"
				>
					<DialogHeader>
						<DialogTitle className="flex items-center gap-2 text-base font-semibold text-foreground">
							<AlertTriangleIcon
								className="size-4 shrink-0 text-destructive-text"
								aria-hidden="true"
							/>
							<span>
								{pendingConfirm && !pendingConfirm.enabled
									? "Disable Router Firewall?"
									: "Lower Firewall Protection to Low?"}
							</span>
						</DialogTitle>
						<DialogDescription className="text-sm text-muted-foreground">
							Reducing firewall enforcement increases exposure to unsolicited WAN probes and
							malformed traffic.
						</DialogDescription>
					</DialogHeader>
					<Alert variant="caution-destructive">
						<AlertTriangleIcon aria-hidden="true" />
						<AlertTitle>Reduced network protection</AlertTitle>
						<AlertDescription>
							Keep the firewall enabled at Medium or High unless troubleshooting a specific local
							service.
						</AlertDescription>
					</Alert>
					<DialogFooter>
						<Button
							type="button"
							variant="outline"
							disabled={isSaving}
							onClick={() => setPendingConfirm(null)}
						>
							Cancel
						</Button>
						<Button
							type="button"
							variant="destructive"
							disabled={isSaving || pendingConfirm === null}
							onClick={() => pendingConfirm && void commitSave(pendingConfirm)}
						>
							{isSaving ? "Applying…" : "Confirm Change"}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</Card>
	);
}
