import { ensureDemoConnected, focusAffectedView } from "@/dev/sim-actions";
import {
	buildRouterStatus,
	getDevicesForPreset,
	WORST_CASE_DEVICE_LABELS,
	type DevicePresetId,
} from "@/dev/scenarios-devices";
import { createSyntheticDeviceEvent } from "@/dev/scenarios-events";
import {
	buildAccessControlPreset,
	buildWifiPreset,
	type AccessControlPresetId,
	type WifiPresetId,
} from "@/dev/scenarios-network";
import { buildTelemetryHistoryPreset, type TelemetryPresetId } from "@/dev/scenarios-telemetry";
import { appendDeviceEvents, type DeviceEventType, writeDeviceEvents } from "@/lib/device-events";
import { setDeviceLabel } from "@/lib/device-labels";
import { pushTelemetrySample } from "@/lib/telemetry-history";
import { useRouterStore } from "@/stores/router-store";

let tickerStep = 0;
let tickerEventSeq = 100;

export function applyTelemetryPreset(preset: TelemetryPresetId): void {
	ensureDemoConnected();
	const { history, cpu, mem, telemetry } = buildTelemetryHistoryPreset(preset);
	const dash = useRouterStore.getState().dashboard;
	if (!dash) return;
	useRouterStore.setState({
		telemetryHistory: history,
		networkTelemetry: telemetry,
		dashboard: {
			...dash,
			status: {
				...dash.status,
				cpuUsagePercent: cpu,
				memoryUsagePercent: mem,
				lastSyncedAt: Math.floor(Date.now() / 1000),
			},
		},
	});
	focusAffectedView("overview");
}

export function applyDevicePreset(preset: DevicePresetId): void {
	ensureDemoConnected();
	const devices = getDevicesForPreset(preset);
	if (preset === "worstCase") {
		for (const [mac, label] of Object.entries(WORST_CASE_DEVICE_LABELS)) {
			setDeviceLabel(mac, label);
		}
	}
	const dash = useRouterStore.getState().dashboard;
	if (!dash) return;
	useRouterStore.setState({
		dashboard: {
			...dash,
			devices,
			status: buildRouterStatus(devices, {
				cpuUsagePercent: dash.status.cpuUsagePercent,
				memoryUsagePercent: dash.status.memoryUsagePercent,
				uptimeSeconds: dash.status.uptimeSeconds,
			}),
		},
	});
	focusAffectedView("devices");
}

export function applyWifiPreset(preset: WifiPresetId): void {
	ensureDemoConnected();
	const { wifi, wifiAdvanced } = buildWifiPreset(preset);
	const dash = useRouterStore.getState().dashboard;
	if (!dash) return;
	useRouterStore.setState({ wifiAdvanced, dashboard: { ...dash, wifi } });
	focusAffectedView("wifi");
}

export function applyAccessControlPreset(preset: AccessControlPresetId): void {
	ensureDemoConnected();
	const { wlanMacFilter, parentalControls } = buildAccessControlPreset(preset);
	const dash = useRouterStore.getState().dashboard;
	if (!dash) return;
	useRouterStore.setState({ wlanMacFilter, dashboard: { ...dash, parentalControls } });
	focusAffectedView("parental");
}

export function tickSyntheticTelemetry(includeRandomEvents: boolean): void {
	const state = useRouterStore.getState();
	if (state.connection.status !== "connected" || !state.dashboard) return;

	tickerStep += 1;
	const now = Date.now();
	const wave = Math.sin(tickerStep * 0.8);
	const prevCpu = state.dashboard.status.cpuUsagePercent ?? 18;
	const prevMem = state.dashboard.status.memoryUsagePercent ?? 44;
	const cpu = Math.max(
		4,
		Math.min(98, Math.round(prevCpu + wave * 6 + ((tickerStep % 3) - 1) * 2)),
	);
	const mem = Math.max(25, Math.min(95, Math.round(prevMem + Math.cos(tickerStep * 0.5) * 2)));

	const prevLan = state.telemetryHistory.lastLanBaseline ?? {
		timestampMs: now - 2_000,
		rxBytes: 2_450_000_000,
		txBytes: 820_000_000,
	};
	const prevWifi = state.telemetryHistory.lastWifiBaseline ?? {
		timestampMs: now - 2_000,
		rxBytes: 1_200_000_000,
		txBytes: 340_000_000,
	};

	const lanRxDelta = Math.round((4_200_000 + Math.abs(wave) * 8_500_000) * 2);
	const lanTxDelta = Math.round((1_100_000 + Math.abs(wave) * 2_200_000) * 2);
	const wifiRxDelta = Math.round((5_600_000 + Math.abs(wave) * 6_400_000) * 2);
	const wifiTxDelta = Math.round((1_400_000 + Math.abs(wave) * 1_800_000) * 2);

	const nextHistory = pushTelemetrySample(state.telemetryHistory, {
		timestampMs: now,
		cpuUsagePercent: cpu,
		memoryUsagePercent: mem,
		lanPorts: [{ rxBytes: prevLan.rxBytes + lanRxDelta, txBytes: prevLan.txBytes + lanTxDelta }],
		wifiDevices: [
			{ rxBytes: prevWifi.rxBytes + wifiRxDelta, txBytes: prevWifi.txBytes + wifiTxDelta },
		],
	});

	let nextEvents = state.deviceEvents;
	if (includeRandomEvents && tickerStep % 3 === 0) {
		const types: readonly DeviceEventType[] = ["joined", "left", "ip_changed"];
		const evt = createSyntheticDeviceEvent(types[tickerStep % types.length], now, tickerEventSeq++);
		nextEvents = appendDeviceEvents(state.deviceEvents, [evt]);
		writeDeviceEvents(nextEvents);
	}

	useRouterStore.setState({
		telemetryHistory: nextHistory,
		deviceEvents: nextEvents,
		dashboard: {
			...state.dashboard,
			status: {
				...state.dashboard.status,
				cpuUsagePercent: cpu,
				memoryUsagePercent: mem,
				uptimeSeconds: (state.dashboard.status.uptimeSeconds ?? 214_920) + 2,
				lastSyncedAt: Math.floor(now / 1000),
			},
		},
	});
}
