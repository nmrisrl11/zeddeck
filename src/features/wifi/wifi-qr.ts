import { useEffect, useState } from "react";
import QRCode from "qrcode";

import { APP_CONFIG } from "@/config/app";
import type { WifiBand, WifiNetwork } from "@/types/router";

const WIFI_QR_ESCAPE_PATTERN = /([\\;,:"])/g;
const OPEN_SECURITY_PATTERN = /^(open|none|nopass)$/i;

export function isOpenWifiSecurity(securityMode: string): boolean {
	return OPEN_SECURITY_PATTERN.test(securityMode.trim());
}

/**
 * Escapes special characters (`\`, `;`, `,`, `:`, `"`) per the ZXing/Wi-Fi QR payload spec.
 */
export function escapeWifiQrField(value: string): string {
	return value.replace(WIFI_QR_ESCAPE_PATTERN, "\\$1");
}

/**
 * Formats a standard offline `WIFI:T:<WPA|nopass>;S:<ssid>;P:<pass>;H:<true|false>;;` payload.
 */
export function buildWifiQrPayload(
	network: Pick<WifiNetwork, "ssid" | "password" | "securityMode" | "hidden">,
): string {
	const ssid = network.ssid.trim();
	const password = network.password ?? "";
	const isOpen = isOpenWifiSecurity(network.securityMode) || password.length === 0;
	const authType = isOpen ? "nopass" : "WPA";
	const encodedPassword = isOpen ? "" : escapeWifiQrField(password);
	const hidden = network.hidden ? "true" : "false";

	return `WIFI:T:${authType};S:${escapeWifiQrField(ssid)};P:${encodedPassword};H:${hidden};;`;
}

export function buildWifiQrFilename(ssid: string, band: WifiBand): string {
	const safeSsid = ssid
		.trim()
		.replace(/[^a-zA-Z0-9_-]+/g, "-")
		.replace(/^-+|-+$/g, "")
		.slice(0, 32);
	const safeBand = band === "5G" ? "5GHz" : "2.4GHz";
	return `${APP_CONFIG.slug}-wifi-${safeSsid || "network"}-${safeBand}.png`;
}

export function useLocalWifiQrDataUrl(
	open: boolean,
	payload: string,
): { dataUrl: string | null; error: string | null } {
	const [qrState, setQrState] = useState<{
		payload: string;
		dataUrl: string | null;
		error: string | null;
	}>({ payload: "", dataUrl: null, error: null });

	useEffect(() => {
		if (!open || payload.length === 0) {
			return;
		}
		let cancelled = false;
		QRCode.toDataURL(payload, {
			width: 512,
			margin: 2,
			errorCorrectionLevel: "M",
			color: { dark: "#090B0E", light: "#FFFFFF" },
		})
			.then((dataUrl) => {
				if (!cancelled) {
					setQrState({ payload, dataUrl, error: null });
				}
			})
			.catch(() => {
				if (!cancelled) {
					setQrState({
						payload,
						dataUrl: null,
						error: "Unable to generate a local QR code for this network.",
					});
				}
			});
		return () => {
			cancelled = true;
		};
	}, [open, payload]);

	if (qrState.payload !== payload) {
		return { dataUrl: null, error: null };
	}

	return { dataUrl: qrState.dataUrl, error: qrState.error };
}
