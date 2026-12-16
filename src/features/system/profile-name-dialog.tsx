import { type FormEvent, useId, useState } from "react";
import { AlertCircleIcon, Loader2Icon } from "lucide-react";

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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { APP_CONFIG } from "@/config/app";
import { formatGatewayHost } from "@/lib/formatters";
import {
	MAX_PROFILE_NAME_LENGTH,
	MAX_USERNAME_LENGTH,
	stripControlChars,
	validateProfileName,
	validateUsername,
} from "@/lib/validators";
import type { RouterErrorPayload, SaveRouterProfilePayload } from "@/types/router";

export interface ProfileDialogTarget {
	id?: string;
	name: string;
	gatewayUrl: string;
	username: string;
	mode: "rename" | "saveCurrent";
}

export interface ProfileNameDialogProps {
	target: ProfileDialogTarget | null;
	onOpenChange: (open: boolean) => void;
	onSave: (payload: SaveRouterProfilePayload) => Promise<RouterErrorPayload | null>;
}

function ProfileNameDialogForm({
	target,
	onClose,
	onSave,
	onSavingChange,
}: {
	target: ProfileDialogTarget;
	onClose: () => void;
	onSave: (payload: SaveRouterProfilePayload) => Promise<RouterErrorPayload | null>;
	onSavingChange: (saving: boolean) => void;
}) {
	const [name, setName] = useState(target.name);
	const [username, setUsername] = useState(target.username || APP_CONFIG.defaults.username);
	const [submitted, setSubmitted] = useState(false);
	const [isSaving, setIsSaving] = useState(false);
	const [error, setError] = useState<string | null>(null);

	const baseId = useId();
	const nameValidation = validateProfileName(name);
	const nameError = submitted && !nameValidation.valid ? nameValidation.error : null;

	const usernameValidation = validateUsername(username);
	const usernameError =
		target.mode === "saveCurrent" && submitted && !usernameValidation.valid
			? usernameValidation.error
			: null;

	const host = formatGatewayHost(target.gatewayUrl) || target.gatewayUrl;

	async function handleSubmit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		setSubmitted(true);
		setError(null);

		if (!nameValidation.valid) {
			return;
		}
		let resolvedUsername = target.username;
		if (target.mode === "saveCurrent") {
			if (!usernameValidation.valid) {
				return;
			}
			resolvedUsername = usernameValidation.value;
		}

		setIsSaving(true);
		onSavingChange(true);
		const saveError = await onSave({
			...(target.id ? { id: target.id } : {}),
			name: nameValidation.value,
			gatewayUrl: target.gatewayUrl,
			username: resolvedUsername,
		});
		setIsSaving(false);
		onSavingChange(false);

		if (saveError) {
			setError(saveError.message);
			return;
		}
		onClose();
	}

	return (
		<>
			<DialogHeader>
				<DialogTitle className="text-base">
					{target.mode === "rename" ? "Rename router profile" : "Save current router profile"}
				</DialogTitle>
				<DialogDescription>
					{target.mode === "rename"
						? `Update the display label for ${host}. Saved keychain credentials remain unchanged.`
						: `Save ${host} as a named router profile. Passwords are never exported or displayed.`}
				</DialogDescription>
			</DialogHeader>

			<form onSubmit={(event) => void handleSubmit(event)} noValidate className="space-y-3.5">
				<div className="space-y-1.5">
					<div className="flex items-center justify-between gap-2">
						<Label htmlFor={`${baseId}-name`} className="text-xs font-medium text-foreground">
							Profile Name
						</Label>
						<span className="font-mono text-[11px] text-muted-foreground tabular-nums">
							{name.length}/{MAX_PROFILE_NAME_LENGTH}
						</span>
					</div>
					<Input
						id={`${baseId}-name`}
						type="text"
						value={name}
						maxLength={MAX_PROFILE_NAME_LENGTH}
						disabled={isSaving}
						placeholder="Home Router"
						aria-required="true"
						aria-invalid={nameError !== null}
						aria-describedby={nameError ? `${baseId}-name-err` : undefined}
						onChange={(event) => {
							setName(stripControlChars(event.target.value).slice(0, MAX_PROFILE_NAME_LENGTH));
							if (error) setError(null);
						}}
					/>
					{nameError ? (
						<p id={`${baseId}-name-err`} role="alert" className="text-xs text-destructive-text">
							{nameError}
						</p>
					) : null}
				</div>

				{target.mode === "saveCurrent" ? (
					<div className="space-y-1.5">
						<Label htmlFor={`${baseId}-user`} className="text-xs font-medium text-foreground">
							Account Username
						</Label>
						<Input
							id={`${baseId}-user`}
							type="text"
							value={username}
							maxLength={MAX_USERNAME_LENGTH}
							disabled={isSaving}
							spellCheck={false}
							aria-required="true"
							aria-invalid={usernameError !== null}
							aria-describedby={usernameError ? `${baseId}-user-err` : undefined}
							onChange={(event) => {
								setUsername(stripControlChars(event.target.value).slice(0, MAX_USERNAME_LENGTH));
								if (error) setError(null);
							}}
							className="font-mono text-sm"
						/>
						{usernameError ? (
							<p id={`${baseId}-user-err`} role="alert" className="text-xs text-destructive-text">
								{usernameError}
							</p>
						) : null}
					</div>
				) : null}

				{error ? (
					<Alert variant="destructive" className="rounded-lg">
						<AlertCircleIcon className="size-4" aria-hidden="true" />
						<AlertDescription>{error}</AlertDescription>
					</Alert>
				) : null}

				<DialogFooter>
					<Button type="button" variant="outline" size="sm" disabled={isSaving} onClick={onClose}>
						Cancel
					</Button>
					<Button type="submit" size="sm" disabled={isSaving}>
						{isSaving ? (
							<Loader2Icon className="size-3.5 motion-safe:animate-spin" aria-hidden="true" />
						) : null}
						<span>{isSaving ? "Saving…" : "Save Profile"}</span>
					</Button>
				</DialogFooter>
			</form>
		</>
	);
}

export function ProfileNameDialog({ target, onOpenChange, onSave }: ProfileNameDialogProps) {
	const [isSaving, setIsSaving] = useState(false);

	return (
		<Dialog open={target !== null} onOpenChange={(open) => !isSaving && onOpenChange(open)}>
			<DialogContent
				showCloseButton={!isSaving}
				className="rounded-xl border-border bg-card sm:max-w-md"
			>
				{target ? (
					<ProfileNameDialogForm
						key={`${target.mode}-${target.id ?? target.gatewayUrl}-${target.name}`}
						target={target}
						onClose={() => onOpenChange(false)}
						onSave={onSave}
						onSavingChange={setIsSaving}
					/>
				) : null}
			</DialogContent>
		</Dialog>
	);
}
