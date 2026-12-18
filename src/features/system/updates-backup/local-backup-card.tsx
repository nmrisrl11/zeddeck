import { type ChangeEvent, useRef, useState } from "react";
import {
	AlertCircleIcon,
	ArchiveIcon,
	CheckIcon,
	DownloadIcon,
	ShieldCheckIcon,
	UploadIcon,
} from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useTheme } from "@/hooks/use-theme";
import { readKnownMacs, writeKnownMacs } from "@/hooks/use-unknown-device-alerts";
import {
	createLocalBackup,
	parseAndValidateLocalBackup,
	serializeLocalBackup,
} from "@/lib/device-events";
import { removeDeviceLabel, setDeviceLabel, useDeviceLabels } from "@/lib/device-labels";
import { useRouterStore } from "@/stores/router-store";

type BackupFeedback =
	| { kind: "idle" }
	| { kind: "success"; message: string }
	| { kind: "error"; message: string };

function formatBackupFilename(date: Date = new Date()): string {
	const yyyy = date.getFullYear();
	const mm = String(date.getMonth() + 1).padStart(2, "0");
	const dd = String(date.getDate()).padStart(2, "0");
	return `zeddeck-backup-${yyyy}-${mm}-${dd}.json`;
}

export function LocalBackupCard() {
	const { labels } = useDeviceLabels();
	const { theme, setTheme } = useTheme();
	const applyLocalBackupPreferences = useRouterStore((state) => state.applyLocalBackupPreferences);

	const fileInputRef = useRef<HTMLInputElement | null>(null);
	const [isImporting, setIsImporting] = useState(false);
	const [feedback, setFeedback] = useState<BackupFeedback>({ kind: "idle" });

	function handleExportBackup() {
		const {
			pollingIntervalMs,
			minimizeToTray,
			unknownDeviceAlerts,
			wanAlertsEnabled,
			autoCheckUpdates,
			notificationPrefs,
		} = useRouterStore.getState();

		const backup = createLocalBackup({
			deviceLabels: labels,
			knownMacs: readKnownMacs(),
			preferences: {
				theme,
				pollingIntervalMs,
				minimizeToTray,
				unknownDeviceAlerts,
				wanAlerts: wanAlertsEnabled,
				autoCheckUpdates,
				notifications: notificationPrefs,
			},
		});

		const json = serializeLocalBackup(backup);
		const filename = formatBackupFilename();
		const blob = new Blob([json], { type: "application/json;charset=utf-8" });
		const url = URL.createObjectURL(blob);

		const anchor = document.createElement("a");
		anchor.href = url;
		anchor.download = filename;
		document.body.appendChild(anchor);
		anchor.click();
		document.body.removeChild(anchor);
		URL.revokeObjectURL(url);

		setFeedback({
			kind: "success",
			message: `Exported ${filename} (${Object.keys(backup.deviceLabels).length} nicknames, ${backup.knownMacs.length} known MACs).`,
		});
	}

	async function handleFileSelected(event: ChangeEvent<HTMLInputElement>) {
		const file = event.target.files?.[0];
		event.target.value = "";
		if (!file) {
			return;
		}

		setIsImporting(true);
		setFeedback({ kind: "idle" });

		try {
			const rawJson = await file.text();
			const validated = parseAndValidateLocalBackup(rawJson);
			if (!validated.valid) {
				setFeedback({ kind: "error", message: validated.error });
				return;
			}

			const backup = validated.value;

			for (const existingMac of Object.keys(labels)) {
				if (!Object.prototype.hasOwnProperty.call(backup.deviceLabels, existingMac)) {
					removeDeviceLabel(existingMac);
				}
			}
			for (const [mac, nickname] of Object.entries(backup.deviceLabels)) {
				setDeviceLabel(mac, nickname);
			}

			writeKnownMacs(backup.knownMacs);
			setTheme(backup.preferences.theme);
			await applyLocalBackupPreferences(backup.preferences);

			setFeedback({
				kind: "success",
				message: `Backup restored (${Object.keys(backup.deviceLabels).length} nicknames, ${backup.knownMacs.length} known MACs, preferences applied).`,
			});
		} catch {
			setFeedback({ kind: "error", message: "Could not read the selected backup file." });
		} finally {
			setIsImporting(false);
		}
	}

	return (
		<Card className="flex flex-col gap-0 rounded-xl border-border bg-card py-0 shadow-none">
			<CardHeader className="gap-1 px-5 pt-5 pb-4">
				<CardTitle>
					<h2 className="flex items-center gap-2 text-sm leading-none font-semibold text-foreground">
						<ArchiveIcon className="size-4 text-muted-foreground" aria-hidden="true" />
						<span>Local Backup &amp; Export</span>
					</h2>
				</CardTitle>
				<CardDescription className="text-xs text-muted-foreground">
					Back up or restore local device nicknames, known MAC baselines, theme, desktop settings,
					and notification &amp; sound preferences.
				</CardDescription>
			</CardHeader>

			<CardContent className="flex flex-1 flex-col justify-between gap-4 px-5 pb-5">
				<div className="space-y-3">
					<div className="flex items-start gap-2.5 rounded-lg border border-border bg-muted/35 p-3.5">
						<ShieldCheckIcon
							className="mt-0.5 size-4 shrink-0 text-muted-foreground"
							aria-hidden="true"
						/>
						<p className="text-xs leading-relaxed text-muted-foreground">
							<span className="font-medium text-foreground">
								Never includes router passwords or session tokens.
							</span>{" "}
							Imported JSON files are strictly schema-validated and reject any credential fields.
						</p>
					</div>

					{feedback.kind === "success" ? (
						<div
							role="status"
							aria-live="polite"
							className="flex items-center gap-2 rounded-lg border border-status-online/25 bg-status-online/10 px-3 py-2.5 text-xs text-foreground"
						>
							<CheckIcon className="size-3.5 shrink-0 text-status-online" aria-hidden="true" />
							<span>{feedback.message}</span>
						</div>
					) : null}

					{feedback.kind === "error" ? (
						<Alert variant="destructive" className="rounded-lg">
							<AlertCircleIcon className="size-4" aria-hidden="true" />
							<AlertDescription>{feedback.message}</AlertDescription>
						</Alert>
					) : null}
				</div>

				<div className="flex flex-wrap items-center gap-2 border-t border-border pt-4">
					<Button type="button" variant="default" size="sm" onClick={handleExportBackup}>
						<DownloadIcon className="size-3.5" aria-hidden="true" />
						<span>Export Backup (.json)</span>
					</Button>

					<input
						ref={fileInputRef}
						type="file"
						accept="application/json,.json"
						aria-label="Import local backup JSON file"
						onChange={(event) => void handleFileSelected(event)}
						className="sr-only"
					/>
					<Button
						type="button"
						variant="outline"
						size="sm"
						disabled={isImporting}
						onClick={() => fileInputRef.current?.click()}
					>
						<UploadIcon className="size-3.5" aria-hidden="true" />
						<span>{isImporting ? "Importing…" : "Import Backup (.json)"}</span>
					</Button>
				</div>
			</CardContent>
		</Card>
	);
}
