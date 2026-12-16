import { useState } from "react";
import {
	AlertCircleIcon,
	AlertTriangleIcon,
	ArrowRightIcon,
	Loader2Icon,
	WifiIcon,
} from "lucide-react";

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
import type { WifiChangeItem } from "@/features/wifi/wifi-diff";
import { getWifiBandMeta } from "@/lib/device-display";
import { getRouterErrorGuidance } from "@/lib/formatters";
import { cn } from "@/lib/utils";
import type { RouterErrorPayload, WifiNetwork } from "@/types/router";

export interface WifiConfirmDialogProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	network: WifiNetwork;
	changes: readonly WifiChangeItem[];
	onConfirm: () => Promise<RouterErrorPayload | null>;
}

export function WifiConfirmDialog({
	open,
	onOpenChange,
	network,
	changes,
	onConfirm,
}: WifiConfirmDialogProps) {
	const [isApplying, setIsApplying] = useState(false);
	const [error, setError] = useState<RouterErrorPayload | null>(null);

	const bandMeta = getWifiBandMeta(network.band);
	const errorGuidance = error ? getRouterErrorGuidance(error) : null;
	const displaySsid = network.ssid.trim() || "Unnamed SSID";

	function handleOpenChange(nextOpen: boolean) {
		if (isApplying) {
			return;
		}
		if (!nextOpen) {
			setError(null);
		}
		onOpenChange(nextOpen);
	}

	async function handleConfirm() {
		if (isApplying || changes.length === 0) {
			return;
		}

		setIsApplying(true);
		setError(null);

		const applyError = await onConfirm();
		if (applyError) {
			setError(applyError);
			setIsApplying(false);
			return;
		}

		setIsApplying(false);
		onOpenChange(false);
	}

	return (
		<Dialog open={open} onOpenChange={handleOpenChange}>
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
						<WifiIcon className={cn("size-4 shrink-0", bandMeta.textClass)} aria-hidden="true" />
						<span>Apply Wi-Fi Changes?</span>
					</DialogTitle>
					<DialogDescription className="text-sm text-muted-foreground">
						Review the pending updates for your {bandMeta.longLabel} network before sending them to
						the router.
					</DialogDescription>
				</DialogHeader>

				<div className="space-y-3">
					<div className="flex min-w-0 items-center gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2">
						<Badge
							variant="outline"
							className={cn("shrink-0 rounded-md font-mono text-xs", bandMeta.badgeClass)}
						>
							{bandMeta.label}
						</Badge>
						<span title={displaySsid} className="min-w-0 flex-1 truncate font-mono text-sm">
							{displaySsid}
						</span>
						{network.alias ? (
							<span
								title={network.alias}
								className="max-w-28 shrink-0 truncate font-mono text-xs text-muted-foreground"
							>
								{network.alias}
							</span>
						) : null}
					</div>

					{changes.length > 0 ? (
						<ul
							aria-label="Pending Wi-Fi changes"
							className="divide-y divide-border rounded-lg border border-border bg-muted/25"
						>
							{changes.map((change) => (
								<li
									key={change.field}
									className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3 py-2 text-xs"
								>
									<span className="shrink-0 font-medium text-muted-foreground">{change.field}</span>
									<div className="flex min-w-0 items-center gap-1.5 font-mono">
										<span className="min-w-0 wrap-anywhere text-muted-foreground">
											{change.before}
										</span>
										<ArrowRightIcon
											className="size-3 shrink-0 text-muted-foreground"
											aria-hidden="true"
										/>
										<span className="min-w-0 font-medium wrap-anywhere text-foreground">
											{change.after}
										</span>
									</div>
								</li>
							))}
						</ul>
					) : null}

					<div className="flex items-start gap-2.5 rounded-lg border border-band-24g/30 bg-band-24g/10 px-3 py-2.5 text-xs">
						<AlertTriangleIcon
							className="mt-0.5 size-4 shrink-0 text-band-24g"
							aria-hidden="true"
						/>
						<div className="min-w-0 space-y-0.5">
							<p className="font-medium text-foreground">
								Wireless clients will briefly disconnect
							</p>
							<p className="text-muted-foreground">
								Devices connected to {bandMeta.longLabel} will drop while the router applies these
								settings. Reconnect with the updated network details if needed.
							</p>
						</div>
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
						disabled={isApplying || changes.length === 0}
						onClick={() => void handleConfirm()}
						className="transition-colors duration-150"
					>
						{isApplying ? (
							<>
								<Loader2Icon className="size-4 motion-safe:animate-spin" aria-hidden="true" />
								<span>Applying…</span>
							</>
						) : (
							<span>Apply Changes</span>
						)}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
