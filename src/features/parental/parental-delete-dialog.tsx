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
import type { ParentalControlRule, RouterErrorPayload } from "@/types/router";

export interface ParentalDeleteDialogProps {
	rule: ParentalControlRule | null;
	onOpenChange: (open: boolean) => void;
	onConfirmDelete: (id: string) => Promise<RouterErrorPayload | null>;
}

export function ParentalDeleteDialog({
	rule,
	onOpenChange,
	onConfirmDelete,
}: ParentalDeleteDialogProps) {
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
						<Trash2Icon className="size-4 shrink-0 text-destructive" aria-hidden="true" />
						<span>Delete Access Control Rule?</span>
					</DialogTitle>
					<DialogDescription className="text-sm text-muted-foreground">
						Removing this rule from the router immediately restores unrestricted internet access for
						its MAC address.
					</DialogDescription>
				</DialogHeader>

				{rule ? (
					<div className="space-y-3">
						<div className="flex min-w-0 items-center justify-between gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2.5">
							<span
								title={displayName}
								className="min-w-0 flex-1 truncate text-sm font-medium text-foreground"
							>
								{displayName}
							</span>
							<span className="shrink-0 font-mono text-xs text-muted-foreground tabular-nums">
								{rule.macAddress}
							</span>
						</div>

						{errorGuidance ? (
							<Alert
								variant="destructive"
								className="rounded-lg border-destructive/40 bg-background"
							>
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
						className="transition-colors duration-150"
					>
						Cancel
					</Button>
					<Button
						type="button"
						variant="destructive"
						disabled={isDeleting || rule === null}
						onClick={() => void handleDelete()}
						className="transition-colors duration-150"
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
