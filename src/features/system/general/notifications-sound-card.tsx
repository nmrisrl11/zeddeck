import { useEffect, useId, useRef, useState } from "react";
import {
	AlertCircleIcon,
	AlertTriangleIcon,
	ArrowDownToLineIcon,
	ArrowLeftRightIcon,
	AudioLinesIcon,
	BellIcon,
	BellRingIcon,
	CheckIcon,
	GlobeIcon,
	PlayIcon,
	RadioIcon,
	RotateCcwIcon,
	Volume1Icon,
	Volume2Icon,
} from "lucide-react";

import { SuperadminAccountPhrase } from "@/components/unsupported-capability-alert";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { APP_CONFIG } from "@/config/app";
import {
	PreferenceRow,
	PreferenceSelectRow,
	PreferenceSwitchRow,
} from "@/features/system/general/preference-row";
import { isSoundStyle, isSoundVolume, isWebAudioSupported } from "@/lib/notification-sound";
import { useRouterStore } from "@/stores/router-store";

const SOUND_VOLUME_OPTIONS = [
	{ value: "low", label: "Low" },
	{ value: "medium", label: "Medium" },
	{ value: "high", label: "High" },
] as const;

const SOUND_STYLE_OPTIONS = [
	{ value: "console", label: "Console" },
	{ value: "soft", label: "Soft" },
	{ value: "crisp", label: "Crisp" },
] as const;

export function NotificationsSoundCard() {
	const routerInfo = useRouterStore((state) =>
		state.dashboard?.info
			? state.dashboard.info
			: state.connection.status === "connected"
				? state.connection.info
				: null,
	);
	const notificationPrefs = useRouterStore((state) => state.notificationPrefs);
	const notificationStatus = useRouterStore((state) => state.notificationStatus);

	const baseId = useId();
	const [busyKey, setBusyKey] = useState<string | null>(null);
	const [rebaselined, setRebaselined] = useState(false);
	const resetTimerRef = useRef<number | null>(null);
	const mountedRef = useRef(true);

	useEffect(() => {
		mountedRef.current = true;
		void useRouterStore.getState().loadNativeNotificationStatus();
		return () => {
			mountedRef.current = false;
			if (resetTimerRef.current !== null) {
				window.clearTimeout(resetTimerRef.current);
				resetTimerRef.current = null;
			}
		};
	}, []);

	async function runToggle(key: string, fn: () => Promise<void>) {
		setBusyKey(key);
		await fn();
		if (mountedRef.current) {
			setBusyKey(null);
		}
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

	const webAudioSupported = isWebAudioSupported();
	const notificationNotice =
		(notificationPrefs.notifyUnknownDevice || notificationPrefs.notifyWan) &&
		notificationStatus !== null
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
						<BellIcon className="size-4 text-muted-foreground" aria-hidden="true" />
						<span>Notifications &amp; Sound</span>
					</h2>
				</CardTitle>
				<CardDescription className="text-xs text-muted-foreground">
					Configure Notification Center alerts, desktop toasts, and synthetic sound cues.
				</CardDescription>
			</CardHeader>

			<CardContent className="space-y-4 px-5 pb-5">
				<div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
					<PreferenceSwitchRow
						icon={Volume2Icon}
						id={`${baseId}-sound-enabled`}
						title="Notification Sounds"
						description="Play subtle synthetic Web Audio tones when enabled alerts arrive."
						checked={notificationPrefs.soundEnabled}
						onCheckedChange={(checked) =>
							useRouterStore.getState().updateNotificationPrefs({ soundEnabled: checked })
						}
					/>

					<PreferenceSelectRow
						icon={Volume1Icon}
						id={`${baseId}-sound-volume`}
						title="Sound Volume"
						description="Output loudness for synthetic notification sound cues."
						value={notificationPrefs.soundVolume}
						options={SOUND_VOLUME_OPTIONS}
						disabled={!notificationPrefs.soundEnabled}
						triggerClassName="w-28 text-xs"
						itemClassName="text-xs"
						onValueChange={(value) => {
							if (isSoundVolume(value)) {
								useRouterStore.getState().updateNotificationPrefs({ soundVolume: value });
							}
						}}
					/>

					<PreferenceSelectRow
						icon={AudioLinesIcon}
						id={`${baseId}-sound-style`}
						title="Sound Style"
						description="Choose between balanced console chimes, gentle sine tones, or crisp alerts."
						value={notificationPrefs.soundStyle}
						options={SOUND_STYLE_OPTIONS}
						disabled={!notificationPrefs.soundEnabled}
						triggerClassName="w-28 text-xs"
						itemClassName="text-xs"
						onValueChange={(value) => {
							if (isSoundStyle(value)) {
								useRouterStore.getState().updateNotificationPrefs({ soundStyle: value });
							}
						}}
					/>

					<PreferenceRow
						icon={BellRingIcon}
						title="Preview Sound"
						description={
							webAudioSupported
								? "Play an immediate sample using the active style and volume preset."
								: "Web Audio playback is unavailable in this runtime."
						}
						control={
							<Button
								type="button"
								variant="outline"
								size="xs"
								disabled={!notificationPrefs.soundEnabled || !webAudioSupported}
								onClick={() => {
									useRouterStore.getState().playNotificationSoundPreview("info");
								}}
							>
								<PlayIcon className="size-3" aria-hidden="true" />
								<span>Test sound</span>
							</Button>
						}
					/>
				</div>

				<div className="space-y-3 border-t border-border pt-4">
					<h3 className="text-xs font-medium text-muted-foreground">Alert Categories</h3>

					<div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
						<PreferenceSwitchRow
							icon={BellIcon}
							id={`${baseId}-notify-unknown`}
							title="Unknown-Device Alerts"
							description="Trigger Notification Center and desktop alerts when a previously unseen MAC address joins your network."
							checked={notificationPrefs.notifyUnknownDevice}
							disabled={busyKey === "unknown"}
							onCheckedChange={(checked) =>
								toggleAlert("unknown", () =>
									useRouterStore.getState().setUnknownDeviceAlerts(checked),
								)
							}
						/>

						<PreferenceSwitchRow
							icon={GlobeIcon}
							id={`${baseId}-notify-wan`}
							title="WAN Outage & Recovery"
							description="Notify when your router's internet uplink disconnects or recovers."
							checked={notificationPrefs.notifyWan}
							disabled={busyKey === "wan"}
							onCheckedChange={(checked) =>
								toggleAlert("wan", () => useRouterStore.getState().setWanAlertsEnabled(checked))
							}
						/>

						<PreferenceSwitchRow
							icon={RadioIcon}
							id={`${baseId}-notify-pon-los`}
							title="Fiber / PON Optical LOS"
							description={
								<>
									Alert when fiber optical Loss of Signal activates. Requires{" "}
									<SuperadminAccountPhrase routerInfo={routerInfo} /> on routers with optical
									telemetry.
								</>
							}
							checked={notificationPrefs.notifyPonLos}
							onCheckedChange={(checked) =>
								useRouterStore.getState().updateNotificationPrefs({ notifyPonLos: checked })
							}
						/>

						<PreferenceSwitchRow
							icon={ArrowDownToLineIcon}
							id={`${baseId}-notify-app-update`}
							title="App Update Alerts"
							description={`Notify once per release when a newer signed ${APP_CONFIG.name} update is available.`}
							checked={notificationPrefs.notifyAppUpdate}
							onCheckedChange={(checked) =>
								useRouterStore.getState().updateNotificationPrefs({ notifyAppUpdate: checked })
							}
						/>

						<PreferenceSwitchRow
							icon={AlertCircleIcon}
							id={`${baseId}-notify-sync-error`}
							title="Router Sync Errors"
							description="Notify when background polling encounters a gateway timeout or sync error."
							checked={notificationPrefs.notifySyncError}
							onCheckedChange={(checked) =>
								useRouterStore.getState().updateNotificationPrefs({ notifySyncError: checked })
							}
						/>

						<PreferenceSwitchRow
							icon={ArrowLeftRightIcon}
							id={`${baseId}-notify-device-activity`}
							title="Device Join / Leave / IP Changes"
							description="Off by default to avoid busy-network noise. Devices Activity Log still records all connection events."
							checked={notificationPrefs.notifyDeviceActivity}
							onCheckedChange={(checked) =>
								useRouterStore.getState().updateNotificationPrefs({ notifyDeviceActivity: checked })
							}
						/>
					</div>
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
