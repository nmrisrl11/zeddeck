import { useState } from "react";
import { AlertCircleIcon, AlertTriangleIcon, Loader2Icon } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { getWifiBandMeta } from "@/lib/device-display";
import { getRouterErrorGuidance } from "@/lib/formatters";
import { cn } from "@/lib/utils";
import type { RouterErrorPayload, WifiRadioState } from "@/types/router";

export interface WifiRadioConfirmDialogProps {
	radio: WifiRadioState | null;
	onClose: () => void;
	onConfirmDisable: (radioId: string) => Promise<RouterErrorPayload | null>;
}

export function WifiRadioConfirmDialog({
	radio,
	onClose,
	onConfirmDisable,
}: WifiRadioConfirmDialogProps) {
	const [isApplying, setIsApplying] = useState(false);
	const [error, setError] = useState<RouterErrorPayload | null>(null);

	const bandMeta = radio ? getWifiBandMeta(radio.band) : null;
	const errorGuidance = error ? getRouterErrorGuidance(error) : null;

	function handleOpenChange(nextOpen: boolean) {
		if (isApplying) {
			return;
		}
		if (!nextOpen) {
			setError(null);
			onClose();
		}
	}

	async function handleConfirm() {
		if (!radio || isApplying) {
			return;
		}
		setIsApplying(true);
		setError(null);
		const applyError = await onConfirmDisable(radio.id);
		if (applyError) {
			setError(applyError);
			setIsApplying(false);
			return;
		}
		setIsApplying(false);
		onClose();
	}

	return (
		<Dialog open={radio !== null} onOpenChange={handleOpenChange}>
			<DialogContent
				showCloseButton={!isApplying}
				onEscapeKeyDown={(event) => {
					if (isApplying) {
						event.preventDefault();
					}
				}}
				onPointerDownOutside={(event) => {
					if (isApplying) {
						event.preventDefault();
					}
				}}
				className="rounded-xl border-border bg-card sm:max-w-md"
			>
				<DialogHeader>
					<DialogTitle className="flex items-center gap-2 text-base font-semibold text-foreground">
						<AlertTriangleIcon className="size-4 shrink-0 text-band-24g" aria-hidden="true" />
						<span>Disable {bandMeta?.longLabel ?? "Wi-Fi"} Radio?</span>
					</DialogTitle>
					<DialogDescription className="text-sm text-muted-foreground">
						Turning off this master radio shuts down every SSID on the{" "}
						{bandMeta?.longLabel ?? "selected"} band immediately.
					</DialogDescription>
				</DialogHeader>

				<div className="space-y-3">
					{bandMeta ? (
						<div className="flex items-center gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs">
							<Badge
								variant="outline"
								className={cn("shrink-0 rounded-md font-mono text-xs", bandMeta.badgeClass)}
							>
								{bandMeta.label}
							</Badge>
							<span className="min-w-0 flex-1 truncate font-medium text-foreground">
								{bandMeta.longLabel} Master Radio
							</span>
						</div>
					) : null}

					<div className="flex items-start gap-2.5 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2.5 text-xs">
						<AlertTriangleIcon
							className="mt-0.5 size-4 shrink-0 text-destructive"
							aria-hidden="true"
						/>
						<p className="min-w-0 text-muted-foreground">
							All devices connected on this frequency band will disconnect immediately. If this
							computer is connected over {bandMeta?.label ?? "this band"}, switch to Ethernet or the
							other band before disabling it.
						</p>
					</div>

					{errorGuidance ? (
						<Alert variant="destructive" className="rounded-lg border-destructive/40 bg-background">
							<AlertCircleIcon className="size-4" aria-hidden="true" />
							<AlertTitle>{errorGuidance.title}</AlertTitle>
							<AlertDescription>{errorGuidance.description}</AlertDescription>
						</Alert>
					) : null}
				</div>

				<DialogFooter>
					<Button
						type="button"
						variant="outline"
						disabled={isApplying}
						onClick={() => handleOpenChange(false)}
						className="transition-colors duration-150"
					>
						Cancel
					</Button>
					<Button
						type="button"
						variant="destructive"
						disabled={isApplying}
						onClick={() => void handleConfirm()}
						className="transition-colors duration-150"
					>
						{isApplying ? (
							<>
								<Loader2Icon className="size-4 motion-safe:animate-spin" aria-hidden="true" />
								<span>Disabling…</span>
							</>
						) : (
							<span>Disable Radio</span>
						)}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
