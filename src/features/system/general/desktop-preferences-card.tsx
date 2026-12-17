import { useEffect, useId, useRef, useState } from "react";
import {
	AlertTriangleIcon,
	BellIcon,
	CheckIcon,
	ClockIcon,
	GlobeIcon,
	LogInIcon,
	MonitorIcon,
	RotateCcwIcon,
	SlidersHorizontalIcon,
	SunMoonIcon,
} from "lucide-react";

import { ThemeToggle } from "@/components/theme-toggle";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { APP_CONFIG } from "@/config/app";
import {
	PreferenceRow,
	PreferenceSelectRow,
	PreferenceSwitchRow,
} from "@/features/system/general/preference-row";
import { ALLOWED_POLLING_INTERVALS_MS, isValidPollingIntervalMs } from "@/lib/device-events";
import { useRouterStore } from "@/stores/router-store";

const POLLING_INTERVAL_OPTIONS = ALLOWED_POLLING_INTERVALS_MS.map((intervalMs) => ({
	value: String(intervalMs),
	label: `${Math.round(intervalMs / 1000)}s`,
}));

export function DesktopPreferencesCard() {
	const minimizeToTray = useRouterStore((state) => state.minimizeToTray);
	const autostartEnabled = useRouterStore((state) => state.autostartEnabled);
	const pollingIntervalMs = useRouterStore((state) => state.pollingIntervalMs);
	const unknownDeviceAlerts = useRouterStore((state) => state.unknownDeviceAlerts);
	const wanAlertsEnabled = useRouterStore((state) => state.wanAlertsEnabled);
	const notificationStatus = useRouterStore((state) => state.notificationStatus);

	const baseId = useId();
	const [busyKey, setBusyKey] = useState<string | null>(null);
	const [autostartError, setAutostartError] = useState<string | null>(null);
	const [rebaselined, setRebaselined] = useState(false);
	const resetTimerRef = useRef<number | null>(null);

	useEffect(() => {
		const { loadAutostartEnabled, loadNativeNotificationStatus } = useRouterStore.getState();
		void loadAutostartEnabled();
		void loadNativeNotificationStatus();
		return () => {
			if (resetTimerRef.current !== null) window.clearTimeout(resetTimerRef.current);
		};
	}, []);

	async function runToggle(key: string, fn: () => Promise<void>) {
		setBusyKey(key);
		await fn();
		setBusyKey(null);
	}

	function toggleAlert(key: string, apply: () => Promise<void>) {
		void runToggle(key, async () => {
			await apply();
			await useRouterStore.getState().loadNativeNotificationStatus();
		});
	}

	function handleResetKnownDevices() {
		useRouterStore.getState().resetKnownDevices();
		setRebaselined(true);
		if (resetTimerRef.current !== null) window.clearTimeout(resetTimerRef.current);
		resetTimerRef.current = window.setTimeout(() => {
			resetTimerRef.current = null;
			setRebaselined(false);
		}, 2400);
	}

	const notificationNotice =
		(unknownDeviceAlerts || wanAlertsEnabled) && notificationStatus !== null
			? !notificationStatus.supported
				? "Native desktop notifications are unavailable in this runtime; in-app alerts remain active."
				: notificationStatus.permission === "denied"
					? "Desktop notifications are blocked by system permissions; in-app alerts remain active."
					: null
			: null;

	return (
		<Card className="flex flex-col gap-0 overflow-hidden rounded-xl border-border bg-card py-0 shadow-none">
			<CardHeader className="gap-1 px-5 pt-5 pb-4">
				<CardTitle>
					<h2 className="flex items-center gap-2 text-sm leading-none font-semibold text-foreground">
						<SlidersHorizontalIcon className="size-4 text-muted-foreground" aria-hidden="true" />
						<span>Desktop Preferences</span>
					</h2>
				</CardTitle>
				<CardDescription className="text-xs text-muted-foreground">
					Appearance, polling cadence, startup behavior, and local alerts.
				</CardDescription>
			</CardHeader>

			<CardContent className="space-y-3 px-5 pb-5">
				<div className="grid grid-cols-1 gap-3 md:grid-cols-2">
					<PreferenceRow
						icon={SunMoonIcon}
						title="Appearance"
						description="Switch between dark and light console themes."
						control={<ThemeToggle variant="segmented" size="sm" />}
					/>

					<PreferenceSelectRow
						icon={ClockIcon}
						id={`${baseId}-interval`}
						title="Auto-Refresh Interval"
						description="How frequently router status refreshes while auto-refresh is enabled."
						value={String(pollingIntervalMs)}
						options={POLLING_INTERVAL_OPTIONS}
						triggerClassName="font-mono text-xs tabular-nums"
						itemClassName="font-mono text-xs tabular-nums"
						onValueChange={(value) => {
							const next = Number(value);
							if (isValidPollingIntervalMs(next)) {
								useRouterStore.getState().setPollingIntervalMs(next);
							}
						}}
					/>

					<PreferenceSwitchRow
						icon={MonitorIcon}
						id={`${baseId}-tray`}
						title="Minimize to System Tray"
						description={
							<>
								Closing the window hides {APP_CONFIG.name} to the system tray. Choosing{" "}
								<span className="font-medium text-foreground">Quit</span> from the tray menu logs
								out cleanly and exits.
							</>
						}
						checked={minimizeToTray}
						disabled={busyKey === "tray"}
						onCheckedChange={(checked) =>
							void runToggle("tray", () => useRouterStore.getState().setMinimizeToTray(checked))
						}
					/>

					<PreferenceSwitchRow
						icon={LogInIcon}
						id={`${baseId}-autostart`}
						title="Launch at OS Login"
						description={`Start ${APP_CONFIG.name} automatically when you sign in. Launches minimized to the system tray.`}
						note={
							autostartError ? (
								<p role="alert" className="text-xs text-destructive-text">
									{autostartError}
								</p>
							) : null
						}
						checked={autostartEnabled}
						disabled={busyKey === "autostart"}
						onCheckedChange={(checked) =>
							void runToggle("autostart", async () => {
								setAutostartError(null);
								const error = await useRouterStore.getState().setAutostartEnabled(checked);
								if (error) setAutostartError(error.message);
							})
						}
					/>

					<PreferenceSwitchRow
						icon={GlobeIcon}
						id={`${baseId}-wan`}
						title="WAN Outage Alerts"
						description="Notify when your router's internet uplink disconnects or recovers."
						checked={wanAlertsEnabled}
						disabled={busyKey === "wan"}
						onCheckedChange={(checked) =>
							toggleAlert("wan", () => useRouterStore.getState().setWanAlertsEnabled(checked))
						}
					/>

					<PreferenceSwitchRow
						icon={BellIcon}
						id={`${baseId}-alerts`}
						title="Unknown-Device Alerts"
						description="Trigger desktop and in-app alerts when a previously unseen MAC address joins your network."
						checked={unknownDeviceAlerts}
						disabled={busyKey === "alerts"}
						onCheckedChange={(checked) =>
							toggleAlert("alerts", () => useRouterStore.getState().setUnknownDeviceAlerts(checked))
						}
					/>
				</div>

				{notificationNotice ? (
					<Alert variant="caution" className="px-3.5 py-2.5">
						<AlertTriangleIcon aria-hidden="true" />
						<AlertDescription>{notificationNotice}</AlertDescription>
					</Alert>
				) : null}
			</CardContent>

			<div className="flex flex-wrap items-center justify-between gap-3 border-t border-border bg-muted/25 px-5 py-3">
				<div className="min-w-0">
					{rebaselined ? (
						<span
							role="status"
							aria-live="polite"
							className="inline-flex items-center gap-1.5 text-xs text-status-online"
						>
							<CheckIcon className="size-3.5 shrink-0" aria-hidden="true" />
							<span>Known devices re-baselined</span>
						</span>
					) : (
						<span className="text-xs text-muted-foreground">
							Re-baseline known MACs to currently connected devices.
						</span>
					)}
				</div>
				<Button
					type="button"
					variant="outline"
					size="xs"
					onClick={handleResetKnownDevices}
					className="shrink-0"
				>
					<RotateCcwIcon className="size-3" aria-hidden="true" />
					<span>Reset known devices</span>
				</Button>
			</div>
		</Card>
	);
}
