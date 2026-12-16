import { AlertTriangleIcon, ShieldAlertIcon } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { formatCount } from "@/lib/formatters";
import type { WlanMacFilterPolicy } from "@/types/router";

export interface WlanMacWhitelistDialogProps {
	policy: WlanMacFilterPolicy | null;
	ruleCount: number;
	onCancel: () => void;
	onConfirm: () => void;
}

export function WlanMacWhitelistDialog({
	policy,
	ruleCount,
	onCancel,
	onConfirm,
}: WlanMacWhitelistDialogProps) {
	const alias = policy?.alias ?? "this SSID";

	return (
		<Dialog open={policy !== null} onOpenChange={(open) => !open && onCancel()}>
			<DialogContent className="rounded-xl border-border bg-card sm:max-w-md">
				<DialogHeader>
					<DialogTitle className="flex items-center gap-2 text-base font-semibold wrap-anywhere text-foreground">
						<ShieldAlertIcon className="size-4 shrink-0 text-status-warning" aria-hidden="true" />
						<span>Switch {alias} to White List?</span>
					</DialogTitle>
					<DialogDescription className="text-sm text-muted-foreground">
						White List mode immediately disconnects every Wi-Fi device on{" "}
						<span className="font-mono wrap-anywhere text-foreground">{alias}</span> whose MAC
						address is not listed below.
					</DialogDescription>
				</DialogHeader>

				<Alert variant="caution">
					<AlertTriangleIcon aria-hidden="true" />
					<AlertDescription className="wrap-anywhere">
						{ruleCount === 0
							? `There are currently 0 MAC rules on ${alias}. Enabling White List now will block all Wi-Fi clients on this SSID until you add their MAC addresses or connect via Ethernet.`
							: `${formatCount(ruleCount)} ${ruleCount === 1 ? "MAC rule is" : "MAC rules are"} currently listed for ${alias}. Make sure your own computer is either listed or connected via Ethernet.`}
					</AlertDescription>
				</Alert>

				<DialogFooter>
					<Button type="button" variant="outline" onClick={onCancel}>
						Cancel
					</Button>
					<Button type="button" variant="destructive" onClick={onConfirm}>
						Switch to White List
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
