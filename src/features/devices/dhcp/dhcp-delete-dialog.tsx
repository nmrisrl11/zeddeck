import { useState } from "react";
import { AlertCircleIcon, Loader2Icon, Trash2Icon } from "lucide-react";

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
import type { DhcpStaticLease, RouterErrorPayload } from "@/types/router";

export interface DhcpDeleteDialogProps {
	lease: DhcpStaticLease | null;
	onOpenChange: (open: boolean) => void;
	onConfirmDelete: (id: string) => Promise<RouterErrorPayload | null>;
}

export function DhcpDeleteDialog({ lease, onOpenChange, onConfirmDelete }: DhcpDeleteDialogProps) {
	const [isDeleting, setIsDeleting] = useState(false);
	const [error, setError] = useState<RouterErrorPayload | null>(null);

	const errorGuidance = error ? getRouterErrorGuidance(error) : null;
	const displayName = lease?.name.trim() || "Unnamed reservation";

	function handleOpenChange(nextOpen: boolean) {
		if (isDeleting) return;
		if (!nextOpen) setError(null);
		onOpenChange(nextOpen);
	}

	async function handleDelete() {
		if (!lease || isDeleting) return;
		setIsDeleting(true);
		setError(null);
		const deleteError = await onConfirmDelete(lease.id);
		if (deleteError) {
			setError(deleteError);
			setIsDeleting(false);
			return;
		}
		setIsDeleting(false);
		onOpenChange(false);
	}

	return (
		<Dialog open={lease !== null} onOpenChange={handleOpenChange}>
			<DialogContent
				showCloseButton={!isDeleting}
				onEscapeKeyDown={(event) => isDeleting && event.preventDefault()}
				onPointerDownOutside={(event) => isDeleting && event.preventDefault()}
				className="rounded-xl border-border bg-card sm:max-w-md"
			>
				<DialogHeader>
					<DialogTitle className="flex items-center gap-2 text-base font-semibold text-foreground">
						<Trash2Icon className="size-4 shrink-0 text-destructive-text" aria-hidden="true" />
						<span>Delete Static DHCP Lease?</span>
					</DialogTitle>
					<DialogDescription className="text-sm text-muted-foreground">
						The device will receive a dynamic IP from the DHCP pool the next time it renews its
						lease.
					</DialogDescription>
				</DialogHeader>

				{lease ? (
					<div className="space-y-3">
						<div className="space-y-1.5 rounded-lg border border-border bg-muted/40 px-3 py-2.5">
							<p title={displayName} className="truncate text-sm font-medium text-foreground">
								{displayName}
							</p>
							<div className="flex flex-wrap items-center justify-between gap-2 font-mono text-xs text-muted-foreground tabular-nums">
								<span>{lease.macAddress}</span>
								<span className="text-foreground">{lease.ipAddress}</span>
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
						disabled={isDeleting || lease === null}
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
								<span>Delete Reservation</span>
							</>
						)}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
