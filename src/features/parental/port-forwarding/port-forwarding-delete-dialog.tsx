import { useState } from "react";
import { AlertCircleIcon, ArrowRightIcon, Loader2Icon, Trash2Icon } from "lucide-react";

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
import {
	formatPortForwardingProtocol,
	formatPortRange,
} from "@/features/parental/port-forwarding/port-forwarding-helpers";
import { getRouterErrorGuidance } from "@/lib/formatters";
import type { PortForwardingRule, RouterErrorPayload } from "@/types/router";

export interface PortForwardingDeleteDialogProps {
	rule: PortForwardingRule | null;
	onOpenChange: (open: boolean) => void;
	onConfirmDelete: (id: string) => Promise<RouterErrorPayload | null>;
}

export function PortForwardingDeleteDialog({
	rule,
	onOpenChange,
	onConfirmDelete,
}: PortForwardingDeleteDialogProps) {
	const [isDeleting, setIsDeleting] = useState(false);
	const [error, setError] = useState<RouterErrorPayload | null>(null);

	const errorGuidance = error ? getRouterErrorGuidance(error) : null;
	const displayName = rule?.name.trim() || "Unnamed rule";

	function handleOpenChange(nextOpen: boolean) {
		if (isDeleting) {
			return;
		}
		if (!nextOpen) {
			setError(null);
		}
		onOpenChange(nextOpen);
	}

	async function handleDelete() {
		if (!rule || isDeleting) {
			return;
		}

		setIsDeleting(true);
		setError(null);

		const deleteError = await onConfirmDelete(rule.id);
		if (deleteError) {
			setError(deleteError);
			setIsDeleting(false);
			return;
		}

		setIsDeleting(false);
		onOpenChange(false);
	}

	return (
		<Dialog open={rule !== null} onOpenChange={handleOpenChange}>
			<DialogContent
				showCloseButton={!isDeleting}
				onEscapeKeyDown={(event) => {
					if (isDeleting) {
						event.preventDefault();
					}
				}}
				onPointerDownOutside={(event) => {
					if (isDeleting) {
						event.preventDefault();
					}
				}}
				className="rounded-xl border-border bg-card sm:max-w-md"
			>
				<DialogHeader>
					<DialogTitle className="flex items-center gap-2 text-base font-semibold text-foreground">
						<Trash2Icon className="size-4 shrink-0 text-destructive-text" aria-hidden="true" />
						<span>Delete Port Forwarding Rule?</span>
					</DialogTitle>
					<DialogDescription className="text-sm text-muted-foreground">
						Removing this rule stops forwarding external traffic on its ports to the LAN client.
					</DialogDescription>
				</DialogHeader>

				{rule ? (
					<div className="space-y-3">
						<div className="space-y-2 rounded-lg border border-border bg-muted/40 px-3 py-2.5">
							<div className="flex min-w-0 items-center justify-between gap-2">
								<span
									title={displayName}
									className="min-w-0 flex-1 truncate text-sm font-medium text-foreground"
								>
									{displayName}
								</span>
								<Badge variant="outline" className="shrink-0 font-mono text-[11px]">
									{formatPortForwardingProtocol(rule.protocol)}
								</Badge>
							</div>
							<div className="flex flex-wrap items-center justify-between gap-2 font-mono text-xs text-muted-foreground tabular-nums">
								<span className="inline-flex items-center gap-1">
									<span>{formatPortRange(rule.externalPortStart, rule.externalPortEnd)}</span>
									<ArrowRightIcon className="size-3 shrink-0" aria-hidden="true" />
									<span>{formatPortRange(rule.internalPortStart, rule.internalPortEnd)}</span>
								</span>
								<span>{rule.internalClient}</span>
							</div>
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
						disabled={isDeleting}
						onClick={() => handleOpenChange(false)}
					>
						Cancel
					</Button>
					<Button
						type="button"
						variant="destructive"
						disabled={isDeleting || rule === null}
						onClick={() => void handleDelete()}
					>
						{isDeleting ? (
							<>
								<Loader2Icon className="size-4 motion-safe:animate-spin" aria-hidden="true" />
								<span>Deleting…</span>
							</>
						) : (
							<>
								<Trash2Icon className="size-4" aria-hidden="true" />
								<span>Delete Rule</span>
							</>
						)}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
