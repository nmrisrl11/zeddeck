/**
 * Pure, immutable rolling ring buffer for router telemetry sparklines
 * (CPU %, Memory %, LAN Ethernet Rx/Tx throughput, and Wi-Fi Rx/Tx throughput).
 */

export const DEFAULT_TELEMETRY_HISTORY_CAPACITY = 40;

/**
 * Upper sanity bound for computed byte throughput (10 GB/s = 80 Gbps).
 * Protects sparklines from absurd spikes caused by firmware counter wraparounds
 * or sub-millisecond clock glitches on consumer 1 Gbps routers.
 */
const MAX_REASONABLE_THROUGHPUT_BPS = 10_000_000_000;

export interface ByteCounterSample {
	readonly rxBytes?: number | null;
	readonly txBytes?: number | null;
}

export interface TelemetrySampleInput {
	/** Sample timestamp in milliseconds since Unix epoch. */
	readonly timestampMs: number;
	readonly cpuUsagePercent?: number | null;
	readonly memoryUsagePercent?: number | null;
	readonly lanPorts?: readonly ByteCounterSample[] | null;
	readonly wifiDevices?: readonly ByteCounterSample[] | null;
}

export interface ByteCounterBaseline {
	readonly timestampMs: number;
	readonly rxBytes: number;
	readonly txBytes: number;
}

export interface TelemetryHistory {
	readonly capacity: number;
	readonly cpuHistory: readonly number[];
	readonly memoryHistory: readonly number[];
	readonly lanRxBpsHistory: readonly number[];
	readonly lanTxBpsHistory: readonly number[];
	readonly wifiRxBpsHistory: readonly number[];
	readonly wifiTxBpsHistory: readonly number[];
	readonly lastLanBaseline: ByteCounterBaseline | null;
	readonly lastWifiBaseline: ByteCounterBaseline | null;
}

function normalizeCapacity(capacity: number): number {
	if (!Number.isFinite(capacity)) {
		return DEFAULT_TELEMETRY_HISTORY_CAPACITY;
	}
	return Math.max(1, Math.floor(capacity));
}

function clampPercentage(value: number): number {
	if (value < 0) {
		return 0;
	}
	if (value > 100) {
		return 100;
	}
	return value;
}

function appendBounded(
	series: readonly number[],
	value: number,
	capacity: number,
): readonly number[] {
	const next = series.length >= capacity ? series.slice(series.length - capacity + 1) : [...series];
	next.push(value);
	return next;
}

interface CounterTotals {
	readonly hasCounters: boolean;
	readonly rxBytes: number;
	readonly txBytes: number;
}

function sumByteCounters(items: readonly ByteCounterSample[] | null | undefined): CounterTotals {
	if (!items || items.length === 0) {
		return { hasCounters: false, rxBytes: 0, txBytes: 0 };
	}

	let hasCounters = false;
	let rxBytes = 0;
	let txBytes = 0;

	for (const item of items) {
		const rx = item.rxBytes;
		const tx = item.txBytes;
		if (typeof rx === "number" && Number.isFinite(rx) && rx >= 0) {
			rxBytes += rx;
			hasCounters = true;
		}
		if (typeof tx === "number" && Number.isFinite(tx) && tx >= 0) {
			txBytes += tx;
			hasCounters = true;
		}
	}

	return { hasCounters, rxBytes, txBytes };
}

function computeDeltaRateBps(
	previousBytes: number,
	currentBytes: number,
	elapsedSeconds: number,
): number {
	if (!Number.isFinite(elapsedSeconds) || elapsedSeconds <= 0) {
		return 0;
	}
	const deltaBytes = currentBytes - previousBytes;
	if (!Number.isFinite(deltaBytes) || deltaBytes <= 0) {
		return 0;
	}
	const bps = deltaBytes / elapsedSeconds;
	if (!Number.isFinite(bps) || bps < 0 || bps > MAX_REASONABLE_THROUGHPUT_BPS) {
		return 0;
	}
	return bps;
}

interface ThroughputUpdate {
	readonly rxHistory: readonly number[];
	readonly txHistory: readonly number[];
	readonly baseline: ByteCounterBaseline | null;
}

function updateThroughputSeries(
	rxHistory: readonly number[],
	txHistory: readonly number[],
	baseline: ByteCounterBaseline | null,
	items: readonly ByteCounterSample[] | null | undefined,
	timestampMs: number,
	capacity: number,
): ThroughputUpdate {
	if (!Number.isFinite(timestampMs)) {
		return { rxHistory, txHistory, baseline };
	}

	const totals = sumByteCounters(items);
	if (!totals.hasCounters) {
		return { rxHistory, txHistory, baseline };
	}

	const nextBaseline: ByteCounterBaseline = {
		timestampMs,
		rxBytes: totals.rxBytes,
		txBytes: totals.txBytes,
	};

	if (baseline === null) {
		return {
			rxHistory,
			txHistory,
			baseline: nextBaseline,
		};
	}

	const elapsedSeconds = (timestampMs - baseline.timestampMs) / 1000;
	const rxBps = computeDeltaRateBps(baseline.rxBytes, totals.rxBytes, elapsedSeconds);
	const txBps = computeDeltaRateBps(baseline.txBytes, totals.txBytes, elapsedSeconds);

	return {
		rxHistory: appendBounded(rxHistory, rxBps, capacity),
		txHistory: appendBounded(txHistory, txBps, capacity),
		// Avoid rewinding the baseline if an out-of-order sample arrives with an older timestamp.
		baseline: timestampMs >= baseline.timestampMs ? nextBaseline : baseline,
	};
}

/**
 * Creates an empty immutable telemetry history ring buffer.
 */
export function createTelemetryHistory(
	capacity: number = DEFAULT_TELEMETRY_HISTORY_CAPACITY,
): TelemetryHistory {
	return {
		capacity: normalizeCapacity(capacity),
		cpuHistory: [],
		memoryHistory: [],
		lanRxBpsHistory: [],
		lanTxBpsHistory: [],
		wifiRxBpsHistory: [],
		wifiTxBpsHistory: [],
		lastLanBaseline: null,
		lastWifiBaseline: null,
	};
}

/**
 * Purely appends a new router telemetry snapshot to the rolling history buffer.
 * Returns a new `TelemetryHistory` without mutating the previous instance.
 */
export function pushTelemetrySample(
	history: TelemetryHistory,
	sample: TelemetrySampleInput,
): TelemetryHistory {
	const capacity = normalizeCapacity(history.capacity);

	const cpuHistory =
		typeof sample.cpuUsagePercent === "number" && Number.isFinite(sample.cpuUsagePercent)
			? appendBounded(history.cpuHistory, clampPercentage(sample.cpuUsagePercent), capacity)
			: history.cpuHistory;

	const memoryHistory =
		typeof sample.memoryUsagePercent === "number" && Number.isFinite(sample.memoryUsagePercent)
			? appendBounded(history.memoryHistory, clampPercentage(sample.memoryUsagePercent), capacity)
			: history.memoryHistory;

	const lan = updateThroughputSeries(
		history.lanRxBpsHistory,
		history.lanTxBpsHistory,
		history.lastLanBaseline,
		sample.lanPorts,
		sample.timestampMs,
		capacity,
	);

	const wifi = updateThroughputSeries(
		history.wifiRxBpsHistory,
		history.wifiTxBpsHistory,
		history.lastWifiBaseline,
		sample.wifiDevices,
		sample.timestampMs,
		capacity,
	);

	return {
		capacity,
		cpuHistory,
		memoryHistory,
		lanRxBpsHistory: lan.rxHistory,
		lanTxBpsHistory: lan.txHistory,
		wifiRxBpsHistory: wifi.rxHistory,
		wifiTxBpsHistory: wifi.txHistory,
		lastLanBaseline: lan.baseline,
		lastWifiBaseline: wifi.baseline,
	};
}

/**
 * Returns the most recent numeric value in a telemetry series, or `null` if empty.
 */
export function getLatestTelemetryValue(series: readonly number[]): number | null {
	return series.length > 0 ? series[series.length - 1] : null;
}

const BYTES_PER_KB = 1024;
const BYTES_PER_MB = BYTES_PER_KB * 1024;
const BYTES_PER_GB = BYTES_PER_MB * 1024;

function formatCompactDecimal(value: number): string {
	if (value >= 100) {
		return String(Math.round(value));
	}
	const rounded = Number(value.toFixed(1));
	return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

/**
 * Formats a byte-per-second throughput rate for compact technical readouts
 * (e.g. `0 B/s`, `420 KB/s`, `12.4 MB/s`, `1.2 GB/s`).
 */
export function formatThroughputRate(bytesPerSec: number): string {
	if (!Number.isFinite(bytesPerSec) || bytesPerSec <= 0) {
		return "0 B/s";
	}

	if (bytesPerSec < BYTES_PER_KB) {
		return `${Math.round(bytesPerSec)} B/s`;
	}

	if (bytesPerSec < BYTES_PER_MB) {
		return `${formatCompactDecimal(bytesPerSec / BYTES_PER_KB)} KB/s`;
	}

	if (bytesPerSec < BYTES_PER_GB) {
		return `${formatCompactDecimal(bytesPerSec / BYTES_PER_MB)} MB/s`;
	}

	return `${formatCompactDecimal(bytesPerSec / BYTES_PER_GB)} GB/s`;
}
