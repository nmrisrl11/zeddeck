import { formatUptime } from "@/lib/formatters";
import type { PonOpticalInfo } from "@/types/router";

export type PonSignalHealthTone = "online" | "warning" | "destructive" | "neutral";

export interface PonSignalHealth {
	readonly tone: PonSignalHealthTone;
	readonly label: string;
	readonly detail: string;
}

const GPON_REG_STATUS_LABELS: Readonly<Record<number, string>> = {
	1: "O1 Initial",
	2: "O2 Standby",
	3: "O3 Serial Number",
	4: "O4 Ranging",
	5: "O5 Operation",
	6: "O6 POPUP",
	7: "O7 Emergency Stop",
};

/**
 * Classifies fiber GPON optical receive health based on LOS status and Rx power (dBm):
 * - `losActive`: `destructive` ("Loss of Signal (LOS)")
 * - `-25.0 <= rx <= -8.0`: `online` ("Optimal")
 * - `-27.0 <= rx < -25.0` or `-8.0 < rx <= -5.0`: `warning` ("Marginal")
 * - `rx < -27.0` or `rx > -5.0`: `destructive` ("Weak / Out of Range")
 * - `rx === null`: `neutral` ("Unavailable")
 */
export function classifyPonSignalHealth(
	info: Pick<PonOpticalInfo, "losActive" | "rxPowerDbm"> | null | undefined,
): PonSignalHealth {
	if (!info) {
		return {
			tone: "neutral",
			label: "Unavailable",
			detail: "Waiting for optical transceiver telemetry from the router.",
		};
	}

	if (info.losActive) {
		return {
			tone: "destructive",
			label: "Loss of Signal (LOS)",
			detail:
				"No optical carrier detected on the fiber uplink. Check the fiber patch cable and wall outlet.",
		};
	}

	const rx = info.rxPowerDbm;
	if (rx === null || !Number.isFinite(rx)) {
		return {
			tone: "neutral",
			label: "Unavailable",
			detail: "Router did not report an optical receive power reading.",
		};
	}

	if (rx >= -25.0 && rx <= -8.0) {
		return {
			tone: "online",
			label: "Optimal",
			detail: "Receive power is within the healthy GPON operating range (-25.0 to -8.0 dBm).",
		};
	}

	if ((rx >= -27.0 && rx < -25.0) || (rx > -8.0 && rx <= -5.0)) {
		return {
			tone: "warning",
			label: "Marginal",
			detail:
				rx < -25.0
					? "Receive signal is approaching the low-power threshold (-27.0 dBm)."
					: "Receive signal is stronger than ideal (-8.0 dBm).",
		};
	}

	return {
		tone: "destructive",
		label: "Weak / Out of Range",
		detail:
			rx < -27.0
				? "Receive power is below -27.0 dBm. Inspect fiber connectors, bends, or contact your ISP."
				: "Receive power exceeds -5.0 dBm and may saturate the ONT optical receiver.",
	};
}

/**
 * Maps ITU-T G.984 GPON ONU registration state codes (`1..=7`) to human labels.
 */
export function formatGponRegStatus(code: number | null | undefined): string {
	if (code == null || !Number.isInteger(code)) {
		return "—";
	}
	return GPON_REG_STATUS_LABELS[code] ?? `O${code}`;
}

/**
 * Formats optical power in dBm (e.g. `-23.57 dBm`) or `"—"` when unavailable.
 */
export function formatOpticalDbm(value: number | null | undefined): string {
	if (value == null || !Number.isFinite(value)) {
		return "—";
	}
	return `${value.toFixed(2)} dBm`;
}

/**
 * Formats ONT optical transceiver temperature in °C (e.g. `45.2 °C`).
 */
export function formatOpticalTemp(value: number | null | undefined): string {
	if (value == null || !Number.isFinite(value)) {
		return "—";
	}
	return `${value.toFixed(1)} °C`;
}

/**
 * Converts millivolts (`mV`) to volts (`V`, e.g. `3250` -> `"3.25 V"`).
 */
export function formatOpticalVoltage(millivolts: number | null | undefined): string {
	if (millivolts == null || !Number.isFinite(millivolts)) {
		return "—";
	}
	return `${(millivolts / 1000).toFixed(2)} V`;
}

/**
 * Formats laser bias current in milliamperes (e.g. `14.4 mA`).
 */
export function formatOpticalBiasCurrent(value: number | null | undefined): string {
	if (value == null || !Number.isFinite(value)) {
		return "—";
	}
	return `${value.toFixed(1)} mA`;
}

/**
 * Formats GPON ONU identifier as a whole number or `"—"` when unavailable.
 */
export function formatOnuId(onuId: number | null | undefined): string {
	if (onuId == null || !Number.isFinite(onuId)) {
		return "—";
	}
	return String(Math.trunc(onuId));
}

/**
 * Formats PON registration uptime reusing the shared `formatUptime` helper.
 */
export function formatPonUptime(seconds: number | null | undefined): string {
	return formatUptime(seconds);
}

/**
 * Structural equality helper used by memoized `PonOpticalCard` to skip no-op re-renders.
 */
export function arePonOpticalInfoEqual(
	a: PonOpticalInfo | null,
	b: PonOpticalInfo | null,
): boolean {
	if (a === b) return true;
	if (!a || !b) return false;
	return (
		a.rxPowerDbm === b.rxPowerDbm &&
		a.txPowerDbm === b.txPowerDbm &&
		a.temperatureC === b.temperatureC &&
		a.voltageMv === b.voltageMv &&
		a.biasCurrentMa === b.biasCurrentMa &&
		a.losActive === b.losActive &&
		a.onuId === b.onuId &&
		a.regStatusCode === b.regStatusCode &&
		a.ponUptimeSeconds === b.ponUptimeSeconds
	);
}
