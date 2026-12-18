import { useId } from "react";

import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { applyRouterDiagSimAction, applyRouterLogsSimAction } from "@/dev/actions/group2-actions";
import {
	applyDiagnosticPreset,
	applyNotificationStatusPreset,
	applyUpdaterPreset,
	ensureDemoConnected,
} from "@/dev/actions/session-actions";
import type { DiagnosticPresetId } from "@/dev/scenarios/diagnostics";
import type { NotificationPresetId, UpdaterPresetId } from "@/dev/scenarios/session";
import { SimSection } from "@/dev/ui/sim-section";
import { ALLOWED_POLLING_INTERVALS_MS } from "@/lib/device-events";
import { useRouterStore } from "@/stores/router-store";

const UPDATER_ITEMS: readonly { id: UpdaterPresetId; label: string }[] = [
	{ id: "unconfigured", label: "Unconfigured" },
	{ id: "upToDate", label: "Up to Date" },
	{ id: "available", label: "Available (v1.1.0)" },
	{ id: "checking", label: "Checking…" },
	{ id: "error", label: "Update Error" },
];

const DIAGNOSTIC_ITEMS: readonly { id: DiagnosticPresetId; label: string }[] = [
	{ id: "gatewayLatency", label: "Gateway Latency (1.4 ms)" },
	{ id: "pingOk", label: "Ping OK" },
	{ id: "pingLoss", label: "Ping Packet Loss" },
	{ id: "dnsLookup", label: "DNS Lookup" },
	{ id: "traceroute", label: "Traceroute (8 hops)" },
	{ id: "rateLimited", label: "Rate-Limited Error" },
	{ id: "running", label: "Running…" },
	{ id: "clear", label: "Clear" },
];

const PERMISSION_PRESETS: readonly { id: NotificationPresetId; label: string }[] = [
	{ id: "granted", label: "granted" },
	{ id: "denied", label: "denied" },
	{ id: "prompt", label: "prompt" },
	{ id: "unsupported", label: "unsupported" },
];

export function SimSystemTab() {
	const autostartEnabled = useRouterStore((state) => state.autostartEnabled);
	const notificationPrefs = useRouterStore((state) => state.notificationPrefs);
	const notificationStatus = useRouterStore((state) => state.notificationStatus);
	const autoCheckUpdates = useRouterStore((state) => state.autoCheckUpdates);
	const pollingIntervalMs = useRouterStore((state) => state.pollingIntervalMs);
	const routerDiagUnsupported = useRouterStore((state) => state.routerDiagnosticUnsupported);
	const routerLogsStatus = useRouterStore((state) => state.routerLogsStatus);
	const baseId = useId();

	const activePermission =
		notificationStatus === null
			? "unset"
			: !notificationStatus.supported
				? "unsupported"
				: notificationStatus.permission;

	function handleCyclePolling(): void {
		if (!ensureDemoConnected()) return;
		const idx = ALLOWED_POLLING_INTERVALS_MS.indexOf(pollingIntervalMs);
		const next = ALLOWED_POLLING_INTERVALS_MS[(idx + 1) % ALLOWED_POLLING_INTERVALS_MS.length];
		useRouterStore.getState().setPollingIntervalMs(next);
	}

	return (
		<div className="space-y-3">
			<SimSection title="App Updater States">
				<div className="flex flex-wrap gap-1.5">
					{UPDATER_ITEMS.map((item) => (
						<Button
							key={item.id}
							type="button"
							size="xs"
							variant={item.id === "available" ? "default" : "outline"}
							onClick={() => applyUpdaterPreset(item.id)}
						>
							{item.label}
						</Button>
					))}
				</div>
			</SimSection>

			<SimSection title="Local Diagnostics Presets">
				<div className="flex flex-wrap gap-1.5">
					{DIAGNOSTIC_ITEMS.map((item) => (
						<Button
							key={item.id}
							type="button"
							size="xs"
							variant={item.id === "clear" ? "secondary" : "outline"}
							onClick={() => applyDiagnosticPreset(item.id)}
						>
							{item.label}
						</Button>
					))}
				</div>
			</SimSection>

			<SimSection title="Router Diagnostics & System Logs">
				<div className="flex flex-wrap gap-1.5">
					<Button
						type="button"
						size="xs"
						variant="outline"
						onClick={() => applyRouterDiagSimAction("normal")}
					>
						Router Ping OK
					</Button>
					<Button
						type="button"
						size="xs"
						variant="outline"
						onClick={() => applyRouterDiagSimAction("slowLoss")}
					>
						Ping Loss/Slow
					</Button>
					<Button
						type="button"
						size="xs"
						variant={routerDiagUnsupported ? "default" : "outline"}
						onClick={() => applyRouterDiagSimAction("toggleUnsupported")}
					>
						Diag Unsupported
					</Button>
					<Button
						type="button"
						size="xs"
						variant="outline"
						onClick={() => applyRouterLogsSimAction("normal")}
					>
						Logs Normal
					</Button>
					<Button
						type="button"
						size="xs"
						variant="destructive-outline"
						onClick={() => applyRouterLogsSimAction("errorBurst")}
					>
						Logs Error Burst
					</Button>
					<Button
						type="button"
						size="xs"
						variant="secondary"
						onClick={() => applyRouterLogsSimAction("empty")}
					>
						Logs Empty
					</Button>
					<Button
						type="button"
						size="xs"
						variant={routerLogsStatus === "unsupported" ? "default" : "outline"}
						onClick={() => applyRouterLogsSimAction("toggleUnsupported")}
					>
						Logs Unsupported
					</Button>
				</div>
			</SimSection>

			<SimSection title="OS Notification Permission" hint={activePermission}>
				<div className="flex flex-wrap gap-1.5">
					{PERMISSION_PRESETS.map((preset) => (
						<Button
							key={preset.id}
							type="button"
							size="xs"
							variant={activePermission === preset.id ? "default" : "outline"}
							onClick={() => applyNotificationStatusPreset(preset.id)}
							className="font-mono text-[11px]"
						>
							{preset.label}
						</Button>
					))}
				</div>
			</SimSection>

			<SimSection title="Preferences Quick Overrides">
				<div className="space-y-2">
					<div className="flex items-center justify-between gap-2">
						<label htmlFor={`${baseId}-autostart`} className="font-mono text-xs text-foreground">
							autostartEnabled
						</label>
						<Switch
							id={`${baseId}-autostart`}
							size="sm"
							checked={autostartEnabled}
							onCheckedChange={(checked) => {
								if (!ensureDemoConnected()) return;
								useRouterStore.setState({ autostartEnabled: checked });
							}}
						/>
					</div>

					<div className="flex items-center justify-between gap-2">
						<label htmlFor={`${baseId}-sound`} className="font-mono text-xs text-foreground">
							soundEnabled
						</label>
						<Switch
							id={`${baseId}-sound`}
							size="sm"
							checked={notificationPrefs.soundEnabled}
							onCheckedChange={(checked) => {
								if (!ensureDemoConnected()) return;
								useRouterStore.getState().updateNotificationPrefs({ soundEnabled: checked });
							}}
						/>
					</div>

					<div className="flex items-center justify-between gap-2">
						<label htmlFor={`${baseId}-wan`} className="font-mono text-xs text-foreground">
							notifyWan
						</label>
						<Switch
							id={`${baseId}-wan`}
							size="sm"
							checked={notificationPrefs.notifyWan}
							onCheckedChange={(checked) => {
								if (!ensureDemoConnected()) return;
								void useRouterStore.getState().setWanAlertsEnabled(checked);
							}}
						/>
					</div>

					<div className="flex items-center justify-between gap-2">
						<label htmlFor={`${baseId}-unknown`} className="font-mono text-xs text-foreground">
							notifyUnknownDevice
						</label>
						<Switch
							id={`${baseId}-unknown`}
							size="sm"
							checked={notificationPrefs.notifyUnknownDevice}
							onCheckedChange={(checked) => {
								if (!ensureDemoConnected()) return;
								void useRouterStore.getState().setUnknownDeviceAlerts(checked);
							}}
						/>
					</div>

					<div className="flex items-center justify-between gap-2">
						<label htmlFor={`${baseId}-activity`} className="font-mono text-xs text-foreground">
							notifyDeviceActivity
						</label>
						<Switch
							id={`${baseId}-activity`}
							size="sm"
							checked={notificationPrefs.notifyDeviceActivity}
							onCheckedChange={(checked) => {
								if (!ensureDemoConnected()) return;
								useRouterStore
									.getState()
									.updateNotificationPrefs({ notifyDeviceActivity: checked });
							}}
						/>
					</div>

					<div className="flex items-center justify-between gap-2">
						<label htmlFor={`${baseId}-updates`} className="font-mono text-xs text-foreground">
							autoCheckUpdates
						</label>
						<Switch
							id={`${baseId}-updates`}
							size="sm"
							checked={autoCheckUpdates}
							onCheckedChange={(checked) => {
								if (!ensureDemoConnected()) return;
								useRouterStore.getState().setAutoCheckUpdates(checked);
							}}
						/>
					</div>

					<div className="flex flex-wrap items-center justify-between gap-2 pt-1">
						<span className="font-mono text-xs text-muted-foreground">pollingIntervalMs</span>
						<div className="flex flex-wrap items-center gap-1">
							{ALLOWED_POLLING_INTERVALS_MS.map((ms) => (
								<Button
									key={ms}
									type="button"
									size="xs"
									variant={pollingIntervalMs === ms ? "default" : "outline"}
									onClick={() => {
										if (!ensureDemoConnected()) return;
										useRouterStore.getState().setPollingIntervalMs(ms);
									}}
									className="font-mono text-[11px] tabular-nums"
								>
									{Math.round(ms / 1000)}s
								</Button>
							))}
							<Button
								type="button"
								size="xs"
								variant="ghost"
								onClick={handleCyclePolling}
								aria-label="Cycle polling interval"
								className="font-mono text-[11px]"
							>
								Next
							</Button>
						</div>
					</div>
				</div>
			</SimSection>
		</div>
	);
}
