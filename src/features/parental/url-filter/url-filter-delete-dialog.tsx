import { useState } from "react";
import { AlertCircleIcon, AlertTriangleIcon, Loader2Icon, Trash2Icon } from "lucide-react";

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
import type { RouterErrorPayload, UrlFilterRule } from "@/types/router";

export interface UrlFilterDeleteDialogProps {
	rule: UrlFilterRule | null;
	onOpenChange: (open: boolean) => void;
	onConfirmDelete: (id: string) => Promise<RouterErrorPayload | null>;
}

export function UrlFilterDeleteDialog({
	rule,
	onOpenChange,
	onConfirmDelete,
}: UrlFilterDeleteDialogProps) {
	const [isDeleting, setIsDeleting] = useState(false);
	const [error, setError] = useState<RouterErrorPayload | null>(null);

	const errorGuidance = error ? getRouterErrorGuidance(error) : null;
	const displayName = rule?.name.trim() || "Unnamed rule";

	async function handleDelete() {
		if (!rule || isDeleting) return;
		setIsDeleting(true);
		setError(null);
		const err = await onConfirmDelete(rule.id);
		if (err) {
			setError(err);
			setIsDeleting(false);
			return;
		}
		setIsDeleting(false);
		onOpenChange(false);
	}

	return (
		<Dialog open={rule !== null} onOpenChange={(open) => !isDeleting && onOpenChange(open)}>
			<DialogContent
				showCloseButton={!isDeleting}
				onEscapeKeyDown={(event) => isDeleting && event.preventDefault()}
				onPointerDownOutside={(event) => isDeleting && event.preventDefault()}
				className="rounded-xl border-border bg-card sm:max-w-md"
			>
				<DialogHeader>
					<DialogTitle className="flex items-center gap-2 text-base font-semibold text-foreground">
						<Trash2Icon className="size-4 shrink-0 text-destructive-text" aria-hidden="true" />
						<span>Delete URL Filter Rule?</span>
					</DialogTitle>
					<DialogDescription className="text-sm text-muted-foreground">
						This domain or URL entry will be removed from your router&apos;s URL filter list.
					</DialogDescription>
				</DialogHeader>

				{rule ? (
					<div className="space-y-3">
						<div className="space-y-1 rounded-lg border border-border bg-muted/40 px-3 py-2.5">
							<p title={displayName} className="truncate text-sm font-medium text-foreground">
								{displayName}
							</p>
							<p title={rule.url} className="truncate font-mono text-xs text-muted-foreground">
								{rule.url}
							</p>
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
						onClick={() => onOpenChange(false)}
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

export interface UrlFilterWhitelistDialogProps {
	open: boolean;
	ruleCount: number;
	isUpdating: boolean;
	onCancel: () => void;
	onConfirm: () => void;
}

export function UrlFilterWhitelistDialog({
	open,
	ruleCount,
	isUpdating,
	onCancel,
	onConfirm,
}: UrlFilterWhitelistDialogProps) {
	return (
		<Dialog open={open} onOpenChange={(nextOpen) => !nextOpen && !isUpdating && onCancel()}>
			<DialogContent className="rounded-xl border-border bg-card sm:max-w-md">
				<DialogHeader>
					<DialogTitle className="flex items-center gap-2 text-base font-semibold text-foreground">
						<AlertTriangleIcon
							className="size-4 shrink-0 text-destructive-text"
							aria-hidden="true"
						/>
						<span>Enable White List URL Filtering?</span>
					</DialogTitle>
					<DialogDescription className="text-sm text-muted-foreground">
						White List mode blocks every website across your LAN except the {ruleCount}{" "}
						{ruleCount === 1 ? "rule" : "rules"} explicitly listed.
					</DialogDescription>
				</DialogHeader>

				<Alert variant="caution-destructive">
					<AlertTriangleIcon aria-hidden="true" />
					<AlertTitle>Broad web access restriction</AlertTitle>
					<AlertDescription>
						{ruleCount === 0
							? "Your URL list is currently empty. Enabling White List now will block all HTTP/HTTPS browsing until allowed domains are added."
							: "Unlisted websites, APIs, and OS updates will be blocked until added to the White List."}
					</AlertDescription>
				</Alert>

				<DialogFooter>
					<Button type="button" variant="outline" disabled={isUpdating} onClick={onCancel}>
						Cancel
					</Button>
					<Button type="button" variant="destructive" disabled={isUpdating} onClick={onConfirm}>
						{isUpdating ? "Applying…" : "Enable White List"}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
