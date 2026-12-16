import { CheckCircle2Icon, RefreshCwIcon, XIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export interface WifiChannelScanCardProps {
	isScanning: boolean;
	disabled: boolean;
	statusMessage: string | null;
	onTriggerScan: () => void;
	onDismissStatus: () => void;
}

export function WifiChannelScanCard({
	isScanning,
	disabled,
	statusMessage,
	onTriggerScan,
	onDismissStatus,
}: WifiChannelScanCardProps) {
	return (
		<Card className="gap-0 rounded-xl border-border bg-card py-0 shadow-none">
			<CardContent className="space-y-3 px-5 py-4">
				<div className="flex flex-wrap items-center justify-between gap-4">
					<div className="min-w-0 space-y-1">
						<h2 className="text-sm font-semibold text-foreground">Automatic Channel Scan</h2>
						<p className="text-xs text-muted-foreground">
							Re-evaluates interference and selects clearer 2.4 GHz and 5 GHz channels. Active Wi-Fi
							clients may briefly disconnect while channels switch.
						</p>
					</div>
					<Button
						type="button"
						variant="outline"
						size="sm"
						disabled={disabled}
						onClick={onTriggerScan}
						className="shrink-0 transition-colors duration-150"
					>
						<RefreshCwIcon
							className={cn("size-3.5", isScanning && "motion-safe:animate-spin")}
							aria-hidden="true"
						/>
						<span>{isScanning ? "Scanning Channels…" : "Trigger Channel Scan"}</span>
					</Button>
				</div>

				{statusMessage ? (
					<div
						role="status"
						aria-live="polite"
						className="flex items-center gap-2 rounded-lg border border-primary/30 bg-primary/10 px-3 py-2 text-xs text-foreground"
					>
						<CheckCircle2Icon className="size-4 shrink-0 text-primary" aria-hidden="true" />
						<span className="min-w-0 flex-1">{statusMessage}</span>
						<Button
							type="button"
							variant="ghost"
							size="icon-xs"
							aria-label="Dismiss channel scan notice"
							onClick={onDismissStatus}
							className="shrink-0 text-muted-foreground transition-colors duration-150 hover:text-foreground"
						>
							<XIcon className="size-3.5" aria-hidden="true" />
						</Button>
					</div>
				) : null}
			</CardContent>
		</Card>
	);
}
