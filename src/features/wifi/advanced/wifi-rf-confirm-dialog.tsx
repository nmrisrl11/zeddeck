import { useState } from "react";
import { AlertCircleIcon, AlertTriangleIcon, Loader2Icon, RadioIcon } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { getRouterErrorGuidance } from "@/lib/formatters";
import type { RouterErrorPayload, WifiBand, WifiRadioRfPayload } from "@/types/router";

export interface PendingWifiRfUpdate {
	readonly band: WifiBand;
	readonly payload: WifiRadioRfPayload;
}

export interface WifiRfConfirmDialogProps {
	pending: PendingWifiRfUpdate | null;
	onClose: () => void;
	onConfirm: (payload: WifiRadioRfPayload) => Promise<RouterErrorPayload | null>;
}

export function WifiRfConfirmDialog({ pending, onClose, onConfirm }: WifiRfConfirmDialogProps) {
	const [isSaving, setIsSaving] = useState(false);
	const [error, setError] = useState<RouterErrorPayload | null>(null);

	const bandLabel = pending?.band === "5G" ? "5 GHz" : "2.4 GHz";
	const errorGuidance = error ? getRouterErrorGuidance(error) : null;

	function handleOpenChange(nextOpen: boolean) {
		if (isSaving) return;
		if (!nextOpen) {
			setError(null);
			onClose();
		}
	}

	async function handleConfirm() {
		if (!pending || isSaving) return;
		setIsSaving(true);
		setError(null);
		const err = await onConfirm(pending.payload);
		if (err) {
			setError(err);
			setIsSaving(false);
			return;
		}
		setIsSaving(false);
		onClose();
	}

	return (
		<Dialog open={pending !== null} onOpenChange={handleOpenChange}>
			<DialogContent
				showCloseButton={!isSaving}
				onEscapeKeyDown={(event) => isSaving && event.preventDefault()}
				onPointerDownOutside={(event) => isSaving && event.preventDefault()}
				className="rounded-xl border-border bg-card sm:max-w-md"
			>
				<DialogHeader>
					<DialogTitle className="flex items-center gap-2 text-base font-semibold text-foreground">
						<RadioIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
						<span>Apply {bandLabel} RF Settings?</span>
					</DialogTitle>
					<DialogDescription className="text-sm text-muted-foreground">
						Updating radio channel, width, or transmit power reconfigures the {bandLabel} radio.
					</DialogDescription>
				</DialogHeader>

				{pending ? (
					<div className="space-y-3">
						<dl className="grid grid-cols-3 gap-2 rounded-lg border border-border bg-muted/40 p-3 text-xs">
							<div>
								<dt className="text-muted-foreground">Channel</dt>
								<dd className="font-mono font-medium text-foreground tabular-nums">
									{pending.payload.autoChannel ? "Auto" : pending.payload.channel}
								</dd>
							</div>
							<div>
								<dt className="text-muted-foreground">Width</dt>
								<dd className="font-mono font-medium text-foreground tabular-nums">
									{pending.payload.bandwidth}
								</dd>
							</div>
							<div>
								<dt className="text-muted-foreground">TX Power</dt>
								<dd className="font-mono font-medium text-foreground tabular-nums">
									{pending.payload.txPowerPercent}%
								</dd>
							</div>
						</dl>

						<div className="border-t border-border/70 pt-3">
							<Alert variant="caution">
								<AlertTriangleIcon aria-hidden="true" />
								<AlertTitle>Brief wireless reconnect</AlertTitle>
								<AlertDescription>
									Devices connected to the {bandLabel} band will disconnect for a few seconds while
									the new RF parameters take effect.
								</AlertDescription>
							</Alert>
						</div>

						{errorGuidance ? (
							<Alert variant="destructive" className="rounded-lg">
								<AlertCircleIcon className="size-4" aria-hidden="true" />
								<AlertTitle>{errorGuidance.title}</AlertTitle>
								<AlertDescription>{errorGuidance.description}</AlertDescription>
							</Alert>
						) : null}
					</div>
				) : null}

				<DialogFooter>
					<Button
						type="button"
						variant="outline"
						disabled={isSaving}
						onClick={() => handleOpenChange(false)}
					>
						Cancel
					</Button>
					<Button
						type="button"
						disabled={isSaving || pending === null}
						onClick={() => void handleConfirm()}
					>
						{isSaving ? (
							<>
								<Loader2Icon className="size-4 motion-safe:animate-spin" aria-hidden="true" />
								<span>Applying…</span>
							</>
						) : (
							<span>Apply RF Settings</span>
						)}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
