import {
	createTelemetryHistory,
	pushTelemetrySample,
	type TelemetryHistory,
} from "@/lib/telemetry-history";
import type { NetworkTelemetry } from "@/types/router";

export type TelemetryPresetId = "healthy" | "highLoad" | "firstPoll" | "wanOfflineSecondary";

export function createNetworkTelemetry(
	preset: "healthy" | "wanOfflineSecondary" = "healthy",
): NetworkTelemetry {
	const wanConnections =
		preset === "wanOfflineSecondary"
			? [
					{
						id: "IGD.WD1.WCD1.WCPPP1",
						name: "1_INTERNET_R_VID_1030",
						status: "Disconnected",
						ipAddress: null,
						ipv6Address: null,
						gateway: null,
						dnsServers: [],
						uptimeSeconds: 0,
						connectionType: "PPPoE",
					},
					{
						id: "IGD.WD1.WCD2.WCIP1",
						name: "2_VOIP_R_VID_1040",
						status: "Connected",
						ipAddress: "10.64.12.18",
						ipv6Address: null,
						gateway: "10.64.12.1",
						dnsServers: ["10.64.0.53"],
						uptimeSeconds: 142_800,
						connectionType: "DHCP",
					},
					{
						id: "IGD.WD1.WCD3.WCIP1",
						name: "3_IPTV_B_VID_1050",
						status: "Standby",
						ipAddress: null,
						ipv6Address: null,
						gateway: null,
						dnsServers: [],
						uptimeSeconds: null,
						connectionType: "Bridge",
					},
				]
			: [
					{
						id: "IGD.WD1.WCD1.WCPPP1",
						name: "1_INTERNET_R_VID_1030",
						status: "Connected",
						ipAddress: "198.51.100.42",
						ipv6Address: "2001:db8::42",
						gateway: "198.51.100.1",
						dnsServers: ["198.51.100.53", "203.0.113.53"],
						uptimeSeconds: 184_320,
						connectionType: "PPPoE",
					},
				];

	return {
		wanConnections,
		lanPorts: [
			{
				id: "LAN1",
				name: "LAN1",
				linked: true,
				speedMbps: 1000,
				duplex: "Full",
				rxBytes: 2_450_000_000,
				txBytes: 820_000_000,
				rxPackets: 1_920_000,
				txPackets: 710_000,
			},
			{
				id: "LAN2",
				name: "LAN2",
				linked: false,
				speedMbps: null,
				duplex: null,
				rxBytes: 0,
				txBytes: 0,
				rxPackets: 0,
				txPackets: 0,
			},
			{
				id: "LAN3",
				name: "LAN3",
				linked: true,
				speedMbps: 1000,
				duplex: "Full",
				rxBytes: 512_000_000,
				txBytes: 184_000_000,
				rxPackets: 420_000,
				txPackets: 162_000,
			},
			{
				id: "LAN4",
				name: "LAN4",
				linked: false,
				speedMbps: null,
				duplex: null,
				rxBytes: 0,
				txBytes: 0,
				rxPackets: 0,
				txPackets: 0,
			},
		],
	};
}

export function buildTelemetryHistoryPreset(
	preset: TelemetryPresetId,
	now: number = Date.now(),
): { history: TelemetryHistory; cpu: number; mem: number; telemetry: NetworkTelemetry } {
	const telemetry = createNetworkTelemetry(
		preset === "wanOfflineSecondary" ? "wanOfflineSecondary" : "healthy",
	);
	let history = createTelemetryHistory();

	if (preset === "firstPoll") {
		history = pushTelemetrySample(history, {
			timestampMs: now,
			cpuUsagePercent: 16,
			memoryUsagePercent: 44,
			lanPorts: telemetry.lanPorts,
			wifiDevices: [{ rxBytes: 500_000_000, txBytes: 140_000_000 }],
		});
		return { history, cpu: 16, mem: 44, telemetry };
	}

	const isHigh = preset === "highLoad";
	const stepMs = 5_000;
	let lanRx = 1_500_000_000;
	let lanTx = 420_000_000;
	let wifiRx = 820_000_000;
	let wifiTx = 210_000_000;
	let lastCpu = isHigh ? 94 : 14;
	let lastMem = isHigh ? 89 : 42;

	for (let i = 0; i < 21; i += 1) {
		const wave = Math.sin(i * 0.65);
		const cpu = isHigh
			? i === 20
				? 94
				: Math.round(82 + wave * 9 + (i % 4))
			: i === 20
				? 14
				: Math.round(15 + wave * 4 + (i % 3));
		const mem = isHigh
			? i === 20
				? 89
				: Math.round(84 + wave * 4)
			: i === 20
				? 42
				: Math.round(41 + wave * 2);
		lastCpu = cpu;
		lastMem = mem;

		const lanRxRate = isHigh
			? i >= 18
				? 65_000_000
				: 42_000_000 + wave * 12_000_000
			: 3_200_000 + wave * 1_100_000;
		const lanTxRate = isHigh ? 18_500_000 + wave * 4_500_000 : 940_000 + wave * 280_000;
		const wifiRxRate = isHigh ? 31_000_000 + wave * 7_000_000 : 4_800_000 + wave * 1_500_000;
		const wifiTxRate = isHigh ? 11_200_000 + wave * 2_500_000 : 1_100_000 + wave * 340_000;

		if (i > 0) {
			lanRx += Math.round((lanRxRate * stepMs) / 1000);
			lanTx += Math.round((lanTxRate * stepMs) / 1000);
			wifiRx += Math.round((wifiRxRate * stepMs) / 1000);
			wifiTx += Math.round((wifiTxRate * stepMs) / 1000);
		}

		history = pushTelemetrySample(history, {
			timestampMs: now - (20 - i) * stepMs,
			cpuUsagePercent: cpu,
			memoryUsagePercent: mem,
			lanPorts: [{ rxBytes: lanRx, txBytes: lanTx }],
			wifiDevices: [{ rxBytes: wifiRx, txBytes: wifiTx }],
		});
	}

	return { history, cpu: lastCpu, mem: lastMem, telemetry };
}
