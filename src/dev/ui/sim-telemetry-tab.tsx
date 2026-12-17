import { useId } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import {
	applyAccessControlPreset,
	applyDevicePreset,
	applyPonOpticalPreset,
	applyTelemetryPreset,
	applyWifiPreset,
} from "@/dev/actions/telemetry-actions";
import type { DevicePresetId } from "@/dev/scenarios/devices";
import type {
	AccessControlPresetId,
	PonOpticalPresetId,
	WifiPresetId,
} from "@/dev/scenarios/network";
import type { TelemetryPresetId } from "@/dev/scenarios/telemetry";
import { SimNetworkControls } from "@/dev/ui/sim-network-controls";
import { SimSection } from "@/dev/ui/sim-section";
import { useRouterStore } from "@/stores/router-store";

export interface SimTelemetryTabProps {
	tickerEnabled: boolean;
	tickerEventsEnabled: boolean;
	onToggleTicker: (enabled: boolean) => void;
	onToggleTickerEvents: (enabled: boolean) => void;
}

const TELEMETRY_ITEMS: readonly { id: TelemetryPresetId; label: string }[] = [
	{ id: "healthy", label: "Healthy Normal" },
	{ id: "highLoad", label: "High Load Stress" },
	{ id: "firstPoll", label: "First Poll (< 2)" },
	{ id: "wanOfflineSecondary", label: "WAN Offline + VoIP/IPTV" },
];

const DEVICE_ITEMS: readonly { id: DevicePresetId; label: string }[] = [
	{ id: "empty", label: "Empty (0)" },
	{ id: "typical", label: "Typical Home (7)" },
	{ id: "highDensity", label: "High Density (26)" },
	{ id: "worstCase", label: "Worst-Case / Break-UI" },
];

const WIFI_ITEMS: readonly { id: WifiPresetId; label: string }[] = [
	{ id: "radiosOff", label: "2.4G/5G Radio OFF" },
	{ id: "sleepScheduleOn", label: "Sleep Schedule ON" },
	{ id: "guestIsolation", label: "Guest Isolation + Max 16" },
	{ id: "apIsolationUnsupported", label: "AP Isolation null" },
	{ id: "wpsEnabled", label: "WPS Enabled" },
	{ id: "default", label: "Wi-Fi Default" },
];

const ACCESS_ITEMS: readonly { id: AccessControlPresetId; label: string }[] = [
	{ id: "whitelistLockout", label: "MAC Whitelist Lockout" },
	{ id: "mixedParental", label: "Mixed Parental Rules" },
	{ id: "portForwardingUnsupported", label: "Port Forwarding (admin)" },
	{ id: "default", label: "Access Default" },
];

const PON_OPTICAL_ITEMS: readonly { id: PonOpticalPresetId; label: string }[] = [
	{ id: "optimal", label: "Optimal (-21.4 dBm)" },
	{ id: "marginal", label: "Marginal (-26.4 dBm)" },
	{ id: "los", label: "LOS Active" },
	{ id: "unsupported", label: "Standard admin" },
];

export function SimTelemetryTab({
	tickerEnabled,
	tickerEventsEnabled,
	onToggleTicker,
	onToggleTickerEvents,
}: SimTelemetryTabProps) {
	const sampleCount = useRouterStore((state) => state.telemetryHistory.cpuHistory.length);
	const deviceCount = useRouterStore((state) => state.dashboard?.devices.length ?? 0);
	const tickerId = useId();
	const tickerEvtId = useId();

	return (
		<div className="space-y-3">
			<SimSection title="Telemetry & Sparklines" hint={`${sampleCount} samples`}>
				<div className="flex flex-wrap gap-1.5">
					{TELEMETRY_ITEMS.map((item) => (
						<Button
							key={item.id}
							type="button"
							size="xs"
							variant="outline"
							onClick={() => applyTelemetryPreset(item.id)}
						>
							{item.label}
						</Button>
					))}
				</div>

				<div className="mt-2 space-y-2 rounded-lg border border-border bg-muted/40 p-2.5">
					<div className="flex items-center justify-between gap-2">
						<div className="flex items-center gap-1.5">
							<label htmlFor={tickerId} className="text-xs font-medium text-foreground">
								Live Synthetic Ticker (2s)
							</label>
							{tickerEnabled ? (
								<Badge variant="status" className="font-mono text-[10px]">
									LIVE
								</Badge>
							) : null}
						</div>
						<Switch
							id={tickerId}
							size="sm"
							checked={tickerEnabled}
							onCheckedChange={onToggleTicker}
						/>
					</div>
					<div className="flex items-center justify-between gap-2">
						<label htmlFor={tickerEvtId} className="text-xs text-muted-foreground">
							Random join/leave events
						</label>
						<Switch
							id={tickerEvtId}
							size="sm"
							checked={tickerEventsEnabled}
							onCheckedChange={onToggleTickerEvents}
						/>
					</div>
				</div>
			</SimSection>

			<SimSection title="Fiber / PON Optical Presets">
				<div className="flex flex-wrap gap-1.5">
					{PON_OPTICAL_ITEMS.map((item) => (
						<Button
							key={item.id}
							type="button"
							size="xs"
							variant={item.id === "los" ? "destructive-outline" : "outline"}
							onClick={() => applyPonOpticalPreset(item.id)}
						>
							{item.label}
						</Button>
					))}
				</div>
			</SimSection>

			<SimSection title="Device Table Presets" hint={`${deviceCount} devices`}>
				<div className="flex flex-wrap gap-1.5">
					{DEVICE_ITEMS.map((item) => (
						<Button
							key={item.id}
							type="button"
							size="xs"
							variant={item.id === "worstCase" ? "destructive-outline" : "outline"}
							onClick={() => applyDevicePreset(item.id)}
						>
							{item.label}
						</Button>
					))}
				</div>
			</SimSection>

			<SimSection title="Wi-Fi Presets">
				<div className="flex flex-wrap gap-1.5">
					{WIFI_ITEMS.map((item) => (
						<Button
							key={item.id}
							type="button"
							size="xs"
							variant="outline"
							onClick={() => applyWifiPreset(item.id)}
						>
							{item.label}
						</Button>
					))}
				</div>
			</SimSection>

			<SimSection title="Access Control Presets">
				<div className="flex flex-wrap gap-1.5">
					{ACCESS_ITEMS.map((item) => (
						<Button
							key={item.id}
							type="button"
							size="xs"
							variant="outline"
							onClick={() => applyAccessControlPreset(item.id)}
						>
							{item.label}
						</Button>
					))}
				</div>
			</SimSection>

			<SimNetworkControls />
		</div>
	);
}
