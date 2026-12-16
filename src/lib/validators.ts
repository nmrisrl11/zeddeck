import type {
	AdminPasswordPayload,
	ParentalControlPayload,
	WifiUpdatePayload,
	WlanMacFilterRulePayload,
} from "@/types/router";

export type ValidationResult<T = string> =
	| { valid: true; value: T }
	| { valid: false; error: string };

const IPV4_PATTERN = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;
const HEX_OCTET_PATTERN = /^[0-9a-fA-F]{2}$/;
const CLOCK_DIGITS_PATTERN = /^\d{1,2}$/;
const CONTROL_CHAR_PATTERN = /\p{Cc}/u;
const PARENTAL_DAYS_MASK_MAX = 0b0111_1111;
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

function isAsciiDigit(byte: number): boolean {
	return byte >= 0x30 && byte <= 0x39;
}

function isAsciiLowercase(byte: number): boolean {
	return byte >= 0x61 && byte <= 0x7a;
}

function isAsciiUppercase(byte: number): boolean {
	return byte >= 0x41 && byte <= 0x5a;
}

function isAsciiPunctuation(byte: number): boolean {
	return (
		(byte >= 0x21 && byte <= 0x2f) ||
		(byte >= 0x3a && byte <= 0x40) ||
		(byte >= 0x5b && byte <= 0x60) ||
		(byte >= 0x7b && byte <= 0x7e)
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

/**
 * Validates and normalizes an Ethernet/Wi-Fi MAC address to uppercase colon-separated
 * form (`AA:BB:CC:DD:EE:FF`). Accepts `:` or `-` separators and rejects zero/broadcast MACs.
 *
 * Mirrors `src-tauri/src/security.rs::validate_mac_address`.
 */
export function validateMacAddress(input: string): ValidationResult<string> {
	const trimmed = input.trim();
	if (trimmed.length === 0) {
		return { valid: false, error: "MAC address cannot be empty." };
	}

	const hasColon = trimmed.includes(":");
	const hasDash = trimmed.includes("-");
	let separator: ":" | "-";
	if (hasColon && !hasDash) {
		separator = ":";
	} else if (hasDash && !hasColon) {
		separator = "-";
	} else {
		return {
			valid: false,
			error: "Enter a valid MAC address (e.g. AA:BB:CC:DD:EE:FF).",
		};
	}

	const parts = trimmed.split(separator);
	if (parts.length !== 6 || !parts.every((part) => HEX_OCTET_PATTERN.test(part))) {
		return {
			valid: false,
			error: "Enter a valid MAC address (e.g. AA:BB:CC:DD:EE:FF).",
		};
	}

	const normalized = parts.map((part) => part.toUpperCase()).join(":");
	if (normalized === "00:00:00:00:00:00" || normalized === "FF:FF:FF:FF:FF:FF") {
		return {
			valid: false,
			error: "All-zero and broadcast MAC addresses cannot be used in access control rules.",
		};
	}

	return { valid: true, value: normalized };
}

interface ParsedClockTime {
	hour: number;
	minute: number;
	canonical: string;
}

function parseClockTime(value: string): ValidationResult<ParsedClockTime> {
	const trimmed = value.trim();
	const colonIndex = trimmed.indexOf(":");
	if (colonIndex === -1) {
		return {
			valid: false,
			error: "Time must use 24-hour HH:MM format (e.g. 00:00).",
		};
	}

	const hourStr = trimmed.slice(0, colonIndex);
	const minStr = trimmed.slice(colonIndex + 1);
	if (!CLOCK_DIGITS_PATTERN.test(hourStr) || !CLOCK_DIGITS_PATTERN.test(minStr)) {
		return {
			valid: false,
			error: "Time must use 24-hour HH:MM format (e.g. 00:00).",
		};
	}

	const hour = Number(hourStr);
	const minute = Number(minStr);
	if (hour > 23 || minute > 59) {
		return {
			valid: false,
			error: "Time must be between 00:00 and 23:59.",
		};
	}

	return {
		valid: true,
		value: {
			hour,
			minute,
			canonical: `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`,
		},
	};
}

/**
 * Validates and normalizes a `ParentalControlPayload` before sending to the router.
 *
 * Mirrors `src-tauri/src/security.rs::validate_parental_control_payload`.
 */
export function validateParentalControlPayload(
	payload: ParentalControlPayload,
): ValidationResult<ParentalControlPayload> {
	let id: string | null = null;
	if (payload.id !== null) {
		const trimmedId = payload.id.trim();
		if (trimmedId.length === 0) {
			return {
				valid: false,
				error: "Rule identifier cannot be empty when updating an existing rule.",
			};
		}
		id = trimmedId;
	}

	const name = payload.name.trim();
	if (name.length === 0) {
		return { valid: false, error: "Rule name cannot be empty." };
	}

	if (utf8Encoder.encode(name).byteLength > 32) {
		return { valid: false, error: "Rule name must be 32 bytes or fewer." };
	}

	if (CONTROL_CHAR_PATTERN.test(name)) {
		return {
			valid: false,
			error: "Rule name cannot contain control characters.",
		};
	}

	const macResult = validateMacAddress(payload.macAddress);
	if (!macResult.valid) {
		return macResult;
	}

	if (
		!Number.isInteger(payload.daysMask) ||
		payload.daysMask < 1 ||
		payload.daysMask > PARENTAL_DAYS_MASK_MAX
	) {
		return {
			valid: false,
			error: "Select at least one day of the week for the rule schedule.",
		};
	}

	const startResult = parseClockTime(payload.startTime);
	if (!startResult.valid) {
		return startResult;
	}

	const endResult = parseClockTime(payload.endTime);
	if (!endResult.valid) {
		return endResult;
	}

	const startMinutes = startResult.value.hour * 60 + startResult.value.minute;
	const endMinutes = endResult.value.hour * 60 + endResult.value.minute;
	if (startMinutes >= endMinutes) {
		return {
			valid: false,
			error: "End time must be later than start time.",
		};
	}

	return {
		valid: true,
		value: {
			id,
			name,
			macAddress: macResult.value,
			enabled: payload.enabled,
			daysMask: payload.daysMask,
			startTime: startResult.value.canonical,
			endTime: endResult.value.canonical,
		},
	};
}

/**
 * Validates and normalizes a `WlanMacFilterRulePayload` before sending to the router.
 *
 * Mirrors `src-tauri/src/security.rs::validate_wlan_mac_filter_rule`.
 */
export function validateWlanMacFilterRule(
	payload: WlanMacFilterRulePayload,
): ValidationResult<WlanMacFilterRulePayload> {
	let id: string | null = null;
	if (payload.id !== null) {
		const trimmedId = payload.id.trim();
		if (trimmedId.length === 0 || trimmedId === "-1") {
			return {
				valid: false,
				error: "MAC filter rule identifier cannot be empty when updating an existing rule.",
			};
		}
		id = trimmedId;
	}

	const name = payload.name.trim();
	if (name.length === 0) {
		return { valid: false, error: "Rule name cannot be empty." };
	}

	if (utf8Encoder.encode(name).byteLength > 32) {
		return { valid: false, error: "Rule name must be 32 bytes or fewer." };
	}

	if (CONTROL_CHAR_PATTERN.test(name)) {
		return {
			valid: false,
			error: "Rule name cannot contain control characters.",
		};
	}

	const ssidId = payload.ssidId.trim();
	if (ssidId.length === 0 || CONTROL_CHAR_PATTERN.test(ssidId)) {
		return {
			valid: false,
			error: "Select a valid Wi-Fi SSID for the MAC filter rule.",
		};
	}

	const macResult = validateMacAddress(payload.macAddress);
	if (!macResult.valid) {
		return macResult;
	}

	return {
		valid: true,
		value: {
			id,
			name,
			ssidId,
			macAddress: macResult.value,
		},
	};
}

/**
 * Validates a router admin password change payload against ZTE F670L firmware rules
 * (printable ASCII `8..=63` chars; either >= 15 chars or at least 3 of 4 categories:
 * uppercase, lowercase, digits, ASCII special symbols; new != current).
 *
 * Security invariant: Never echoes either password in error messages.
 * Mirrors `src-tauri/src/security.rs::validate_admin_password_change`.
 */
export function validateAdminPasswordChange(
	payload: AdminPasswordPayload,
): ValidationResult<AdminPasswordPayload> {
	if (payload.currentPassword.length === 0) {
		return { valid: false, error: "Current password cannot be empty." };
	}

	const newBytes = utf8Encoder.encode(payload.newPassword);
	if (newBytes.byteLength < 8 || newBytes.byteLength > 63) {
		return {
			valid: false,
			error: "New password must be between 8 and 63 characters.",
		};
	}

	for (const byte of newBytes) {
		if (byte < 0x20 || byte > 0x7e) {
			return {
				valid: false,
				error: "New password must use printable ASCII characters only.",
			};
		}
	}

	if (payload.newPassword === payload.currentPassword) {
		return {
			valid: false,
			error: "New password must be different from the current password.",
		};
	}

	if (newBytes.byteLength < 15) {
		let hasDigit = false;
		let hasLower = false;
		let hasUpper = false;
		let hasPunct = false;

		for (const byte of newBytes) {
			if (isAsciiDigit(byte)) {
				hasDigit = true;
			} else if (isAsciiLowercase(byte)) {
				hasLower = true;
			} else if (isAsciiUppercase(byte)) {
				hasUpper = true;
			} else if (isAsciiPunctuation(byte)) {
				hasPunct = true;
			}
		}

		const categories = Number(hasDigit) + Number(hasLower) + Number(hasUpper) + Number(hasPunct);
		if (categories < 3) {
			return {
				valid: false,
				error:
					"New password must be at least 15 characters or include 3 of: uppercase, lowercase, digits, and special symbols.",
			};
		}
	}

	return {
		valid: true,
		value: {
			currentPassword: payload.currentPassword,
			newPassword: payload.newPassword,
		},
	};
}
