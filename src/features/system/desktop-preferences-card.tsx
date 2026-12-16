import { useEffect, useId, useRef, useState } from "react";
import {
	BellIcon,
	CheckIcon,
	MonitorIcon,
	RotateCcwIcon,
	SlidersHorizontalIcon,
	SunMoonIcon,
} from "lucide-react";

import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { APP_CONFIG } from "@/config/app";
import { useRouterStore } from "@/stores/router-store";

function readNotificationPermission(): NotificationPermission | "unsupported" {
	if (typeof window === "undefined" || !("Notification" in window)) {
		return "unsupported";
	}
	return window.Notification.permission;
}

export function DesktopPreferencesCard() {
	const minimizeToTray = useRouterStore((state) => state.minimizeToTray);
	const unknownDeviceAlerts = useRouterStore((state) => state.unknownDeviceAlerts);
	const setMinimizeToTray = useRouterStore((state) => state.setMinimizeToTray);
	const setUnknownDeviceAlerts = useRouterStore((state) => state.setUnknownDeviceAlerts);
	const resetKnownDevices = useRouterStore((state) => state.resetKnownDevices);

	const trayId = useId();
	const trayDescId = useId();
	const alertsId = useId();
	const alertsDescId = useId();

	const [isUpdatingTray, setIsUpdatingTray] = useState(false);
	const [isUpdatingAlerts, setIsUpdatingAlerts] = useState(false);
	const [permission, setPermission] = useState<NotificationPermission | "unsupported">(
		readNotificationPermission,
	);
	const [rebaselined, setRebaselined] = useState(false);
	const resetFeedbackTimerRef = useRef<number | null>(null);

	useEffect(() => {
		return () => {
			if (resetFeedbackTimerRef.current !== null) {
				window.clearTimeout(resetFeedbackTimerRef.current);
			}
		};
	}, []);

	async function handleTrayToggle(checked: boolean) {
		setIsUpdatingTray(true);
		await setMinimizeToTray(checked);
		setIsUpdatingTray(false);
	}

	async function handleAlertsToggle(checked: boolean) {
		setIsUpdatingAlerts(true);
		await setUnknownDeviceAlerts(checked);
		setPermission(readNotificationPermission());
		setIsUpdatingAlerts(false);
	}

	function handleResetKnownDevices() {
		resetKnownDevices();
		setRebaselined(true);
		if (resetFeedbackTimerRef.current !== null) {
			window.clearTimeout(resetFeedbackTimerRef.current);
		}
		resetFeedbackTimerRef.current = window.setTimeout(() => {
			resetFeedbackTimerRef.current = null;
			setRebaselined(false);
		}, 2400);
	}

	return (
		<Card className="flex flex-col gap-0 rounded-xl border-border bg-card py-0 shadow-none">
			<CardHeader className="gap-1 px-5 pt-5 pb-4">
				<CardTitle>
					<h2 className="flex items-center gap-2 text-sm leading-none font-semibold text-foreground">
						<SlidersHorizontalIcon className="size-4 text-muted-foreground" aria-hidden="true" />
						<span>Desktop Preferences</span>
					</h2>
				</CardTitle>
				<CardDescription className="text-xs text-muted-foreground">
					Appearance, window behavior, and unknown-device monitoring.
				</CardDescription>
			</CardHeader>

			<CardContent className="flex flex-1 flex-col gap-3.5 px-5 pb-5">
				<div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-muted/35 p-3.5">
					<div className="flex min-w-0 items-start gap-2.5">
						<div className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-md border border-border bg-card">
							<SunMoonIcon className="size-3.5 text-muted-foreground" aria-hidden="true" />
						</div>
						<div className="min-w-0 space-y-0.5">
							<p className="text-xs font-medium text-foreground">Appearance</p>
							<p className="text-xs leading-relaxed text-muted-foreground">
								Switch between dark and light console themes.
							</p>
						</div>
					</div>

					<ThemeToggle variant="segmented" size="sm" className="shrink-0" />
				</div>
				<div className="flex items-start justify-between gap-4 rounded-lg border border-border bg-muted/35 p-3.5">
					<div className="flex min-w-0 items-start gap-2.5">
						<div className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-md border border-border bg-card">
							<MonitorIcon className="size-3.5 text-muted-foreground" aria-hidden="true" />
						</div>
						<div className="min-w-0 space-y-1">
							<Label
								htmlFor={trayId}
								className="cursor-pointer text-xs font-medium text-foreground"
							>
								Minimize to System Tray
							</Label>
							<p id={trayDescId} className="text-xs leading-relaxed text-muted-foreground">
								Closing the window hides {APP_CONFIG.name} to the system tray. Choosing{" "}
								<span className="font-medium text-foreground">Quit</span> from the tray menu logs
								out cleanly and exits.
							</p>
						</div>
					</div>

					<Switch
						id={trayId}
						checked={minimizeToTray}
						disabled={isUpdatingTray}
						aria-describedby={trayDescId}
						onCheckedChange={(checked) => void handleTrayToggle(checked)}
						className="mt-0.5 shrink-0"
					/>
				</div>

				<div className="flex flex-1 flex-col justify-between gap-3 rounded-lg border border-border bg-muted/35 p-3.5">
					<div className="flex items-start justify-between gap-4">
						<div className="flex min-w-0 items-start gap-2.5">
							<div className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-md border border-border bg-card">
								<BellIcon className="size-3.5 text-muted-foreground" aria-hidden="true" />
							</div>
							<div className="min-w-0 space-y-1">
								<Label
									htmlFor={alertsId}
									className="cursor-pointer text-xs font-medium text-foreground"
								>
									Unknown-Device Alerts
								</Label>
								<p id={alertsDescId} className="text-xs leading-relaxed text-muted-foreground">
									Trigger desktop and in-app alerts when a previously unseen MAC address joins your
									network.
								</p>
								{unknownDeviceAlerts && permission === "denied" ? (
									<p className="text-xs text-status-warning">
										Desktop notifications are blocked by system permissions; in-app alerts remain
										active.
									</p>
								) : null}
							</div>
						</div>

						<Switch
							id={alertsId}
							checked={unknownDeviceAlerts}
							disabled={isUpdatingAlerts}
							aria-describedby={alertsDescId}
							onCheckedChange={(checked) => void handleAlertsToggle(checked)}
							className="mt-0.5 shrink-0"
						/>
					</div>

					<div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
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
				</div>
			</CardContent>
		</Card>
	);
}
