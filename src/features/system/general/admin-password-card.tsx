import { type FormEvent, useId, useState } from "react";
import {
	AlertCircleIcon,
	CheckIcon,
	EyeIcon,
	EyeOffIcon,
	KeyRoundIcon,
	Loader2Icon,
} from "lucide-react";

import {
	isUnsupportedFeatureError,
	UnsupportedCapabilityAlert,
} from "@/components/unsupported-capability-alert";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
import { resolveRouterCapabilities } from "@/lib/router-capabilities";
import { cn } from "@/lib/utils";
import {
	getAdminPasswordChecks,
	MAX_ADMIN_PASSWORD_LENGTH,
	validateAdminPassword,
	validateAdminPasswordChange,
} from "@/lib/validators";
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
	| { kind: "error"; error: RouterErrorPayload }
	| { kind: "success" };

const EMPTY: Record<FieldKey, string> = { current: "", next: "", confirm: "" };
const HIDDEN: Record<FieldKey, boolean> = { current: false, next: false, confirm: false };
const UNTOUCHED: Record<FieldKey, boolean> = { current: false, next: false, confirm: false };
const EYE_CLS = "absolute top-1/2 right-1.5 -translate-y-1/2";
const OK_CLS =
	"flex items-center gap-2 rounded-md border border-status-online/25 bg-status-online/10 px-3 py-2 text-xs text-foreground";

export function AdminPasswordCard({ hasSavedPassword }: AdminPasswordCardProps) {
	const routerInfo = useRouterStore((state) =>
		state.dashboard?.info
			? state.dashboard.info
			: state.connection.status === "connected"
				? state.connection.info
				: null,
	);
	const changeAdminPassword = useRouterStore((state) => state.changeAdminPassword);
	const baseId = useId();
	const [values, setValues] = useState(EMPTY);
	const [visible, setVisible] = useState(HIDDEN);
	const [touched, setTouched] = useState(UNTOUCHED);
	const [submitted, setSubmitted] = useState(false);
	const [feedback, setFeedback] = useState<Feedback>({ kind: "idle" });
	const [phase, setPhase] = useState<"closed" | "confirm" | "submitting">("closed");

	const capabilities = resolveRouterCapabilities(routerInfo);
	const isFeatureUnsupported = !capabilities.adminPasswordChange;
	const keychain = getKeychainName();
	const isUnsupportedError = feedback.kind === "error" && isUnsupportedFeatureError(feedback.error);
	const guidance =
		feedback.kind === "error" && !isUnsupportedError
			? getRouterErrorGuidance(feedback.error)
			: null;
	const busy = phase === "submitting";
	const close = () => !busy && setPhase("closed");
	const onOpen = (open: boolean) => !busy && setPhase(open ? "confirm" : "closed");
	const ready = Boolean(values.current && values.next && values.confirm);
	const successText = `Router admin password updated${hasSavedPassword ? ` and synced to ${keychain}.` : "."}`;

	const checks = getAdminPasswordChecks(values.next, values.current, values.confirm);
	const nextValidation = validateAdminPassword(values.next, values.current);

	const fieldErrors: Record<FieldKey, string | null> = {
		current:
			(touched.current || submitted) && values.current.length === 0
				? "Current password cannot be empty."
				: null,
		next:
			!checks.isPrintableAscii && values.next.length > 0
				? "New password must use printable ASCII characters only."
				: (touched.next || submitted) && !nextValidation.valid
					? nextValidation.error
					: null,
		confirm:
			touched.confirm || submitted
				? values.confirm.length === 0
					? "Please confirm the new password."
					: values.next !== values.confirm
						? "New password and confirmation do not match."
						: null
				: null,
	};

	const requirementItems = [
		{ label: "8–63 chars", met: checks.hasMinLength && checks.hasMaxLength, invalid: false },
		{ label: "Printable ASCII", met: checks.isPrintableAscii, invalid: !checks.isPrintableAscii },
		{ label: "15+ chars or 3/4 classes", met: checks.meetsComplexity, invalid: false },
		...(values.current.length > 0
			? [
					{
						label: "Differs from current",
						met: checks.differsFromCurrent,
						invalid: !checks.differsFromCurrent,
					},
				]
			: []),
	];

	function handleSubmit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		setSubmitted(true);
		setTouched({ current: true, next: true, confirm: true });

		const check = validateAdminPasswordChange({
			currentPassword: values.current,
			newPassword: values.next,
		});
		if (!check.valid || values.next !== values.confirm) {
			if (feedback.kind !== "idle") setFeedback({ kind: "idle" });
			return;
		}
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
		setTouched(UNTOUCHED);
		setSubmitted(false);
		setFeedback({ kind: "success" });
	}

	return (
		<>
			<Card className="flex flex-col gap-0 rounded-xl border-border bg-card py-0 shadow-none">
				<CardHeader className="gap-1 px-5 pt-5 pb-4">
					<CardTitle>
						<h2 className="flex items-center gap-2 text-sm leading-none font-semibold text-foreground">
							<KeyRoundIcon className="size-4 text-muted-foreground" aria-hidden="true" />
							<span>Router Admin Password</span>
						</h2>
					</CardTitle>
					<CardDescription className="text-xs text-muted-foreground">
						Update the active router account password over your local LAN session.
					</CardDescription>
				</CardHeader>
				<CardContent className="flex flex-1 flex-col px-5 pb-5">
					{isFeatureUnsupported ? (
						<UnsupportedCapabilityAlert
							feature="Admin Password Change"
							adapterLabel={capabilities.adapterLabel}
						/>
					) : (
						<form onSubmit={handleSubmit} noValidate className="flex flex-1 flex-col gap-3">
							{FIELDS.map(([key, label, autoComplete]) => {
								const id = `${baseId}-${key}`;
								const errorId = `${baseId}-${key}-err`;
								const error = fieldErrors[key];
								const shown = visible[key];
								const Icon = shown ? EyeOffIcon : EyeIcon;
								const describedBy =
									key === "next"
										? error
											? `${baseId}-p ${errorId}`
											: `${baseId}-p`
										: error
											? errorId
											: undefined;

								return (
									<div key={key} className="space-y-1.5">
										<div className="flex items-center justify-between gap-2">
											<Label htmlFor={id} className="text-xs font-medium text-foreground">
												{label}
											</Label>
											{key === "next" ? (
												<span
													title={`${values.next.length} of ${MAX_ADMIN_PASSWORD_LENGTH} characters`}
													className={cn(
														"shrink-0 font-mono text-[11px] tabular-nums",
														error ? "text-destructive-text" : "text-muted-foreground",
													)}
												>
													{values.next.length} / {MAX_ADMIN_PASSWORD_LENGTH}
												</span>
											) : null}
										</div>
										<div className="relative">
											<Input
												id={id}
												type={shown ? "text" : "password"}
												value={values[key]}
												maxLength={MAX_ADMIN_PASSWORD_LENGTH}
												disabled={busy}
												autoComplete={autoComplete}
												aria-required="true"
												aria-describedby={describedBy}
												aria-invalid={error !== null}
												onBlur={() => setTouched((prev) => ({ ...prev, [key]: true }))}
												onChange={(e) => {
													const nextValue = e.target.value.slice(0, MAX_ADMIN_PASSWORD_LENGTH);
													setValues((p) => ({ ...p, [key]: nextValue }));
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
										{error ? (
											<p id={errorId} role="alert" className="text-xs text-destructive-text">
												{error}
											</p>
										) : null}
									</div>
								);
							})}

							{values.next.length > 0 ? (
								<ul
									id={`${baseId}-p`}
									aria-label="Password requirements"
									className="flex flex-wrap gap-x-3 gap-y-1 text-xs"
								>
									{requirementItems.map((item) => (
										<li
											key={item.label}
											className={cn(
												"flex items-center gap-1",
												item.invalid
													? "text-destructive-text"
													: item.met
														? "text-foreground"
														: "text-muted-foreground",
											)}
										>
											<CheckIcon
												className={cn(
													"size-3 shrink-0",
													item.met ? "text-status-online" : "opacity-35",
												)}
												aria-hidden="true"
											/>
											<span>{item.label}</span>
										</li>
									))}
								</ul>
							) : (
								<p id={`${baseId}-p`} className="text-xs leading-relaxed text-muted-foreground">
									8–63 printable ASCII chars; at least 15 chars or 3 of uppercase, lowercase,
									digits, and symbols.
								</p>
							)}

							{isUnsupportedError && feedback.kind === "error" ? (
								<UnsupportedCapabilityAlert
									feature="Admin Password Change"
									adapterLabel={capabilities.adapterLabel}
									description={feedback.error.message}
								/>
							) : guidance ? (
								<Alert variant="destructive" className="rounded-lg">
									<AlertCircleIcon className="size-4" aria-hidden="true" />
									<AlertTitle>{guidance.title}</AlertTitle>
									<AlertDescription>{guidance.description}</AlertDescription>
								</Alert>
							) : null}
							{feedback.kind === "success" ? (
								<div role="status" aria-live="polite" className={OK_CLS}>
									<CheckIcon className="size-3.5 shrink-0 text-status-online" aria-hidden="true" />
									<span>{successText}</span>
								</div>
							) : null}
							<Button type="submit" size="sm" disabled={!ready || busy} className="mt-auto w-fit">
								<KeyRoundIcon className="size-3.5" aria-hidden="true" />
								Update Admin Password
							</Button>
						</form>
					)}
				</CardContent>
			</Card>
			<Dialog open={phase !== "closed"} onOpenChange={onOpen}>
				<DialogContent
					showCloseButton={!busy}
					className="rounded-xl border-border bg-card sm:max-w-md"
				>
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
