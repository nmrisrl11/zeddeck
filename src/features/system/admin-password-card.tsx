import { type FormEvent, useId, useState } from "react";
import {
	AlertCircleIcon,
	CheckIcon,
	EyeIcon,
	EyeOffIcon,
	KeyRoundIcon,
	Loader2Icon,
} from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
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
import { getKeychainName } from "@/lib/platform";
import { validateAdminPasswordChange } from "@/lib/validators";
import { useRouterStore } from "@/stores/router-store";
import type { RouterErrorPayload } from "@/types/router";

export interface AdminPasswordCardProps {
	hasSavedPassword: boolean;
}

const FIELDS = [
	["current", "Current Password", "current-password"],
	["next", "New Password", "new-password"],
	["confirm", "Confirm New Password", "new-password"],
] as const;

type FieldKey = (typeof FIELDS)[number][0];
type Feedback =
	| { kind: "idle" }
	| { kind: "validation"; message: string }
	| { kind: "error"; error: RouterErrorPayload }
	| { kind: "success" };

const EMPTY: Record<FieldKey, string> = { current: "", next: "", confirm: "" };
const HIDDEN: Record<FieldKey, boolean> = { current: false, next: false, confirm: false };
const EYE_CLS =
	"absolute top-1/2 right-1.5 -translate-y-1/2 text-muted-foreground transition-colors hover:text-foreground";
const OK_CLS =
	"flex items-center gap-2 rounded-md border border-primary/30 bg-primary/10 px-3 py-2 text-xs text-foreground";

export function AdminPasswordCard({ hasSavedPassword }: AdminPasswordCardProps) {
	const changeAdminPassword = useRouterStore((state) => state.changeAdminPassword);
	const baseId = useId();
	const [values, setValues] = useState(EMPTY);
	const [visible, setVisible] = useState(HIDDEN);
	const [feedback, setFeedback] = useState<Feedback>({ kind: "idle" });
	const [phase, setPhase] = useState<"closed" | "confirm" | "submitting">("closed");

	const keychain = getKeychainName();
	const guidance = feedback.kind === "error" ? getRouterErrorGuidance(feedback.error) : null;
	const invalid = feedback.kind === "validation";
	const busy = phase === "submitting";
	const close = () => !busy && setPhase("closed");
	const onOpen = (open: boolean) => !busy && setPhase(open ? "confirm" : "closed");
	const ready = Boolean(values.current && values.next && values.confirm);
	const errRef = invalid ? `${baseId}-e` : undefined;
	const successText = `Router admin password updated${hasSavedPassword ? ` and synced to ${keychain}.` : "."}`;

	function handleSubmit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const check = validateAdminPasswordChange({
			currentPassword: values.current,
			newPassword: values.next,
		});
		const msg = !check.valid
			? check.error
			: values.next !== values.confirm
				? "New password and confirmation do not match."
				: null;
		if (msg) return setFeedback({ kind: "validation", message: msg });
		setFeedback({ kind: "idle" });
		setPhase("confirm");
	}

	async function handleConfirm() {
		setPhase("submitting");
		const error = await changeAdminPassword({
			currentPassword: values.current,
			newPassword: values.next,
		});
		setPhase("closed");
		if (error) return setFeedback({ kind: "error", error });
		setValues(EMPTY);
		setVisible(HIDDEN);
		setFeedback({ kind: "success" });
	}

	return (
		<>
			<Card className="flex flex-col gap-4 rounded-xl border-border bg-card p-5 shadow-none">
				<div className="space-y-1">
					<h2 className="flex items-center gap-2 text-sm leading-none font-semibold text-foreground">
						<KeyRoundIcon className="size-4 text-primary" aria-hidden="true" />
						Router Admin Password
					</h2>
					<p className="text-xs text-muted-foreground">
						Update the active router account password over your local LAN session.
					</p>
				</div>
				<form onSubmit={handleSubmit} noValidate className="flex flex-1 flex-col gap-3">
					{FIELDS.map(([key, label, autoComplete]) => {
						const id = `${baseId}-${key}`;
						const shown = visible[key];
						const Icon = shown ? EyeOffIcon : EyeIcon;
						const describedBy =
							key === "next" ? (errRef ? `${baseId}-p ${errRef}` : `${baseId}-p`) : errRef;
						return (
							<div key={key} className="space-y-1.5">
								<Label htmlFor={id} className="text-xs font-medium text-foreground">
									{label}
								</Label>
								<div className="relative">
									<Input
										id={id}
										type={shown ? "text" : "password"}
										value={values[key]}
										disabled={busy}
										autoComplete={autoComplete}
										aria-required="true"
										aria-describedby={describedBy}
										aria-invalid={invalid}
										onChange={(e) => {
											setValues((p) => ({ ...p, [key]: e.target.value }));
											if (feedback.kind !== "idle") setFeedback({ kind: "idle" });
										}}
										className="pr-9 font-mono text-sm"
									/>
									<Button
										type="button"
										variant="ghost"
										size="icon-xs"
										disabled={busy}
										aria-label={`${shown ? "Hide" : "Show"} ${label.toLowerCase()}`}
										aria-pressed={shown}
										onClick={() => setVisible((p) => ({ ...p, [key]: !p[key] }))}
										className={EYE_CLS}
									>
										<Icon className="size-3.5" aria-hidden="true" />
									</Button>
								</div>
							</div>
						);
					})}
					<p id={`${baseId}-p`} className="text-xs leading-relaxed text-muted-foreground">
						8–63 printable ASCII chars; at least 15 chars or 3 of uppercase, lowercase, digits, and
						symbols.
					</p>
					{feedback.kind === "validation" ? (
						<p id={`${baseId}-e`} role="alert" className="text-xs font-medium text-destructive">
							{feedback.message}
						</p>
					) : null}
					{guidance ? (
						<Alert variant="destructive" className="rounded-lg border-destructive/40 bg-background">
							<AlertCircleIcon className="size-4" aria-hidden="true" />
							<AlertTitle>{guidance.title}</AlertTitle>
							<AlertDescription>{guidance.description}</AlertDescription>
						</Alert>
					) : null}
					{feedback.kind === "success" ? (
						<div role="status" aria-live="polite" className={OK_CLS}>
							<CheckIcon className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
							<span>{successText}</span>
						</div>
					) : null}
					<Button type="submit" size="sm" disabled={!ready || busy} className="mt-auto w-fit">
						<KeyRoundIcon className="size-3.5" aria-hidden="true" />
						Update Admin Password
					</Button>
				</form>
			</Card>
			<Dialog open={phase !== "closed"} onOpenChange={onOpen}>
				<DialogContent showCloseButton={!busy} className="rounded-xl bg-card sm:max-w-md">
					<DialogHeader>
						<DialogTitle className="text-base">Update router admin password?</DialogTitle>
						<DialogDescription>
							This updates the administrator password on your router immediately. If credentials are
							saved in {keychain}, they will be updated automatically.
						</DialogDescription>
					</DialogHeader>
					<DialogFooter>
						<Button type="button" variant="outline" disabled={busy} onClick={close}>
							Cancel
						</Button>
						<Button type="button" disabled={busy} onClick={() => void handleConfirm()}>
							{busy ? (
								<Loader2Icon className="size-4 motion-safe:animate-spin" aria-hidden="true" />
							) : null}
							{busy ? "Updating…" : "Update Password"}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</>
	);
}
