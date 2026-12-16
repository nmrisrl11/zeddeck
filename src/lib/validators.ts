import type { WifiUpdatePayload } from "@/types/router";

export type ValidationResult<T = string> =
	| { valid: true; value: T }
	| { valid: false; error: string };

const IPV4_PATTERN = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;
const CONTROL_CHAR_PATTERN = /\p{Cc}/u;
const utf8Encoder = new TextEncoder();

function parseIpv4Octets(hostname: string): readonly [number, number, number, number] | null {
	const match = IPV4_PATTERN.exec(hostname);
	if (!match) {
		return null;
	}

	const a = Number(match[1]);
	const b = Number(match[2]);
	const c = Number(match[3]);
	const d = Number(match[4]);

	if (a > 255 || b > 255 || c > 255 || d > 255) {
		return null;
	}

	return [a, b, c, d];
}

function isAllowedLanIpv4(a: number, b: number, c: number, d: number): boolean {
	return (
		(a === 192 && b === 168) ||
		a === 10 ||
		(a === 172 && b >= 16 && b <= 31) ||
		(a === 127 && b === 0 && c === 0 && d === 1)
	);
}

/**
 * Validates that a gateway URL targets an RFC1918 private LAN IPv4 address
 * (`192.168.0.0/16`, `10.0.0.0/8`, `172.16.0.0/12`) or `127.0.0.1`, using
 * `http://` or `https://` with no credentials, path, query, or fragment.
 *
 * Mirrors `src-tauri/src/security.rs::validate_gateway_url`.
 */
export function validateGatewayUrl(input: string): ValidationResult<string> {
	const trimmed = input.trim().replace(/\/+$/, "");
	if (trimmed.length === 0) {
		return { valid: false, error: "Gateway URL cannot be empty." };
	}

	let url: URL;
	try {
		url = new URL(trimmed);
	} catch {
		return {
			valid: false,
			error: "Enter a valid HTTP or HTTPS LAN IP address (e.g. https://192.168.1.1).",
		};
	}

	if (url.protocol !== "http:" && url.protocol !== "https:") {
		return {
			valid: false,
			error: "Only http:// and https:// gateway URLs are supported.",
		};
	}

	if (url.username.length > 0 || url.password.length > 0) {
		return {
			valid: false,
			error: "Gateway URL must not contain embedded credentials.",
		};
	}

	if (
		url.search.length > 0 ||
		url.hash.length > 0 ||
		trimmed.includes("?") ||
		trimmed.includes("#")
	) {
		return {
			valid: false,
			error: "Gateway URL must not contain query parameters or fragments.",
		};
	}

	if (url.pathname !== "" && url.pathname !== "/") {
		return {
			valid: false,
			error: "Gateway URL must point to the router root without a path.",
		};
	}

	const octets = parseIpv4Octets(url.hostname);
	if (!octets) {
		return {
			valid: false,
			error:
				"Gateway host must be a direct private IPv4 address; hostnames and IPv6 are not allowed.",
		};
	}

	if (!isAllowedLanIpv4(octets[0], octets[1], octets[2], octets[3])) {
		return {
			valid: false,
			error:
				"Only private RFC1918 LAN IPv4 addresses (192.168.x.x, 10.x.x.x, 172.16-31.x.x) or 127.0.0.1 are allowed.",
		};
	}

	return { valid: true, value: url.origin };
}

/**
 * Validates a Wi-Fi SSID (1–32 UTF-8 bytes after trimming, no control characters).
 *
 * Mirrors `src-tauri/src/security.rs::validate_ssid`.
 */
export function validateSsid(input: string): ValidationResult<string> {
	const trimmed = input.trim();
	if (trimmed.length === 0) {
		return { valid: false, error: "Wi-Fi network name (SSID) cannot be empty." };
	}

	const byteLength = utf8Encoder.encode(trimmed).byteLength;
	if (byteLength > 32) {
		return { valid: false, error: "Wi-Fi network name (SSID) must be 32 bytes or fewer." };
	}

	if (CONTROL_CHAR_PATTERN.test(trimmed)) {
		return {
			valid: false,
			error: "Wi-Fi network name (SSID) cannot contain control characters.",
		};
	}

	return { valid: true, value: trimmed };
}

/**
 * Validates a WPA2/WPA3 passphrase (8–63 printable ASCII bytes `0x20..=0x7E`).
 *
 * Mirrors `src-tauri/src/security.rs::validate_wpa_passphrase`.
 */
export function validateWpaPassphrase(input: string): ValidationResult<string> {
	const bytes = utf8Encoder.encode(input);
	if (bytes.byteLength < 8 || bytes.byteLength > 63) {
		return {
			valid: false,
			error: "Wi-Fi password must be between 8 and 63 characters.",
		};
	}

	for (const byte of bytes) {
		if (byte < 0x20 || byte > 0x7e) {
			return {
				valid: false,
				error: "Wi-Fi password must use printable ASCII characters only.",
			};
		}
	}

	return { valid: true, value: input };
}

/**
 * Validates and normalizes a `WifiUpdatePayload` before sending to the router.
 *
 * Mirrors `src-tauri/src/security.rs::validate_wifi_update`.
 */
export function validateWifiUpdate(
	payload: WifiUpdatePayload,
): ValidationResult<WifiUpdatePayload> {
	const id = payload.id.trim();
	if (id.length === 0) {
		return { valid: false, error: "Wi-Fi network identifier cannot be empty." };
	}

	const ssidResult = validateSsid(payload.ssid);
	if (!ssidResult.valid) {
		return ssidResult;
	}

	const passwordResult = validateWpaPassphrase(payload.password);
	if (!passwordResult.valid) {
		return passwordResult;
	}

	return {
		valid: true,
		value: {
			id,
			ssid: ssidResult.value,
			password: passwordResult.value,
			enabled: payload.enabled,
			hidden: payload.hidden,
		},
	};
}
