import { describe, expect, it } from "vitest";

import {
	arePonOpticalInfoEqual,
	classifyPonSignalHealth,
	formatGponRegStatus,
	formatOnuId,
	formatOpticalBiasCurrent,
	formatOpticalDbm,
	formatOpticalTemp,
	formatOpticalVoltage,
	formatPonUptime,
} from "@/features/overview/pon-optical-helpers";
import type { PonOpticalInfo } from "@/types/router";

const sampleOptical: PonOpticalInfo = {
	rxPowerDbm: -23.57,
	txPowerDbm: 2.15,
	temperatureC: 45.2,
	voltageMv: 3250,
	biasCurrentMa: 14.4,
	losActive: false,
	onuId: 12,
	regStatusCode: 5,
	ponUptimeSeconds: 345_600,
};

describe("pon-optical-helpers", () => {
	it("classifies optical health across LOS, optimal, marginal, out-of-range, and unavailable thresholds", () => {
		// LOS always takes precedence even if rxPowerDbm looks normal
		expect(classifyPonSignalHealth({ losActive: true, rxPowerDbm: -19.5 })).toMatchObject({
			tone: "destructive",
			label: "Loss of Signal (LOS)",
		});

		// Optimal: -25.0 <= rx <= -8.0
		for (const rx of [-25.0, -21.42, -8.0]) {
			expect(classifyPonSignalHealth({ losActive: false, rxPowerDbm: rx })).toMatchObject({
				tone: "online",
				label: "Optimal",
			});
		}

		// Marginal: -27.0 <= rx < -25.0 or -8.0 < rx <= -5.0
		for (const rx of [-27.0, -25.01, -7.99, -5.0]) {
			expect(classifyPonSignalHealth({ losActive: false, rxPowerDbm: rx })).toMatchObject({
				tone: "warning",
				label: "Marginal",
			});
		}

		// Weak / Out of Range: rx < -27.0 or rx > -5.0
		for (const rx of [-27.01, -35.0, -4.99, 0.5]) {
			expect(classifyPonSignalHealth({ losActive: false, rxPowerDbm: rx })).toMatchObject({
				tone: "destructive",
				label: "Weak / Out of Range",
			});
		}

		// Unavailable: null / missing / NaN
		expect(classifyPonSignalHealth({ losActive: false, rxPowerDbm: null })).toMatchObject({
			tone: "neutral",
			label: "Unavailable",
		});
		expect(classifyPonSignalHealth(null)).toMatchObject({
			tone: "neutral",
			label: "Unavailable",
		});
	});

	it("formats ITU-T G.984 GPON registration state codes accurately", () => {
		expect(formatGponRegStatus(1)).toBe("O1 Initial");
		expect(formatGponRegStatus(2)).toBe("O2 Standby");
		expect(formatGponRegStatus(3)).toBe("O3 Serial Number");
		expect(formatGponRegStatus(4)).toBe("O4 Ranging");
		expect(formatGponRegStatus(5)).toBe("O5 Operation");
		expect(formatGponRegStatus(6)).toBe("O6 POPUP");
		expect(formatGponRegStatus(7)).toBe("O7 Emergency Stop");
		expect(formatGponRegStatus(8)).toBe("O8");
		expect(formatGponRegStatus(null)).toBe("—");
		expect(formatGponRegStatus(undefined)).toBe("—");
	});

	it("formats optical dBm, temperature, mV-to-V voltage, bias current, ONU ID, and uptime", () => {
		expect(formatOpticalDbm(-23.57)).toBe("-23.57 dBm");
		expect(formatOpticalDbm(2.1)).toBe("2.10 dBm");
		expect(formatOpticalDbm(null)).toBe("—");

		expect(formatOpticalTemp(45.24)).toBe("45.2 °C");
		expect(formatOpticalTemp(null)).toBe("—");

		expect(formatOpticalVoltage(3250)).toBe("3.25 V");
		expect(formatOpticalVoltage(3300)).toBe("3.30 V");
		expect(formatOpticalVoltage(null)).toBe("—");

		expect(formatOpticalBiasCurrent(14.4)).toBe("14.4 mA");
		expect(formatOpticalBiasCurrent(null)).toBe("—");

		expect(formatOnuId(12)).toBe("12");
		expect(formatOnuId(null)).toBe("—");

		expect(formatPonUptime(345_600)).toBe("4d 0h 0m");
		expect(formatPonUptime(null)).toBe("—");
	});

	it("compares PonOpticalInfo snapshots structurally", () => {
		expect(arePonOpticalInfoEqual(null, null)).toBe(true);
		expect(arePonOpticalInfoEqual(sampleOptical, null)).toBe(false);
		expect(arePonOpticalInfoEqual(sampleOptical, { ...sampleOptical })).toBe(true);
		expect(arePonOpticalInfoEqual(sampleOptical, { ...sampleOptical, rxPowerDbm: -24.0 })).toBe(
			false,
		);
		expect(arePonOpticalInfoEqual(sampleOptical, { ...sampleOptical, losActive: true })).toBe(
			false,
		);
	});
});
