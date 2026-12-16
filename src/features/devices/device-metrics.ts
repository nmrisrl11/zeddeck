import { formatSignalStrength, getDeviceInterfaceMeta } from "@/lib/device-display";
import { formatCount, formatUptime } from "@/lib/formatters";
import type { ConnectedDevice } from "@/types/router";

const BYTE_UNITS = ["B", "KB", "MB", "GB", "TB"] as const;

export interface DeviceDetailField {
	readonly label: string;
	readonly value: string;
	readonly copyKey?: string;
	readonly mono?: boolean;
	readonly fullWidth?: boolean;
}

/**
 * Formats a cumulative byte counter for compact device telemetry readouts
 * (e.g. `420.0 MB`, `1.4 GB`, `0 B`).
 */
export function formatDeviceBytes(bytes: number | null | undefined): string | null {
	if (bytes == null || !Number.isFinite(bytes) || bytes < 0) {
		return null;
	}
	if (bytes === 0) {
		return "0 B";
	}
	const exp = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), BYTE_UNITS.length - 1);
	const val = bytes / 1024 ** exp;
	return exp === 0
		? `${Math.round(val)} B`
		: `${val >= 100 ? val.toFixed(0) : val.toFixed(1)} ${BYTE_UNITS[exp]}`;
}

/**
 * Formats a packet counter using locale thousands separators (e.g. `310,000 pkts`).
 */
export function formatDevicePackets(packets: number | null | undefined): string | null {
	if (packets == null || !Number.isFinite(packets) || packets < 0) {
		return null;
	}
	return `${formatCount(packets)} pkts`;
}

/**
 * Formats a link rate in Mbps (e.g. `866 Mbps`, `1 Gbps`).
 */
export function formatLinkRateMbps(rateMbps: number | null | undefined): string | null {
	if (rateMbps == null || !Number.isFinite(rateMbps) || rateMbps <= 0) {
		return null;
	}
	if (rateMbps >= 1000 && rateMbps % 1000 === 0) {
		return `${rateMbps / 1000} Gbps`;
	}
	return `${formatCount(rateMbps)} Mbps`;
}

/**
 * Builds the Identity & Addressing field list for the device inspection dialog.
 */
export function buildDeviceIdentityFields(
	device: ConnectedDevice,
	nickname: string | undefined,
): DeviceDetailField[] {
	const interfaceMeta = getDeviceInterfaceMeta(device.interface);
	const attachment = device.interface === "lan" ? device.lanPort?.trim() : device.ssidName?.trim();
	const interfaceSummary = attachment
		? `${interfaceMeta.longLabel} · ${attachment}`
		: interfaceMeta.longLabel;

	const fields: DeviceDetailField[] = [
		{ label: "Nickname", value: nickname || "Not set", mono: false },
		{ label: "Hostname", value: device.hostname.trim() || "—" },
		{ label: "Interface", value: interfaceSummary, mono: false, fullWidth: true },
		{
			label: "IPv4 Address",
			value: device.ipAddress || "—",
			copyKey: device.ipAddress ? "ipv4" : undefined,
		},
		{
			label: "MAC Address",
			value: device.macAddress || "—",
			copyKey: device.macAddress ? "mac" : undefined,
		},
	];

	if (device.ipv6Address?.trim()) {
		fields.push({
			label: "IPv6 Address",
			value: device.ipv6Address.trim(),
			copyKey: "ipv6",
			fullWidth: true,
		});
	}

	return fields;
}

/**
 * Builds the Link & Radio Telemetry field list for the device inspection dialog.
 */
export function buildDeviceLinkFields(device: ConnectedDevice): DeviceDetailField[] {
	const fields: DeviceDetailField[] = [];
	const signal = formatSignalStrength(device.signalStrength);
	if (signal) {
		fields.push({ label: "Signal (RSSI)", value: `${signal.text} (${signal.label})` });
	}
	if (device.snr != null && Number.isFinite(device.snr)) {
		fields.push({ label: "SNR", value: `${Math.round(device.snr)} dB` });
	}
	if (device.noise != null && Number.isFinite(device.noise)) {
		fields.push({ label: "Noise Floor", value: `${Math.round(device.noise)} dBm` });
	}

	const standardParts = [
		device.currentMode?.trim(),
		device.channelWidth?.trim(),
		device.mcs != null && Number.isFinite(device.mcs) ? `MCS ${Math.round(device.mcs)}` : null,
	].filter(Boolean);
	if (standardParts.length > 0) {
		fields.push({ label: "Wi-Fi Standard", value: standardParts.join(" · ") });
	}

	const txRate = formatLinkRateMbps(device.txRateMbps);
	const rxRate = formatLinkRateMbps(device.rxRateMbps);
	if (txRate || rxRate) {
		fields.push({
			label: "TX / RX Link Rate",
			value: `${txRate ?? "—"} ↑ / ${rxRate ?? "—"} ↓`,
		});
	}
	if (device.connectTime?.trim()) {
		fields.push({ label: "Connected Time", value: device.connectTime.trim() });
	}
	if (device.linkTimeSeconds != null && Number.isFinite(device.linkTimeSeconds)) {
		fields.push({ label: "Link Uptime", value: formatUptime(device.linkTimeSeconds) });
	}

	return fields;
}

/**
 * Builds the Cumulative Traffic field list for the device inspection dialog.
 */
export function buildDeviceTrafficFields(device: ConnectedDevice): DeviceDetailField[] {
	const fields: DeviceDetailField[] = [];
	const rxBytes = formatDeviceBytes(device.rxBytes);
	const rxPackets = formatDevicePackets(device.rxPackets);
	if (rxBytes || rxPackets) {
		fields.push({
			label: "Received (RX)",
			value: [rxBytes, rxPackets ? `(${rxPackets})` : null].filter(Boolean).join(" "),
		});
	}

	const txBytes = formatDeviceBytes(device.txBytes);
	const txPackets = formatDevicePackets(device.txPackets);
	if (txBytes || txPackets) {
		fields.push({
			label: "Transmitted (TX)",
			value: [txBytes, txPackets ? `(${txPackets})` : null].filter(Boolean).join(" "),
		});
	}

	return fields;
}

/**
 * Formats a local calendar date stamp (`YYYY-MM-DD`) for deterministic export filenames.
 */
export function formatLocalDateStamp(now: Date = new Date()): string {
	const year = now.getFullYear();
	const month = String(now.getMonth() + 1).padStart(2, "0");
	const day = String(now.getDate()).padStart(2, "0");
	return `${year}-${month}-${day}`;
}

/**
 * Triggers a local browser Blob file download without any external network activity.
 */
export function downloadLocalTextFile(filename: string, content: string, mimeType: string): void {
	if (typeof document === "undefined" || typeof URL === "undefined") {
		return;
	}
	const blob = new Blob([content], { type: mimeType });
	const objectUrl = URL.createObjectURL(blob);
	const link = document.createElement("a");
	link.href = objectUrl;
	link.download = filename;
	link.rel = "noopener noreferrer";
	link.style.display = "none";
	document.body.appendChild(link);
	link.click();
	link.remove();
	window.setTimeout(() => {
		URL.revokeObjectURL(objectUrl);
	}, 0);
}
