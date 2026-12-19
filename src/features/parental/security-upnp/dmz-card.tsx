import { useId, useState } from "react";
import {
	AlertCircleIcon,
	AlertTriangleIcon,
	GlobeIcon,
	Loader2Icon,
	RotateCcwIcon,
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
import { Switch } from "@/components/ui/switch";
import { PortForwardingDevicePicker } from "@/features/parental/port-forwarding/port-forwarding-remote-fields";
import { getRouterErrorGuidance } from "@/lib/formatters";
import { stripControlChars, validateDmzPayload } from "@/lib/validators";
import type { ConnectedDevice, DmzConfig, DmzPayload, RouterErrorPayload } from "@/types/router";

export interface DmzCardProps {
	config: DmzConfig;
	devices: readonly ConnectedDevice[];
	deviceLabels: Record<string, string>;
	disabled: boolean;
	onSave: (payload: DmzPayload) => Promise<RouterErrorPayload | null>;
}

export function DmzCard({ config, devices, deviceLabels, disabled, onSave }: DmzCardProps) {
	const [enabled, setEnabled] = useState(config.enabled);
	const [internalClient, setInternalClient] = useState(config.internalClient);
	const [validationError, setValidationError] = useState<string | null>(null);
	const [submitError, setSubmitError] = useState<RouterErrorPayload | null>(null);
	const [pendingConfirm, setPendingConfirm] = useState<DmzPayload | null>(null);
	const [isSaving, setIsSaving] = useState(false);

	const idPrefix = useId();
	const isDirty =
		enabled !== config.enabled || internalClient.trim() !== config.internalClient.trim();
	const errorGuidance = submitError ? getRouterErrorGuidance(submitError) : null;

	function handleReset() {
		setEnabled(config.enabled);
		setInternalClient(config.internalClient);
		setValidationError(null);
		setSubmitError(null);
	}

	async function commitSave(payload: DmzPayload) {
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
		const checked = validateDmzPayload({ enabled, internalClient });
		if (!checked.valid) {
			setValidationError(checked.error);
			return;
		}
		setValidationError(null);

		if (checked.value.enabled) {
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
								<GlobeIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
								<span>DMZ Host</span>
							</h3>
						</CardTitle>
						<CardDescription className="text-xs text-muted-foreground">
							Forward all unmapped inbound WAN ports to a single LAN host.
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
							htmlFor={`${idPrefix}-dmz-en`}
							className="cursor-pointer text-xs font-medium text-foreground"
						>
							Enable DMZ Host
						</Label>
						<Switch
							id={`${idPrefix}-dmz-en`}
							checked={enabled}
							disabled={disabled || isSaving}
							onCheckedChange={(checked) => {
								setEnabled(checked);
								setValidationError(null);
							}}
						/>
					</div>

					<PortForwardingDevicePicker
						devices={devices}
						deviceLabels={deviceLabels}
						selectedIp={internalClient}
						disabled={disabled || isSaving}
						onPickIp={(ip) => {
							setInternalClient(ip);
							setValidationError(null);
						}}
					/>

					<div className="space-y-1.5">
						<Label htmlFor={`${idPrefix}-dmz-ip`} className="text-xs font-medium text-foreground">
							DMZ LAN Host IP
						</Label>
						<Input
							id={`${idPrefix}-dmz-ip`}
							type="text"
							value={internalClient}
							disabled={disabled || isSaving}
							placeholder="192.168.1.50"
							autoComplete="off"
							spellCheck={false}
							aria-invalid={Boolean(validationError)}
							aria-describedby={validationError ? `${idPrefix}-error` : undefined}
							onChange={(event) => {
								setInternalClient(stripControlChars(event.target.value));
								setValidationError(null);
							}}
							className="font-mono text-sm tabular-nums"
						/>
						{validationError ? (
							<p id={`${idPrefix}-error`} role="alert" className="text-xs text-destructive-text">
								{validationError}
							</p>
						) : null}
					</div>

					<div className="border-t border-border/70 pt-3">
						<Alert variant="caution-destructive">
							<AlertTriangleIcon aria-hidden="true" />
							<AlertTitle>Full inbound port exposure</AlertTitle>
							<AlertDescription>
								Enabling DMZ exposes all TCP and UDP ports not matched by Port Forwarding directly
								to the target LAN host. Prefer targeted Port Forwarding rules whenever possible.
							</AlertDescription>
						</Alert>
					</div>

					{isUnsupportedFeatureError(submitError) ? (
						<UnsupportedCapabilityAlert feature="DMZ Host" description={submitError?.message} />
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
						<span>Save DMZ</span>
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
							<span>Enable DMZ Host?</span>
						</DialogTitle>
						<DialogDescription className="text-sm text-muted-foreground">
							All unmapped inbound WAN traffic will be forwarded directly to{" "}
							<span className="font-mono font-medium text-foreground tabular-nums">
								{pendingConfirm?.internalClient}
							</span>
							.
						</DialogDescription>
					</DialogHeader>
					<Alert variant="caution-destructive">
						<AlertTriangleIcon aria-hidden="true" />
						<AlertTitle>Confirm host firewall readiness</AlertTitle>
						<AlertDescription>
							Verify that the target device runs its own OS firewall and has up-to-date security
							patches before exposing it as a DMZ host.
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
							{isSaving ? "Enabling…" : "Enable DMZ"}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</Card>
	);
}
