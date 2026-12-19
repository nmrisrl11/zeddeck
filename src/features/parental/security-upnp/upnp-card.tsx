import { useId, useState } from "react";
import { AlertCircleIcon, Loader2Icon, PlugIcon, RotateCcwIcon } from "lucide-react";

import {
	isUnsupportedFeatureError,
	UnsupportedCapabilityAlert,
} from "@/components/unsupported-capability-alert";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { getRouterErrorGuidance } from "@/lib/formatters";
import {
	MAX_UPNP_AD_PERIOD_MINUTES,
	MAX_UPNP_TTL,
	MIN_UPNP_AD_PERIOD_MINUTES,
	MIN_UPNP_TTL,
	validateUpnpConfigPayload,
} from "@/lib/validators";
import type { RouterErrorPayload, UpnpConfig, UpnpConfigPayload } from "@/types/router";

export interface UpnpCardProps {
	config: UpnpConfig;
	disabled: boolean;
	onSave: (payload: UpnpConfigPayload) => Promise<RouterErrorPayload | null>;
}

export function UpnpCard({ config, disabled, onSave }: UpnpCardProps) {
	const [enabled, setEnabled] = useState(config.enabled);
	const [adPeriodInput, setAdPeriodInput] = useState(String(config.advertisementPeriodMinutes));
	const [ttlInput, setTtlInput] = useState(String(config.ttl));
	const [validationError, setValidationError] = useState<string | null>(null);
	const [submitError, setSubmitError] = useState<RouterErrorPayload | null>(null);
	const [isSaving, setIsSaving] = useState(false);

	const idPrefix = useId();
	const isDirty =
		enabled !== config.enabled ||
		adPeriodInput.trim() !== String(config.advertisementPeriodMinutes) ||
		ttlInput.trim() !== String(config.ttl);
	const errorGuidance = submitError ? getRouterErrorGuidance(submitError) : null;

	function handleReset() {
		setEnabled(config.enabled);
		setAdPeriodInput(String(config.advertisementPeriodMinutes));
		setTtlInput(String(config.ttl));
		setValidationError(null);
		setSubmitError(null);
	}

	async function handleApply() {
		const checked = validateUpnpConfigPayload({
			enabled,
			advertisementPeriodMinutes: /^\d+$/.test(adPeriodInput.trim())
				? Number(adPeriodInput.trim())
				: Number.NaN,
			ttl: /^\d+$/.test(ttlInput.trim()) ? Number(ttlInput.trim()) : Number.NaN,
		});
		if (!checked.valid) {
			setValidationError(checked.error);
			return;
		}
		setValidationError(null);
		setSubmitError(null);
		setIsSaving(true);
		const err = await onSave(checked.value);
		if (err) setSubmitError(err);
		setIsSaving(false);
	}

	return (
		<Card className="flex flex-col justify-between gap-0 rounded-xl border-border bg-card py-0 shadow-none">
			<div>
				<CardHeader className="flex flex-row items-start justify-between gap-3 border-b border-border px-5 py-4">
					<div className="min-w-0 space-y-1">
						<CardTitle>
							<h3 className="flex items-center gap-2 text-sm leading-none font-semibold text-foreground">
								<PlugIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
								<span>UPnP IGD</span>
							</h3>
						</CardTitle>
						<CardDescription className="text-xs text-muted-foreground">
							Allow LAN apps and game consoles to request automatic temporary port mappings.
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
							htmlFor={`${idPrefix}-upnp-en`}
							className="cursor-pointer text-xs font-medium text-foreground"
						>
							Enable UPnP IGD
						</Label>
						<Switch
							id={`${idPrefix}-upnp-en`}
							checked={enabled}
							disabled={disabled || isSaving}
							onCheckedChange={(checked) => {
								setEnabled(checked);
								setValidationError(null);
							}}
						/>
					</div>

					<div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
						<div className="space-y-1.5">
							<div className="flex items-center justify-between gap-2">
								<Label
									htmlFor={`${idPrefix}-upnp-ad`}
									className="text-xs font-medium text-foreground"
								>
									Advertisement (min)
								</Label>
								<span className="font-mono text-[11px] text-muted-foreground tabular-nums">
									{MIN_UPNP_AD_PERIOD_MINUTES}–{MAX_UPNP_AD_PERIOD_MINUTES}
								</span>
							</div>
							<Input
								id={`${idPrefix}-upnp-ad`}
								type="text"
								inputMode="numeric"
								value={adPeriodInput}
								disabled={disabled || isSaving}
								aria-invalid={Boolean(validationError)}
								aria-describedby={validationError ? `${idPrefix}-error` : undefined}
								onChange={(event) => {
									setAdPeriodInput(event.target.value.replace(/\D+/g, "").slice(0, 4));
									setValidationError(null);
								}}
								className="font-mono text-sm tabular-nums"
							/>
						</div>

						<div className="space-y-1.5">
							<div className="flex items-center justify-between gap-2">
								<Label
									htmlFor={`${idPrefix}-upnp-ttl`}
									className="text-xs font-medium text-foreground"
								>
									TTL (hops)
								</Label>
								<span className="font-mono text-[11px] text-muted-foreground tabular-nums">
									{MIN_UPNP_TTL}–{MAX_UPNP_TTL}
								</span>
							</div>
							<Input
								id={`${idPrefix}-upnp-ttl`}
								type="text"
								inputMode="numeric"
								value={ttlInput}
								disabled={disabled || isSaving}
								aria-invalid={Boolean(validationError)}
								aria-describedby={validationError ? `${idPrefix}-error` : undefined}
								onChange={(event) => {
									setTtlInput(event.target.value.replace(/\D+/g, "").slice(0, 3));
									setValidationError(null);
								}}
								className="font-mono text-sm tabular-nums"
							/>
						</div>
					</div>

					{validationError ? (
						<p id={`${idPrefix}-error`} role="alert" className="text-xs text-destructive-text">
							{validationError}
						</p>
					) : null}

					{isUnsupportedFeatureError(submitError) ? (
						<UnsupportedCapabilityAlert feature="UPnP IGD" description={submitError?.message} />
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
					onClick={() => void handleApply()}
				>
					{isSaving ? (
						<>
							<Loader2Icon className="size-3.5 motion-safe:animate-spin" aria-hidden="true" />
							<span>Saving…</span>
						</>
					) : (
						<span>Save UPnP</span>
					)}
				</Button>
			</div>
		</Card>
	);
}
