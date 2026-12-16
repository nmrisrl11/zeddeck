import { describe, expect, it } from "vitest";

import {
	createTelemetryHistory,
	DEFAULT_TELEMETRY_HISTORY_CAPACITY,
	formatThroughputRate,
	getLatestTelemetryValue,
	pushTelemetrySample,
} from "@/lib/telemetry-history";

describe("telemetry-history", () => {
	it("creates an empty immutable history buffer with default capacity 40", () => {
		const history = createTelemetryHistory();
		expect(history.capacity).toBe(DEFAULT_TELEMETRY_HISTORY_CAPACITY);
		expect(history.capacity).toBe(40);
		expect(history.cpuHistory).toEqual([]);
		expect(history.memoryHistory).toEqual([]);
		expect(history.lanRxBpsHistory).toEqual([]);
		expect(history.lanTxBpsHistory).toEqual([]);
		expect(history.wifiRxBpsHistory).toEqual([]);
		expect(history.wifiTxBpsHistory).toEqual([]);
		expect(history.lastLanBaseline).toBeNull();
		expect(history.lastWifiBaseline).toBeNull();
		expect(getLatestTelemetryValue(history.cpuHistory)).toBeNull();
	});

	it("tracks CPU and memory immutably, clamps out-of-range percentages, and enforces rolling capacity", () => {
		const initial = createTelemetryHistory(3);

		const s1 = pushTelemetrySample(initial, {
			timestampMs: 1_000,
			cpuUsagePercent: 12,
			memoryUsagePercent: 40,
		});
		const s2 = pushTelemetrySample(s1, {
			timestampMs: 2_000,
			cpuUsagePercent: 140, // clamped to 100
			memoryUsagePercent: -5, // clamped to 0
		});
		const s3 = pushTelemetrySample(s2, {
			timestampMs: 3_000,
			cpuUsagePercent: 55,
			memoryUsagePercent: 60,
		});
		const s4 = pushTelemetrySample(s3, {
			timestampMs: 4_000,
			cpuUsagePercent: 25,
			memoryUsagePercent: null, // ignored when unavailable
		});

		// Immutability check
		expect(initial.cpuHistory).toEqual([]);
		expect(s1.cpuHistory).toEqual([12]);
		expect(s3.cpuHistory).toEqual([12, 100, 55]);

		// Rolling cap = 3
		expect(s4.cpuHistory).toEqual([100, 55, 25]);
		expect(s4.memoryHistory).toEqual([40, 0, 60]);
		expect(getLatestTelemetryValue(s4.cpuHistory)).toBe(25);
	});

	it("derives LAN and Wi-Fi per-second byte throughput deltas across consecutive polls", () => {
		let history = createTelemetryHistory(10);

		// First poll establishes baselines (no delta emitted yet)
		history = pushTelemetrySample(history, {
			timestampMs: 10_000,
			lanPorts: [
				{ rxBytes: 1_000, txBytes: 2_000 },
				{ rxBytes: 500, txBytes: 1_000 },
			],
			wifiDevices: [
				{ rxBytes: 10_000, txBytes: 5_000 },
				{ rxBytes: null, txBytes: null },
			],
		});
		expect(history.lanRxBpsHistory).toEqual([]);
		expect(history.lanTxBpsHistory).toEqual([]);
		expect(history.wifiRxBpsHistory).toEqual([]);
		expect(history.wifiTxBpsHistory).toEqual([]);

		// Second poll 10s later: LAN +15,000 Rx / +5,000 Tx; Wi-Fi +20,000 Rx / +10,000 Tx
		history = pushTelemetrySample(history, {
			timestampMs: 20_000,
			lanPorts: [
				{ rxBytes: 11_000, txBytes: 5_000 },
				{ rxBytes: 5_500, txBytes: 3_000 },
			],
			wifiDevices: [{ rxBytes: 30_000, txBytes: 15_000 }],
		});
		expect(history.lanRxBpsHistory).toEqual([1_500]);
		expect(history.lanTxBpsHistory).toEqual([500]);
		expect(history.wifiRxBpsHistory).toEqual([2_000]);
		expect(history.wifiTxBpsHistory).toEqual([1_000]);
	});

	it("handles counter resets (delta < 0), non-positive elapsed time, and extreme spikes safely", () => {
		let history = createTelemetryHistory(10);

		history = pushTelemetrySample(history, {
			timestampMs: 10_000,
			lanPorts: [{ rxBytes: 1_000_000, txBytes: 500_000 }],
		});

		// Router reboot resets counters below baseline -> clamped to 0, baseline reset
		history = pushTelemetrySample(history, {
			timestampMs: 20_000,
			lanPorts: [{ rxBytes: 10_000, txBytes: 5_000 }],
		});
		expect(history.lanRxBpsHistory).toEqual([0]);
		expect(history.lanTxBpsHistory).toEqual([0]);

		// Next poll after reboot computes clean delta from the post-reboot baseline
		history = pushTelemetrySample(history, {
			timestampMs: 25_000,
			lanPorts: [{ rxBytes: 35_000, txBytes: 15_000 }],
		});
		expect(history.lanRxBpsHistory).toEqual([0, 5_000]);
		expect(history.lanTxBpsHistory).toEqual([0, 2_000]);

		// Duplicate timestamp (elapsed <= 0) -> clamped to 0 without NaN/Infinity
		history = pushTelemetrySample(history, {
			timestampMs: 25_000,
			lanPorts: [{ rxBytes: 50_000, txBytes: 25_000 }],
		});
		expect(history.lanRxBpsHistory).toEqual([0, 5_000, 0]);
		expect(history.lanTxBpsHistory).toEqual([0, 2_000, 0]);

		// Absurd firmware spike (>10 GB/s) -> ignored / clamped to 0
		history = pushTelemetrySample(history, {
			timestampMs: 25_001,
			lanPorts: [{ rxBytes: 999_999_999_999, txBytes: 999_999_999_999 }],
		});
		expect(history.lanRxBpsHistory).toEqual([0, 5_000, 0, 0]);
		expect(history.lanTxBpsHistory).toEqual([0, 2_000, 0, 0]);
	});
});

describe("formatThroughputRate", () => {
	it("formats zero, negative, non-finite, and scaled byte rates cleanly", () => {
		expect(formatThroughputRate(0)).toBe("0 B/s");
		expect(formatThroughputRate(-42)).toBe("0 B/s");
		expect(formatThroughputRate(Number.NaN)).toBe("0 B/s");
		expect(formatThroughputRate(Number.POSITIVE_INFINITY)).toBe("0 B/s");
		expect(formatThroughputRate(512)).toBe("512 B/s");
		expect(formatThroughputRate(1536)).toBe("1.5 KB/s");
		expect(formatThroughputRate(420 * 1024)).toBe("420 KB/s");
		expect(formatThroughputRate(12.4 * 1024 * 1024)).toBe("12.4 MB/s");
		expect(formatThroughputRate(2.5 * 1024 * 1024 * 1024)).toBe("2.5 GB/s");
	});
});
