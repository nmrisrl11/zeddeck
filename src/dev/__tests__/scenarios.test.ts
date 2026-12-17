import { describe, expect, it } from "vitest";

import { buildRouterStatus, getDevicesForPreset, TYPICAL_DEVICES } from "@/dev/scenarios/devices";
import { createDiagnosticPreset } from "@/dev/scenarios/diagnostics";
import {
	createSampleDeviceEvents,
	createSyntheticDeviceEvent,
	UNKNOWN_SAMPLE_DEVICES,
} from "@/dev/scenarios/events";
import {
	buildAccessControlPreset,
	buildPonOpticalPreset,
	buildWifiPreset,
	DEFAULT_SIM_PORT_FORWARDING,
	SIM_NEARBY_24G,
	SIM_NEARBY_5G,
} from "@/dev/scenarios/network";
import {
	buildDemoSessionSlice,
	CONNECT_ERROR_PRESETS,
	DEV_MULTI_PROFILES,
	DEV_SINGLE_PROFILES,
	NOTIFICATION_STATUS_PRESETS,
	UPDATER_STATUS_PRESETS,
} from "@/dev/scenarios/session";
import { WORST_CASE_DEVICE_LABELS, WORST_CASE_DEVICES } from "@/dev/scenarios/stress";
import { buildTelemetryHistoryPreset } from "@/dev/scenarios/telemetry";

const LAA_MAC_PREFIX = /^02:00:00:[0-9A-F]{2}:[0-9A-F]{2}:[0-9A-F]{2}$/;

describe("dev scenarios presets", () => {
	it("builds a complete demo session with 7 devices, 20+ sparkline samples, 3 profiles, and events", () => {
		const slice = buildDemoSessionSlice(1_750_000_000_000);
		expect(slice.connection?.status).toBe("connected");
		expect(slice.dashboard?.devices).toHaveLength(7);
		expect(slice.dashboard?.status.totalDevices).toBe(7);
		expect(slice.telemetryHistory?.cpuHistory.length).toBeGreaterThanOrEqual(20);
		expect(slice.telemetryHistory?.lanRxBpsHistory.length).toBe(20);
		expect(slice.savedProfiles?.profiles).toHaveLength(3);
		expect(slice.deviceEvents?.length).toBeGreaterThanOrEqual(3);
		expect(slice.wifiAdvanced?.radios).toHaveLength(2);
		expect(slice.wlanMacFilter?.policies.length).toBeGreaterThan(0);
		expect(slice.portForwardingStatus).toBe("ready");
		expect(slice.portForwardingRules?.length).toBeGreaterThanOrEqual(2);
		expect(slice.ponOpticalStatus).toBe("ready");
		expect(slice.ponOpticalInfo?.rxPowerDbm).toBe(-21.42);
	});

	it("validates all device presets including empty, typical, high-density (25+), and break-ui worst-case", () => {
		expect(getDevicesForPreset("empty")).toHaveLength(0);
		expect(getDevicesForPreset("typical")).toHaveLength(7);
		expect(getDevicesForPreset("highDensity").length).toBeGreaterThanOrEqual(25);

		const worst = getDevicesForPreset("worstCase");
		expect(worst.some((d) => d.hostname.length > 60)).toBe(true);
		expect(worst.some((d) => d.hostname === "" || d.hostname === "Unknown Device")).toBe(true);
		expect(worst.some((d) => (d.ipv6Address?.length ?? 0) >= 35)).toBe(true);
		expect(worst.some((d) => (d.signalStrength ?? 0) <= -85)).toBe(true);
		expect(worst.some((d) => d.txRateMbps === null && d.rxRateMbps === null)).toBe(true);
		expect(Object.keys(WORST_CASE_DEVICE_LABELS).length).toBeGreaterThanOrEqual(3);

		const status = buildRouterStatus(worst);
		expect(status.wifi24gCount + status.wifi5gCount + status.lanCount).toBe(worst.length);
	});

	it("validates telemetry, wifi, access control, updater, notification, and diagnostic presets", () => {
		const high = buildTelemetryHistoryPreset("highLoad");
		expect(high.cpu).toBe(94);
		expect(high.mem).toBe(89);
		expect(Math.max(...high.history.lanRxBpsHistory)).toBeGreaterThanOrEqual(60_000_000);

		const first = buildTelemetryHistoryPreset("firstPoll");
		expect(first.history.cpuHistory.length).toBe(1);
		expect(first.history.lanRxBpsHistory.length).toBe(0);

		const wanOff = buildTelemetryHistoryPreset("wanOfflineSecondary");
		expect(wanOff.telemetry.wanConnections[0]?.status).toBe("Disconnected");
		expect(wanOff.telemetry.wanConnections.length).toBeGreaterThanOrEqual(3);

		expect(buildWifiPreset("radiosOff").wifiAdvanced.radios.every((r) => !r.enabled)).toBe(true);
		expect(buildWifiPreset("sleepScheduleOn").wifiAdvanced.radioSchedule?.enabled).toBe(true);
		expect(
			buildWifiPreset("guestIsolation").wifi.every(
				(w) => w.vapIsolationEnabled && w.maxClients === 16,
			),
		).toBe(true);
		expect(buildWifiPreset("apIsolationUnsupported").wifiAdvanced.isolateAllSsid).toBeNull();
		expect(buildWifiPreset("wpsEnabled").wifiAdvanced.wpsEnabled).toBe(true);

		const lockout = buildAccessControlPreset("whitelistLockout");
		expect(lockout.wlanMacFilter.policies.every((p) => p.mode === "allow")).toBe(true);
		expect(lockout.wlanMacFilter.rules).toHaveLength(0);
		expect(
			buildAccessControlPreset("mixedParental").parentalControls.length,
		).toBeGreaterThanOrEqual(3);
		const pfUnsupported = buildAccessControlPreset("portForwardingUnsupported");
		expect(pfUnsupported.portForwardingStatus).toBe("unsupported");
		expect(pfUnsupported.portForwardingRules).toHaveLength(0);
		expect(buildPonOpticalPreset("optimal").ponOpticalInfo?.regStatusCode).toBe(5);
		expect(buildPonOpticalPreset("marginal").ponOpticalInfo?.rxPowerDbm).toBe(-26.4);
		expect(buildPonOpticalPreset("los").ponOpticalInfo?.losActive).toBe(true);
		expect(buildPonOpticalPreset("unsupported").ponOpticalStatus).toBe("unsupported");

		expect(Object.keys(CONNECT_ERROR_PRESETS)).toEqual([
			"invalidCredentials",
			"sessionLocked",
			"unreachable",
			"invalidGateway",
			"keychainError",
		]);
		expect(NOTIFICATION_STATUS_PRESETS.unsupported.supported).toBe(false);
		expect(UPDATER_STATUS_PRESETS.available.latestVersion).toBe("1.1.0");
		expect(UPDATER_STATUS_PRESETS.available.releaseNotes).toContain("v1.1.0");

		expect(createDiagnosticPreset("gatewayLatency").latencyMs).toBe(1.4);
		expect(createDiagnosticPreset("pingLoss").success).toBe(false);
		expect(createDiagnosticPreset("traceroute").output.split("\n")).toHaveLength(8);
		expect(createSyntheticDeviceEvent("ip_changed", 1_750_000_000_000, 2).previousIp).toBeDefined();
	});

	it("contains strictly synthetic LAA MACs, RFC1918/documentation IPs, and zero real secrets or PII", () => {
		const allDevices = [
			...TYPICAL_DEVICES,
			...WORST_CASE_DEVICES,
			...UNKNOWN_SAMPLE_DEVICES,
			...getDevicesForPreset("highDensity"),
		];
		for (const dev of allDevices) {
			expect(dev.macAddress).toMatch(LAA_MAC_PREFIX);
			expect(dev.ipAddress).toMatch(/^192\.168\.1\.\d+$/);
		}
		for (const net of [...SIM_NEARBY_24G, ...SIM_NEARBY_5G]) {
			expect(net.bssid).toMatch(LAA_MAC_PREFIX);
		}
		for (const evt of createSampleDeviceEvents()) {
			expect(evt.macAddress).toMatch(LAA_MAC_PREFIX);
		}
		for (const profile of [...DEV_SINGLE_PROFILES.profiles, ...DEV_MULTI_PROFILES.profiles]) {
			expect(profile.gatewayUrl).toMatch(/^https:\/\/(192\.168\.|10\.0\.)/);
		}
		for (const rule of DEFAULT_SIM_PORT_FORWARDING) {
			expect(rule.internalClient).toMatch(/^192\.168\.1\.\d+$/);
		}
	});
});
