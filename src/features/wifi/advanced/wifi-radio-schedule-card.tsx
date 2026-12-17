import { useId, useState } from "react";
import { AlertTriangleIcon, ClockIcon } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { TimeSelectField } from "@/components/time-select-field";
import {
	WifiFeatureStatusBadge,
	WifiFeatureSwitchRow,
	WifiMutationFeedback,
	WifiSaveFooter,
} from "@/features/wifi/networks/wifi-save-footer";
import { validateWifiRadioSchedule } from "@/lib/validators";
import { useRouterStore } from "@/stores/router-store";
import type { RouterErrorPayload, WifiRadioSchedule } from "@/types/router";

export interface WifiRadioScheduleCardProps {
	disabled?: boolean;
}

export function WifiRadioScheduleCard({ disabled = false }: WifiRadioScheduleCardProps) {
	const wifiAdvanced = useRouterStore((state) => state.wifiAdvanced);
	const wifiAdvancedLoading = useRouterStore((state) => state.wifiAdvancedLoading);
	const setWifiRadioSchedule = useRouterStore((state) => state.setWifiRadioSchedule);

	const [overrides, setOverrides] = useState<Partial<WifiRadioSchedule>>({});
	const [submitted, setSubmitted] = useState(false);
	const [isSaving, setIsSaving] = useState(false);
	const [saveError, setSaveError] = useState<RouterErrorPayload | null>(null);
	const [savedSuccess, setSavedSuccess] = useState(false);

	const idPrefix = useId();
	const errorId = `${idPrefix}-schedule-error`;

	const schedule = wifiAdvanced?.radioSchedule ?? null;
	const isInitialLoading = wifiAdvanced === null && wifiAdvancedLoading;
	const isBusy = disabled || isSaving || wifiAdvancedLoading;

	const draft: WifiRadioSchedule | null = schedule
		? {
				enabled: overrides.enabled ?? schedule.enabled,
				startTime: overrides.startTime ?? schedule.startTime,
				endTime: overrides.endTime ?? schedule.endTime,
			}
		: null;

	const isDirty =
		schedule !== null &&
		draft !== null &&
		(draft.enabled !== schedule.enabled ||
			draft.startTime !== schedule.startTime ||
			draft.endTime !== schedule.endTime);

	const validation = draft ? validateWifiRadioSchedule(draft) : null;
	const validationError =
		validation && !validation.valid && (isDirty || submitted) ? validation.error : null;
	const canSave = isDirty && validation !== null && validation.valid && !isBusy;
	const isOvernight = draft !== null && draft.startTime > draft.endTime;

	function updateField<K extends keyof WifiRadioSchedule>(key: K, value: WifiRadioSchedule[K]) {
		if (!schedule) {
			return;
		}
		setSavedSuccess(false);
		setSaveError(null);
		setOverrides((prev) => {
			if (value === schedule[key]) {
				if (!(key in prev)) {
					return prev;
				}
				const next = { ...prev };
				delete next[key];
				return next;
			}
			return { ...prev, [key]: value };
		});
	}

	async function handleSave() {
		if (!draft || isBusy) {
			return;
		}
		setSubmitted(true);
		const checked = validateWifiRadioSchedule(draft);
		if (!checked.valid) {
			return;
		}

		setIsSaving(true);
		setSaveError(null);
		setSavedSuccess(false);

		const err = await setWifiRadioSchedule(checked.value);
		if (err) {
			setSaveError(err);
			setIsSaving(false);
			return;
		}

		setOverrides({});
		setSubmitted(false);
		setIsSaving(false);
		setSavedSuccess(true);
	}

	return (
		<Card className="flex flex-col gap-0 rounded-xl border-border bg-card py-0 shadow-none">
			<CardHeader className="flex flex-row items-start justify-between gap-3 border-b border-border px-5 py-4">
				<div className="min-w-0 space-y-1">
					<CardTitle>
						<h2 className="flex items-center gap-2 text-sm leading-none font-semibold text-foreground">
							<ClockIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
							<span>Wi-Fi Radio Schedule</span>
						</h2>
					</CardTitle>
					<CardDescription className="text-xs text-muted-foreground">
						Automatically power down Wi-Fi radios during a daily quiet window.
					</CardDescription>
				</div>
				<WifiFeatureStatusBadge
					available={schedule !== null}
					isInitialLoading={isInitialLoading}
					active={Boolean(schedule?.enabled)}
					inactiveLabel="Off"
				/>
			</CardHeader>

			<CardContent className="flex-1 space-y-4 px-5 py-4">
				{isInitialLoading ? (
					<p className="py-4 text-xs text-muted-foreground">Loading Wi-Fi radio schedule…</p>
				) : draft === null ? (
					<p className="py-4 text-xs text-muted-foreground">
						Wi-Fi radio scheduling is not exposed by this router firmware.
					</p>
				) : (
					<>
						<WifiFeatureSwitchRow
							id={`${idPrefix}-schedule-enabled`}
							label="Enable Wi-Fi Schedule"
							description="Turn off wireless transmitters automatically during the configured hours."
							checked={draft.enabled}
							disabled={isBusy}
							onCheckedChange={(checked) => updateField("enabled", checked)}
						/>

						<div className="space-y-2.5 rounded-lg border border-border bg-muted/25 p-3">
							<div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
								<TimeSelectField
									label="Start Time"
									value={draft.startTime}
									disabled={isBusy}
									invalid={validationError !== null}
									describedBy={validationError ? errorId : undefined}
									onChange={(value) => updateField("startTime", value)}
								/>
								<TimeSelectField
									label="End Time"
									value={draft.endTime}
									disabled={isBusy}
									invalid={validationError !== null}
									describedBy={validationError ? errorId : undefined}
									onChange={(value) => updateField("endTime", value)}
								/>
							</div>

							{validationError ? (
								<p id={errorId} role="alert" className="text-xs text-destructive-text">
									{validationError}
								</p>
							) : (
								<p className="text-xs text-muted-foreground">
									Uses the router&apos;s 24-hour clock.{" "}
									{isOvernight ? (
										<>
											Overnight window:{" "}
											<span className="font-mono text-foreground tabular-nums">
												{draft.startTime}
											</span>{" "}
											to{" "}
											<span className="font-mono text-foreground tabular-nums">
												{draft.endTime}
											</span>{" "}
											next day.
										</>
									) : (
										<>Overnight schedules (e.g. 23:00 to 06:00) are supported.</>
									)}
								</p>
							)}
						</div>

						{draft.enabled ? (
							<div className="border-t border-border/70 pt-3">
								<Alert variant="caution">
									<AlertTriangleIcon aria-hidden="true" />
									<AlertTitle>Wi-Fi radios turn off during the scheduled window</AlertTitle>
									<AlertDescription>
										Both 2.4 GHz and 5 GHz wireless networks power down from{" "}
										<span className="font-mono font-medium text-foreground tabular-nums">
											{draft.startTime}
										</span>{" "}
										to{" "}
										<span className="font-mono font-medium text-foreground tabular-nums">
											{draft.endTime}
										</span>
										. Wired Ethernet (LAN) ports stay online.
									</AlertDescription>
								</Alert>
							</div>
						) : null}

						<WifiMutationFeedback
							error={saveError}
							successMessage={savedSuccess ? "Wi-Fi radio schedule saved to router" : null}
							dismissLabel="Dismiss schedule confirmation"
							onDismissSuccess={() => setSavedSuccess(false)}
						/>
					</>
				)}
			</CardContent>

			{draft !== null ? (
				<WifiSaveFooter
					statusText={isDirty ? "Unsaved changes" : "Saved on router"}
					canReset={isDirty && !isBusy}
					canSave={canSave}
					isSaving={isSaving}
					saveLabel="Save Schedule"
					onReset={() => {
						setOverrides({});
						setSubmitted(false);
						setSaveError(null);
						setSavedSuccess(false);
					}}
					onSave={() => void handleSave()}
				/>
			) : null}
		</Card>
	);
}
