import { useState } from "react";
import { AlertCircleIcon, Loader2Icon, Trash2Icon } from "lucide-react";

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
import { getRouterErrorGuidance } from "@/lib/formatters";
import type { RouterErrorPayload, WlanMacFilterRule } from "@/types/router";

export interface WlanMacDeleteDialogProps {
	rule: WlanMacFilterRule | null;
	onOpenChange: (open: boolean) => void;
	onConfirmDelete: (id: string) => Promise<RouterErrorPayload | null>;
}

export function WlanMacDeleteDialog({
	rule,
	onOpenChange,
	onConfirmDelete,
}: WlanMacDeleteDialogProps) {
	const [isDeleting, setIsDeleting] = useState(false);
	const [error, setError] = useState<RouterErrorPayload | null>(null);

	const errorGuidance = error ? getRouterErrorGuidance(error) : null;
	const displayName = rule?.name.trim() || "Unnamed rule";

	function handleOpenChange(nextOpen: boolean) {
		if (isDeleting) return;
		if (!nextOpen) setError(null);
		onOpenChange(nextOpen);
	}

	async function handleDelete() {
		if (!rule || isDeleting) return;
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
				onEscapeKeyDown={(event) => isDeleting && event.preventDefault()}
				onPointerDownOutside={(event) => isDeleting && event.preventDefault()}
				className="rounded-xl border-border bg-card sm:max-w-md"
			>
				<DialogHeader>
					<DialogTitle className="flex items-center gap-2 text-base font-semibold text-foreground">
						<Trash2Icon className="size-4 shrink-0 text-destructive" aria-hidden="true" />
						<span>Delete Wi-Fi MAC Rule?</span>
					</DialogTitle>
					<DialogDescription className="text-sm text-muted-foreground">
						Removes this MAC entry from your router&apos;s WLAN Access Control list immediately.
					</DialogDescription>
				</DialogHeader>

				{rule ? (
					<div className="space-y-3">
						<div className="flex min-w-0 items-center justify-between gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2.5">
							<div className="min-w-0 flex-1 space-y-0.5">
								<p title={displayName} className="truncate text-sm font-medium text-foreground">
									{displayName}
								</p>
								<p className="font-mono text-xs text-muted-foreground tabular-nums">
									{rule.macAddress}
								</p>
							</div>
							<Badge
								variant="outline"
								className="shrink-0 rounded-md border-border bg-card font-mono text-[11px] text-muted-foreground"
							>
								{rule.ssidAlias || rule.ssidId}
							</Badge>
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
