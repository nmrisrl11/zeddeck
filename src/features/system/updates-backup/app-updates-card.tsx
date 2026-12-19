import { useId, useState } from "react";
import {
	AlertCircleIcon,
	AlertTriangleIcon,
	ArrowDownToLineIcon,
	CheckIcon,
	Loader2Icon,
	RefreshCwIcon,
	ShieldCheckIcon,
} from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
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
import { Switch } from "@/components/ui/switch";
import { APP_CONFIG } from "@/config/app";
import { PreferenceRow } from "@/features/system/general/preference-row";
import { getAppUpdateErrorGuidance } from "@/lib/formatters";
import { useRouterStore } from "@/stores/router-store";

import pkg from "../../../../package.json";

function formatVersionLabel(version: string): string {
	const trimmed = version.trim();
	if (trimmed.length === 0) return "v1.0.0";
	return trimmed.startsWith("v") || trimmed.startsWith("V") ? trimmed : `v${trimmed}`;
}

export function AppUpdatesCard() {
	const appUpdateStatus = useRouterStore((state) => state.appUpdateStatus);
	const isCheckingUpdates = useRouterStore((state) => state.isCheckingUpdates);
	const isInstallingUpdate = useRouterStore((state) => state.isInstallingUpdate);
	const updateError = useRouterStore((state) => state.updateError);
	const autoCheckUpdates = useRouterStore((state) => state.autoCheckUpdates);
	const setAutoCheckUpdates = useRouterStore((state) => state.setAutoCheckUpdates);
	const checkForAppUpdate = useRouterStore((state) => state.checkForAppUpdate);
	const installAppUpdate = useRouterStore((state) => state.installAppUpdate);

	const [confirmInstallOpen, setConfirmInstallOpen] = useState(false);
	const baseId = useId();

	const currentVersion = formatVersionLabel(appUpdateStatus?.currentVersion ?? pkg.version);
	const latestVersion = appUpdateStatus?.latestVersion
		? formatVersionLabel(appUpdateStatus.latestVersion)
		: null;
	const guidance = updateError ? getAppUpdateErrorGuidance(updateError) : null;
	const isBusy = isCheckingUpdates || isInstallingUpdate;

	async function handleConfirmInstall() {
		const error = await installAppUpdate();
		if (error) setConfirmInstallOpen(false);
	}

	return (
		<>
			<Card className="flex flex-col gap-0 rounded-xl border-border bg-card py-0 shadow-none">
				<CardHeader className="gap-1 px-5 pt-5 pb-4">
					<CardTitle>
						<h2 className="flex items-center gap-2 text-sm leading-none font-semibold text-foreground">
							<ArrowDownToLineIcon className="size-4 text-muted-foreground" aria-hidden="true" />
							<span>App Updates</span>
						</h2>
					</CardTitle>
					<CardDescription className="text-xs text-muted-foreground">
						Signed desktop release checks from GitHub Releases with explicit consent.
					</CardDescription>
				</CardHeader>

				<CardContent className="flex flex-1 flex-col gap-3.5 px-5 pb-5">
					<div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-muted/35 p-3.5">
						<div className="min-w-0 space-y-0.5">
							<p className="text-xs text-muted-foreground">Installed Version</p>
							<p className="font-mono text-sm font-medium text-foreground tabular-nums">
								{APP_CONFIG.name} {currentVersion}
							</p>
						</div>
						<Button
							type="button"
							variant="outline"
							size="sm"
							disabled={isBusy}
							onClick={() => void checkForAppUpdate()}
							className="shrink-0"
						>
							{isCheckingUpdates ? (
								<>
									<Loader2Icon className="size-3.5 motion-safe:animate-spin" aria-hidden="true" />
									<span>Checking…</span>
								</>
							) : (
								<>
									<RefreshCwIcon className="size-3.5" aria-hidden="true" />
									<span>Check for updates</span>
								</>
							)}
						</Button>
					</div>

					<PreferenceRow
						icon={ShieldCheckIcon}
						controlId={`${baseId}-auto`}
						descId={`${baseId}-auto-desc`}
						title="Check for updates on startup"
						description="Only queries GitHub Releases — zero router or device data sent."
						control={
							<Switch
								id={`${baseId}-auto`}
								checked={autoCheckUpdates}
								disabled={isBusy}
								aria-describedby={`${baseId}-auto-desc`}
								onCheckedChange={setAutoCheckUpdates}
							/>
						}
					/>

					{guidance ? (
						<Alert variant="destructive" className="rounded-lg">
							<AlertCircleIcon className="size-4" aria-hidden="true" />
							<AlertTitle>{guidance.title}</AlertTitle>
							<AlertDescription>{guidance.description}</AlertDescription>
						</Alert>
					) : null}

					{appUpdateStatus && !appUpdateStatus.configured ? (
						<Alert variant="caution" className="px-3.5 py-2.5">
							<AlertTriangleIcon aria-hidden="true" />
							<AlertDescription>
								{appUpdateStatus.message || "Signed updater key not configured in this build."}
							</AlertDescription>
						</Alert>
					) : null}

					{appUpdateStatus && appUpdateStatus.configured && !appUpdateStatus.updateAvailable ? (
						<div
							role="status"
							aria-live="polite"
							className="flex items-center gap-2 rounded-lg border border-status-online/25 bg-status-online/10 px-3 py-2.5 text-xs text-foreground"
						>
							<CheckIcon className="size-3.5 shrink-0 text-status-online" aria-hidden="true" />
							<span>{appUpdateStatus.message || `${APP_CONFIG.name} is up to date.`}</span>
						</div>
					) : null}

					{appUpdateStatus && appUpdateStatus.configured && appUpdateStatus.updateAvailable ? (
						<div className="space-y-3 rounded-lg border border-border bg-muted/35 p-3.5">
							<div className="flex flex-wrap items-center justify-between gap-2">
								<div className="flex min-w-0 items-center gap-2">
									<Badge variant="status" className="font-mono tabular-nums">
										{latestVersion ?? "Update ready"}
									</Badge>
									<p className="truncate text-xs font-medium text-foreground">
										{appUpdateStatus.message}
									</p>
								</div>
								<Button
									type="button"
									size="sm"
									disabled={isBusy}
									onClick={() => setConfirmInstallOpen(true)}
								>
									<ArrowDownToLineIcon className="size-3.5" aria-hidden="true" />
									<span>Download &amp; Install</span>
								</Button>
							</div>
							{appUpdateStatus.releaseNotes ? (
								<div className="max-h-36 overflow-y-auto rounded-md border border-border bg-card p-2.5 font-mono text-xs leading-relaxed whitespace-pre-wrap text-muted-foreground">
									{appUpdateStatus.releaseNotes}
								</div>
							) : null}
						</div>
					) : null}
				</CardContent>
			</Card>

			<Dialog
				open={confirmInstallOpen}
				onOpenChange={(open) => !isInstallingUpdate && setConfirmInstallOpen(open)}
			>
				<DialogContent
					showCloseButton={!isInstallingUpdate}
					className="rounded-xl border-border bg-card sm:max-w-md"
				>
					<DialogHeader>
						<DialogTitle className="text-base">
							Install {APP_CONFIG.name} {latestVersion ?? "update"}?
						</DialogTitle>
						<DialogDescription>
							The signed update package will be verified before installation.
						</DialogDescription>
					</DialogHeader>
					<Alert variant="caution" className="px-3.5 py-2.5">
						<AlertTriangleIcon aria-hidden="true" />
						<AlertDescription>
							{APP_CONFIG.name} will log out of your active router session and restart automatically
							to finish applying the update.
						</AlertDescription>
					</Alert>
					<DialogFooter>
						<Button
							type="button"
							variant="outline"
							size="sm"
							disabled={isInstallingUpdate}
							onClick={() => setConfirmInstallOpen(false)}
						>
							Cancel
						</Button>
						<Button
							type="button"
							size="sm"
							disabled={isInstallingUpdate}
							onClick={() => void handleConfirmInstall()}
						>
							{isInstallingUpdate ? (
								<Loader2Icon className="size-3.5 motion-safe:animate-spin" aria-hidden="true" />
							) : (
								<ArrowDownToLineIcon className="size-3.5" aria-hidden="true" />
							)}
							<span>{isInstallingUpdate ? "Installing…" : "Download & Install"}</span>
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</>
	);
}
