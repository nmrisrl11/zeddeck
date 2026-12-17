import { useId, useState } from "react";
import { AlertCircleIcon, Link2Icon, Loader2Icon } from "lucide-react";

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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getRouterErrorGuidance } from "@/lib/formatters";
import { cn } from "@/lib/utils";
import {
	clampUtf8Bytes,
	getUtf8ByteLength,
	MAX_RULE_NAME_BYTES,
	MAX_URL_FILTER_LENGTH,
	stripControlChars,
	validateRuleName,
	validateUrlFilterRulePayload,
} from "@/lib/validators";
import type { RouterErrorPayload, UrlFilterRule, UrlFilterRulePayload } from "@/types/router";

export interface UrlFilterDialogProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	rule: UrlFilterRule | null;
	onSave: (payload: UrlFilterRulePayload) => Promise<RouterErrorPayload | null>;
}

export function UrlFilterDialog({ open, onOpenChange, rule, onSave }: UrlFilterDialogProps) {
	const isEditing = rule !== null;
	const [name, setName] = useState(
		rule ? clampUtf8Bytes(stripControlChars(rule.name), MAX_RULE_NAME_BYTES) : "",
	);
	const [url, setUrl] = useState(
		rule ? stripControlChars(rule.url).slice(0, MAX_URL_FILTER_LENGTH) : "",
	);
	const [nameError, setNameError] = useState<string | null>(null);
	const [urlError, setUrlError] = useState<string | null>(null);
	const [submitError, setSubmitError] = useState<RouterErrorPayload | null>(null);
	const [isSaving, setIsSaving] = useState(false);

	const nameId = useId();
	const nameErrId = useId();
	const urlId = useId();
	const urlErrId = useId();

	const nameBytes = getUtf8ByteLength(name.trim());
	const errorGuidance = submitError ? getRouterErrorGuidance(submitError) : null;

	async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (isSaving) return;

		const nameCheck = validateRuleName(name);
		const fullCheck = validateUrlFilterRulePayload({
			id: rule ? rule.id : null,
			name: nameCheck.valid ? nameCheck.value : "placeholder",
			url,
		});

		const nextNameErr = nameCheck.valid ? null : nameCheck.error;
		const nextUrlErr = fullCheck.valid ? null : fullCheck.error;
		if (nextNameErr || nextUrlErr) {
			setNameError(nextNameErr);
			setUrlError(nextUrlErr);
			return;
		}

		const finalCheck = validateUrlFilterRulePayload({
			id: rule ? rule.id : null,
			name,
			url,
		});
		if (!finalCheck.valid) {
			setUrlError(finalCheck.error);
			return;
		}

		setNameError(null);
		setUrlError(null);
		setSubmitError(null);
		setIsSaving(true);
		const err = await onSave(finalCheck.value);
		if (err) {
			setSubmitError(err);
			setIsSaving(false);
			return;
		}
		setIsSaving(false);
		onOpenChange(false);
	}

	return (
		<Dialog open={open} onOpenChange={(nextOpen) => !isSaving && onOpenChange(nextOpen)}>
			<DialogContent
				showCloseButton={!isSaving}
				onEscapeKeyDown={(event) => isSaving && event.preventDefault()}
				onPointerDownOutside={(event) => isSaving && event.preventDefault()}
				className="rounded-xl border-border bg-card sm:max-w-md"
			>
				<DialogHeader>
					<DialogTitle className="flex items-center gap-2 text-base font-semibold text-foreground">
						<Link2Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
						<span>{isEditing ? "Edit URL Filter Rule" : "Add URL Filter Rule"}</span>
					</DialogTitle>
					<DialogDescription className="text-sm text-muted-foreground">
						Match a domain or URL substring against the active URL filter policy.
					</DialogDescription>
				</DialogHeader>

				<form onSubmit={(event) => void handleSubmit(event)} noValidate className="space-y-4">
					<div className="space-y-1.5">
						<div className="flex items-center justify-between gap-2">
							<Label htmlFor={nameId} className="text-xs font-medium text-foreground">
								Rule Name
							</Label>
							<span
								className={cn(
									"shrink-0 font-mono text-[11px] tabular-nums",
									nameBytes > MAX_RULE_NAME_BYTES || nameError
										? "text-destructive-text"
										: "text-muted-foreground",
								)}
							>
								{nameBytes}/{MAX_RULE_NAME_BYTES}B
							</span>
						</div>
						<Input
							id={nameId}
							type="text"
							value={name}
							maxLength={MAX_RULE_NAME_BYTES}
							disabled={isSaving}
							placeholder="e.g. Social Media"
							autoComplete="off"
							aria-required="true"
							aria-invalid={Boolean(nameError)}
							aria-describedby={nameError ? nameErrId : undefined}
							onChange={(event) => {
								setName(clampUtf8Bytes(stripControlChars(event.target.value), MAX_RULE_NAME_BYTES));
								setNameError(null);
							}}
							className="text-sm"
						/>
						{nameError ? (
							<p id={nameErrId} role="alert" className="text-xs text-destructive-text">
								{nameError}
							</p>
						) : null}
					</div>

					<div className="space-y-1.5">
						<div className="flex items-center justify-between gap-2">
							<Label htmlFor={urlId} className="text-xs font-medium text-foreground">
								URL / Domain
							</Label>
							<span
								className={cn(
									"shrink-0 font-mono text-[11px] tabular-nums",
									urlError ? "text-destructive-text" : "text-muted-foreground",
								)}
							>
								{url.trim().length}/{MAX_URL_FILTER_LENGTH}
							</span>
						</div>
						<Input
							id={urlId}
							type="text"
							value={url}
							maxLength={MAX_URL_FILTER_LENGTH}
							disabled={isSaving}
							placeholder="e.g. example.com"
							autoComplete="off"
							spellCheck={false}
							aria-required="true"
							aria-invalid={Boolean(urlError)}
							aria-describedby={urlError ? urlErrId : undefined}
							onChange={(event) => {
								setUrl(stripControlChars(event.target.value).slice(0, MAX_URL_FILTER_LENGTH));
								setUrlError(null);
							}}
							className="font-mono text-sm"
						/>
						{urlError ? (
							<p id={urlErrId} role="alert" className="text-xs text-destructive-text">
								{urlError}
							</p>
						) : null}
					</div>

					{errorGuidance ? (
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
							disabled={isSaving}
							onClick={() => onOpenChange(false)}
						>
							Cancel
						</Button>
						<Button type="submit" disabled={isSaving}>
							{isSaving ? (
								<>
									<Loader2Icon className="size-4 motion-safe:animate-spin" aria-hidden="true" />
									<span>Saving…</span>
								</>
							) : (
								<span>{isEditing ? "Save Changes" : "Add Rule"}</span>
							)}
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}
