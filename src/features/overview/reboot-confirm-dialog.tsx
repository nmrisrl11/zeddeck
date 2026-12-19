import { useState } from "react";
import { AlertCircleIcon, Loader2Icon, PowerIcon } from "lucide-react";

import {
	isUnsupportedFeatureError,
	UnsupportedCapabilityAlert,
} from "@/components/unsupported-capability-alert";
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
import { APP_CONFIG } from "@/config/app";
import { getRouterErrorGuidance } from "@/lib/formatters";
import { useRouterStore } from "@/stores/router-store";
import type { RouterErrorPayload } from "@/types/router";

export interface RebootConfirmDialogProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	gatewayHost?: string;
}

export function RebootConfirmDialog({ open, onOpenChange, gatewayHost }: RebootConfirmDialogProps) {
	const rebootRouter = useRouterStore((state) => state.rebootRouter);
	const [isRebooting, setIsRebooting] = useState(false);
	const [error, setError] = useState<RouterErrorPayload | null>(null);

	const errorGuidance = error ? getRouterErrorGuidance(error) : null;

	function handleOpenChange(nextOpen: boolean) {
		if (isRebooting) {
			return;
		}
		if (!nextOpen) {
			setError(null);
		}
		onOpenChange(nextOpen);
	}

	async function handleConfirmReboot() {
		setIsRebooting(true);
		setError(null);

		const rebootError = await rebootRouter();
		if (rebootError) {
			setError(rebootError);
			setIsRebooting(false);
			return;
		}

		setIsRebooting(false);
		onOpenChange(false);
	}

	return (
		<Dialog open={open} onOpenChange={handleOpenChange}>
			<DialogContent
				showCloseButton={!isRebooting}
				className="rounded-xl border-border bg-card sm:max-w-md"
			>
				<DialogHeader>
					<DialogTitle className="flex items-center gap-2 text-base font-semibold text-foreground">
						<PowerIcon className="size-4 text-destructive-text" aria-hidden="true" />
						<span>Reboot Router?</span>
					</DialogTitle>
					<DialogDescription className="text-sm text-muted-foreground">
						{gatewayHost ? (
							<>
								Rebooting <span className="font-mono text-foreground">{gatewayHost}</span> will
								interrupt internet and Wi-Fi for all connected devices for 1–2 minutes.{" "}
								{APP_CONFIG.name} will disconnect cleanly while your router restarts.
							</>
						) : (
							`Internet and Wi-Fi will drop for all connected devices for 1–2 minutes. ${APP_CONFIG.name} will disconnect cleanly while your router restarts.`
						)}
					</DialogDescription>
				</DialogHeader>

				{isUnsupportedFeatureError(error) ? (
					<UnsupportedCapabilityAlert feature="Router Reboot" description={error?.message} />
				) : errorGuidance ? (
					<Alert variant="destructive" className="rounded-lg">
						<AlertCircleIcon className="size-4" aria-hidden="true" />
						<AlertTitle>{errorGuidance.title}</AlertTitle>
						<AlertDescription>{errorGuidance.description}</AlertDescription>
					</Alert>
				) : null}

				<DialogFooter>
					<Button
						type="button"
						variant="outline"
						disabled={isRebooting}
						onClick={() => handleOpenChange(false)}
					>
						Cancel
					</Button>
					<Button
						type="button"
						variant="destructive"
						disabled={isRebooting}
						onClick={handleConfirmReboot}
					>
						{isRebooting ? (
							<>
								<Loader2Icon className="size-4 motion-safe:animate-spin" aria-hidden="true" />
								<span>Rebooting…</span>
							</>
						) : (
							<>
								<PowerIcon className="size-4" aria-hidden="true" />
								<span>Reboot Router</span>
							</>
						)}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
