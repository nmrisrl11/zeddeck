import { useEffect, useId, useRef, useState } from "react";
import {
	ClockIcon,
	LogInIcon,
	MonitorIcon,
	SlidersHorizontalIcon,
	SunMoonIcon,
} from "lucide-react";

import { ThemeToggle } from "@/components/theme-toggle";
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

	const baseId = useId();
	const [busyKey, setBusyKey] = useState<string | null>(null);
	const [autostartError, setAutostartError] = useState<string | null>(null);
	const mountedRef = useRef(true);

	useEffect(() => {
		mountedRef.current = true;
		void useRouterStore.getState().loadAutostartEnabled();
		return () => {
			mountedRef.current = false;
		};
	}, []);

	async function runToggle(key: string, fn: () => Promise<void>) {
		setBusyKey(key);
		await fn();
		if (mountedRef.current) {
			setBusyKey(null);
		}
	}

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
					Appearance, polling cadence, system tray, and startup behavior.
				</CardDescription>
			</CardHeader>

			<CardContent className="px-5 pb-5">
				<div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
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
				</div>
			</CardContent>
		</Card>
	);
}
