import { useEffect, useState } from "react";
import {
	AlertCircleIcon,
	BookmarkPlusIcon,
	CheckIcon,
	KeyRoundIcon,
	Loader2Icon,
	LogOutIcon,
	ShieldCheckIcon,
} from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { APP_CONFIG } from "@/config/app";
import {
	ProfileNameDialog,
	type ProfileDialogTarget,
} from "@/features/system/general/profile-name-dialog";
import { SavedProfilesList } from "@/features/system/general/saved-profiles-list";
import { formatGatewayHost } from "@/lib/formatters";
import { getKeychainName } from "@/lib/platform";
import { useRouterStore } from "@/stores/router-store";
import type { RouterErrorPayload, SavedProfile, SaveRouterProfilePayload } from "@/types/router";

export interface SessionCredentialsCardProps {
	gatewayUrl: string;
	savedProfile: SavedProfile | null;
	onForgetSavedProfile: () => Promise<boolean>;
	onDisconnect: () => Promise<void>;
}

type StatusFeedback =
	| { kind: "idle" }
	| { kind: "removed"; text: string }
	| { kind: "saved"; text: string }
	| { kind: "error"; text: string };

export function SessionCredentialsCard({
	gatewayUrl,
	savedProfile,
	onForgetSavedProfile,
	onDisconnect,
}: SessionCredentialsCardProps) {
	const routerInfo = useRouterStore((state) =>
		state.dashboard?.info
			? state.dashboard.info
			: state.connection.status === "connected"
				? state.connection.info
				: null,
	);
	const savedProfiles = useRouterStore((state) => state.savedProfiles);
	const savedProfilesLoaded = useRouterStore((state) => state.savedProfilesLoaded);
	const loadSavedProfiles = useRouterStore((state) => state.loadSavedProfiles);
	const saveRouterProfile = useRouterStore((state) => state.saveRouterProfile);
	const deleteRouterProfile = useRouterStore((state) => state.deleteRouterProfile);

	const [forgettingId, setForgettingId] = useState<string | null>(null);
	const [isDisconnecting, setIsDisconnecting] = useState(false);
	const [feedback, setFeedback] = useState<StatusFeedback>({ kind: "idle" });
	const [dialogTarget, setDialogTarget] = useState<ProfileDialogTarget | null>(null);

	useEffect(() => {
		if (!savedProfilesLoaded) {
			void loadSavedProfiles();
		}
	}, [savedProfilesLoaded, loadSavedProfiles]);

	const activeHost = formatGatewayHost(gatewayUrl) || "—";
	const keychainName = getKeychainName();
	const profiles = savedProfiles.profiles;
	const isBusy = forgettingId !== null || isDisconnecting;

	async function handleDisconnect() {
		setIsDisconnecting(true);
		await onDisconnect();
		setIsDisconnecting(false);
	}

	async function handleForgetSingle() {
		setForgettingId("single");
		setFeedback({ kind: "idle" });
		const removed = await onForgetSavedProfile();
		setForgettingId(null);
		if (removed) {
			setFeedback({ kind: "removed", text: `Saved credentials removed from ${keychainName}` });
		}
	}

	async function handleDeleteProfile(profileId: string) {
		setForgettingId(profileId);
		setFeedback({ kind: "idle" });
		const error = await deleteRouterProfile(profileId);
		setForgettingId(null);
		if (error) {
			setFeedback({ kind: "error", text: error.message });
			return;
		}
		setFeedback({ kind: "removed", text: `Saved credentials removed from ${keychainName}` });
	}

	async function handleSaveProfile(
		payload: SaveRouterProfilePayload,
	): Promise<RouterErrorPayload | null> {
		const error = await saveRouterProfile(payload);
		if (!error) {
			setFeedback({ kind: "saved", text: `Saved router profile "${payload.name}".` });
		}
		return error;
	}

	return (
		<>
			<Card className="flex flex-col gap-0 rounded-xl border-border bg-card py-0 shadow-none">
				<CardHeader className="gap-1 px-5 pt-5 pb-4">
					<CardTitle>
						<h2 className="flex items-center gap-2 text-sm leading-none font-semibold text-foreground">
							<KeyRoundIcon className="size-4 text-muted-foreground" aria-hidden="true" />
							<span>Session &amp; Credentials</span>
						</h2>
					</CardTitle>
					<CardDescription className="text-xs text-muted-foreground">
						Active router session and saved profiles in {keychainName}.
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
							<Badge variant="status" className="shrink-0 gap-1.5 px-2 py-0.5">
								<span className="size-1.5 rounded-full bg-status-online" aria-hidden="true" />
								<span>Connected</span>
							</Badge>
						</div>

						<p className="text-xs leading-relaxed text-muted-foreground">
							Disconnecting cleanly logs out of your router&apos;s single admin session so browser
							panels aren&apos;t left locked.
						</p>

						<Button
							type="button"
							variant="destructive-outline"
							size="sm"
							disabled={isBusy}
							onClick={() => void handleDisconnect()}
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

					<div className="flex flex-1 flex-col gap-2.5 rounded-lg border border-border bg-muted/35 p-3.5">
						<div className="flex flex-wrap items-center justify-between gap-2">
							<div className="flex min-w-0 items-center gap-2">
								{profiles.some((p) => p.hasSavedPassword) ? (
									<ShieldCheckIcon
										className="size-4 shrink-0 text-muted-foreground"
										aria-hidden="true"
									/>
								) : (
									<KeyRoundIcon
										className="size-4 shrink-0 text-muted-foreground"
										aria-hidden="true"
									/>
								)}
								<p className="truncate text-xs font-medium text-foreground">
									Saved Router Profiles
								</p>
								{profiles.length > 0 ? (
									<Badge variant="outline" className="px-1.5 py-0 font-mono tabular-nums">
										{profiles.length}
									</Badge>
								) : null}
							</div>

							{gatewayUrl ? (
								<Button
									type="button"
									variant="outline"
									size="xs"
									disabled={isBusy}
									onClick={() =>
										setDialogTarget({
											name: activeHost !== "—" ? activeHost : "Home Router",
											gatewayUrl,
											username: savedProfile?.username ?? APP_CONFIG.defaults.username,
											loginPath: savedProfile?.loginPath ?? null,
											adapterId:
												routerInfo?.capabilities?.adapterId ?? savedProfile?.adapterId ?? null,
											mode: "saveCurrent",
										})
									}
								>
									<BookmarkPlusIcon className="size-3" aria-hidden="true" />
									<span>Save Current</span>
								</Button>
							) : null}
						</div>

						<SavedProfilesList
							profiles={profiles}
							activeProfileId={savedProfiles.activeProfileId}
							forgettingId={forgettingId}
							disabled={isBusy}
							onRename={(profile, host) =>
								setDialogTarget({
									id: profile.id,
									name: profile.name || host,
									gatewayUrl: profile.gatewayUrl,
									username: profile.username,
									loginPath: profile.loginPath ?? null,
									adapterId: profile.adapterId ?? null,
									mode: "rename",
								})
							}
							onForgetSingle={() => void handleForgetSingle()}
							onDeleteProfile={(profileId) => void handleDeleteProfile(profileId)}
						/>

						{feedback.kind === "removed" || feedback.kind === "saved" ? (
							<div
								role="status"
								aria-live="polite"
								className="flex items-center gap-2 rounded-md border border-status-online/25 bg-status-online/10 px-2.5 py-2 text-xs text-foreground"
							>
								<CheckIcon className="size-3.5 shrink-0 text-status-online" aria-hidden="true" />
								<span>{feedback.text}</span>
							</div>
						) : null}

						{feedback.kind === "error" ? (
							<Alert variant="destructive" className="rounded-lg">
								<AlertCircleIcon className="size-4" aria-hidden="true" />
								<AlertDescription>{feedback.text}</AlertDescription>
							</Alert>
						) : null}
					</div>
				</CardContent>
			</Card>

			<ProfileNameDialog
				target={dialogTarget}
				onOpenChange={(open) => {
					if (!open) setDialogTarget(null);
				}}
				onSave={handleSaveProfile}
			/>
		</>
	);
}
