import { useState } from "react";
import {
	CheckIcon,
	KeyRoundIcon,
	Loader2Icon,
	LogOutIcon,
	ShieldCheckIcon,
	Trash2Icon,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatGatewayHost } from "@/lib/formatters";
import { getKeychainName } from "@/lib/platform";
import type { SavedProfile } from "@/types/router";

export interface SessionCredentialsCardProps {
	gatewayUrl: string;
	savedProfile: SavedProfile | null;
	onForgetSavedProfile: () => Promise<boolean>;
	onDisconnect: () => Promise<void>;
}

export function SessionCredentialsCard({
	gatewayUrl,
	savedProfile,
	onForgetSavedProfile,
	onDisconnect,
}: SessionCredentialsCardProps) {
	const [isForgetting, setIsForgetting] = useState(false);
	const [isDisconnecting, setIsDisconnecting] = useState(false);
	const [removedFeedback, setRemovedFeedback] = useState(false);

	const activeHost = formatGatewayHost(gatewayUrl) || "—";
	const keychainName = getKeychainName();
	const hasSavedPassword = savedProfile?.hasSavedPassword === true;
	const showRemovedFeedback = removedFeedback && savedProfile === null;
	const isBusy = isForgetting || isDisconnecting;

	async function handleForget() {
		setIsForgetting(true);
		setRemovedFeedback(false);
		const removed = await onForgetSavedProfile();
		setIsForgetting(false);
		if (removed) {
			setRemovedFeedback(true);
		}
	}

	async function handleDisconnect() {
		setIsDisconnecting(true);
		await onDisconnect();
		setIsDisconnecting(false);
	}

	return (
		<Card className="flex flex-col gap-0 rounded-xl border-border bg-card py-0 shadow-none">
			<CardHeader className="gap-1 px-5 pt-5 pb-4">
				<CardTitle>
					<h2 className="flex items-center gap-2 text-sm leading-none font-semibold text-foreground">
						<KeyRoundIcon className="size-4 text-primary" aria-hidden="true" />
						<span>Session &amp; Credentials</span>
					</h2>
				</CardTitle>
				<CardDescription className="text-xs text-muted-foreground">
					Active router session and {keychainName} storage.
				</CardDescription>
			</CardHeader>

			<CardContent className="flex flex-1 flex-col gap-4 px-5 pb-5">
				<div className="space-y-3 rounded-lg border border-border bg-muted/35 p-3.5">
					<div className="flex min-w-0 items-start justify-between gap-3">
						<div className="min-w-0 space-y-1">
							<p className="text-xs text-muted-foreground">Active Gateway Host</p>
							<p
								title={activeHost}
								className="truncate font-mono text-sm font-medium text-foreground tabular-nums"
							>
								{activeHost}
							</p>
						</div>

						<Badge
							variant="outline"
							className="shrink-0 gap-1.5 rounded-md border-primary/30 bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary"
						>
							<span className="size-1.5 rounded-full bg-primary" aria-hidden="true" />
							<span>Connected</span>
						</Badge>
					</div>

					<p className="text-xs leading-relaxed text-muted-foreground">
						Disconnecting cleanly logs out of your router&apos;s single admin session so browser
						panels aren&apos;t left locked.
					</p>

					<Button
						type="button"
						variant="outline"
						size="sm"
						disabled={isBusy}
						onClick={() => void handleDisconnect()}
						className="transition-colors duration-150 hover:border-destructive/40 hover:bg-destructive/10 hover:text-destructive"
					>
						{isDisconnecting ? (
							<>
								<Loader2Icon className="size-3.5 motion-safe:animate-spin" aria-hidden="true" />
								<span>Disconnecting…</span>
							</>
						) : (
							<>
								<LogOutIcon className="size-3.5" aria-hidden="true" />
								<span>Disconnect</span>
							</>
						)}
					</Button>
				</div>

				<div className="flex flex-1 flex-col justify-between gap-3 rounded-lg border border-border bg-muted/35 p-3.5">
					<div className="space-y-2.5">
						<div className="flex min-w-0 items-start gap-2.5">
							<div className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-md border border-border bg-card">
								{hasSavedPassword ? (
									<ShieldCheckIcon className="size-4 text-primary" aria-hidden="true" />
								) : (
									<KeyRoundIcon className="size-4 text-muted-foreground" aria-hidden="true" />
								)}
							</div>
							<div className="min-w-0 space-y-0.5">
								<p className="text-xs font-medium text-foreground">
									{hasSavedPassword ? `Saved in ${keychainName}` : "Not saved on this device"}
								</p>
								{savedProfile ? (
									<p
										title={savedProfile.username}
										className="truncate text-xs text-muted-foreground"
									>
										Account:{" "}
										<span className="font-mono text-foreground">{savedProfile.username}</span>
									</p>
								) : (
									<p className="text-xs text-muted-foreground">
										Passwords are never written to disk in plaintext or exposed to the UI.
									</p>
								)}
							</div>
						</div>

						{showRemovedFeedback ? (
							<div
								role="status"
								aria-live="polite"
								className="flex items-center gap-2 rounded-md border border-primary/30 bg-primary/10 px-2.5 py-2 text-xs text-foreground"
							>
								<CheckIcon className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
								<span>Saved credentials removed from {keychainName}</span>
							</div>
						) : null}
					</div>

					<div>
						<Button
							type="button"
							variant="outline"
							size="sm"
							disabled={savedProfile === null || isBusy}
							onClick={() => void handleForget()}
							className="transition-colors duration-150"
						>
							{isForgetting ? (
								<>
									<Loader2Icon className="size-3.5 motion-safe:animate-spin" aria-hidden="true" />
									<span>Removing…</span>
								</>
							) : (
								<>
									<Trash2Icon className="size-3.5" aria-hidden="true" />
									<span>Forget Saved Credentials</span>
								</>
							)}
						</Button>
					</div>
				</div>
			</CardContent>
		</Card>
	);
}
