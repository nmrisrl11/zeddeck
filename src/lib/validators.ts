import { APP_CONFIG } from "@/config/app";
import type {
	AdminPasswordPayload,
	ParentalControlPayload,
	WifiUpdatePayload,
	WlanMacFilterRulePayload,
} from "@/types/router";

export type ValidationResult<T = string> =
	| { valid: true; value: T }
	| { valid: false; error: string };

export interface AdminPasswordChecks {
	length: number;
	byteLength: number;
	hasMinLength: boolean;
	hasMaxLength: boolean;
	isPrintableAscii: boolean;
	categoryCount: number;
	isLongPassphrase: boolean;
	meetsComplexity: boolean;
	differsFromCurrent: boolean;
	matchesConfirmation: boolean;
}

export const MAX_GATEWAY_URL_LENGTH = 64;
export const MAX_USERNAME_LENGTH = 64;
export const MAX_LOGIN_PASSWORD_LENGTH = 128;
export const MAX_SSID_BYTES = 32;
export const MAX_RULE_NAME_BYTES = 32;
export const MIN_WPA_PASSPHRASE_LENGTH = 8;
export const MAX_WPA_PASSPHRASE_LENGTH = 63;
export const MIN_ADMIN_PASSWORD_LENGTH = 8;
export const MAX_ADMIN_PASSWORD_LENGTH = 63;
export const ADMIN_PASSWORD_LONG_THRESHOLD = 15;
export const MAX_MAC_HEX_LENGTH = 12;
export const MAX_MAC_FORMATTED_LENGTH = 17;
export const MAX_DEVICE_NICKNAME_LENGTH = 32;

const IPV4_PATTERN = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;
const BARE_IPV4_PORT_PATTERN = /^(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})(?::(\d{1,5}))?$/;
const URL_SCHEME_PATTERN = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//;
const HEX_OCTET_PATTERN = /^[0-9a-fA-F]{2}$/;
const HEX_PARTIAL_OCTET_PATTERN = /^[0-9a-fA-F]{1,2}$/;
const MAC_ALLOWED_CHARS_PATTERN = /^[0-9a-fA-F:-]+$/;
const NON_HEX_GLOBAL = /[^0-9a-fA-F]/g;
const CLOCK_DIGITS_PATTERN = /^\d{1,2}$/;
const CONTROL_CHAR_PATTERN = /\p{Cc}/u;
const CONTROL_CHARS_GLOBAL = /\p{Cc}+/gu;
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
 * Removes Unicode control characters (`\p{Cc}`) from user input while preserving
 * regular printable characters and spaces.
 */
export function stripControlChars(value: string): string {
	return value.replace(CONTROL_CHARS_GLOBAL, "");
}

/**
 * Returns the UTF-8 encoded byte length of a string.
 */
export function getUtf8ByteLength(value: string): number {
	return utf8Encoder.encode(value).byteLength;
}

/**
 * Clamps a string on Unicode code-point boundaries so its UTF-8 encoding never
 * exceeds `maxBytes`. Preserves leading/trailing spaces for live input editing.
 */
export function clampUtf8Bytes(value: string, maxBytes: number): string {
	if (maxBytes <= 0) {
		return "";
	}

	let result = "";
	let totalBytes = 0;

	for (const char of value) {
		const charBytes = utf8Encoder.encode(char).byteLength;
		if (totalBytes + charBytes > maxBytes) {
			break;
		}
		result += char;
		totalBytes += charBytes;
	}

	return result;
}

/**
 * Returns `true` when `value` contains any byte outside printable ASCII (`0x20..=0x7E`),
 * including control characters and non-ASCII Unicode characters.
 */
export function hasNonPrintableAscii(value: string): boolean {
	const bytes = utf8Encoder.encode(value);
	for (const byte of bytes) {
		if (byte < 0x20 || byte > 0x7e) {
			return true;
		}
	}
	return false;
}

/**
 * Counts hexadecimal digits (`0-9`, `A-F`) present in a MAC address input string.
 */
export function countMacHexChars(value: string): number {
	return value.replace(NON_HEX_GLOBAL, "").length;
}

/**
 * Auto-formats raw MAC address input into uppercase colon-separated pairs
 * (`AA:BB:CC:DD:EE:FF`, max 12 hex digits / 17 chars).
 *
 * Backspace-friendly: never appends a trailing colon after an even pair;
 * inserts `:` only when a subsequent hex digit is present.
 */
export function formatMacAddressInput(raw: string): string {
	const hex = raw.replace(NON_HEX_GLOBAL, "").toUpperCase().slice(0, MAX_MAC_HEX_LENGTH);
	if (hex.length === 0) {
		return "";
	}
	const pairs = hex.match(/.{1,2}/g);
	return pairs ? pairs.join(":") : hex;
}

/**
 * Trims surrounding whitespace and trailing slashes from a gateway input.
 * When given a bare private RFC1918 IPv4 (or `127.0.0.1`) with optional port and
 * no scheme (e.g. `192.168.1.1`), prefixes `https://`.
 */
export function normalizeGatewayUrlInput(raw: string): string {
	const trimmed = raw.trim().replace(/\/+$/, "");
	if (trimmed.length === 0 || URL_SCHEME_PATTERN.test(trimmed)) {
		return trimmed;
	}

	const bareMatch = BARE_IPV4_PORT_PATTERN.exec(trimmed);
	if (!bareMatch) {
		return trimmed;
	}

	const host = bareMatch[1];
	const portStr = bareMatch[2];
	const octets = parseIpv4Octets(host);
	if (!octets || !isAllowedLanIpv4(octets[0], octets[1], octets[2], octets[3])) {
		return trimmed;
	}

	if (portStr !== undefined) {
		const port = Number(portStr);
		if (!Number.isInteger(port) || port < 1 || port > 65535) {
			return trimmed;
		}
	}

	return `https://${trimmed}`;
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
			error: `Enter a valid HTTP or HTTPS LAN IP address (e.g. ${APP_CONFIG.defaults.gatewayUrl}).`,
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
 * Validates a router login username (`1–64` characters after trimming, no control characters).
 */
export function validateUsername(input: string): ValidationResult<string> {
	const trimmed = input.trim();
	if (trimmed.length === 0) {
		return { valid: false, error: "Username is required." };
	}

	if (CONTROL_CHAR_PATTERN.test(trimmed)) {
		return { valid: false, error: "Username cannot contain control characters." };
	}

	if (trimmed.length > MAX_USERNAME_LENGTH) {
		return {
			valid: false,
			error: `Username must be ${MAX_USERNAME_LENGTH} characters or fewer.`,
		};
	}

	return { valid: true, value: trimmed };
}

/**
 * Validates a local device nickname (`0–32` characters after trimming, no control characters).
 * Empty string is valid and clears any saved nickname.
 */
export function validateDeviceNickname(input: string): ValidationResult<string> {
	if (CONTROL_CHAR_PATTERN.test(input)) {
		return { valid: false, error: "Nickname cannot contain control characters." };
	}

	const trimmed = input.trim();
	if (trimmed.length > MAX_DEVICE_NICKNAME_LENGTH) {
		return {
			valid: false,
			error: `Nickname must be ${MAX_DEVICE_NICKNAME_LENGTH} characters or fewer.`,
		};
	}

	return { valid: true, value: trimmed };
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

	if (CONTROL_CHAR_PATTERN.test(trimmed)) {
		return {
			valid: false,
			error: "Wi-Fi network name (SSID) cannot contain control characters.",
		};
	}

	const byteLength = getUtf8ByteLength(trimmed);
	if (byteLength > MAX_SSID_BYTES) {
		return {
			valid: false,
			error: `Wi-Fi network name (SSID) must be ${MAX_SSID_BYTES} bytes or fewer.`,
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
	if (input.length === 0) {
		return {
			valid: false,
			error: "Wi-Fi password must be between 8 and 63 characters.",
		};
	}

	if (hasNonPrintableAscii(input)) {
		return {
			valid: false,
			error: "Wi-Fi password must use printable ASCII characters only.",
		};
	}

	const byteLength = getUtf8ByteLength(input);
	if (byteLength < MIN_WPA_PASSPHRASE_LENGTH) {
		return {
			valid: false,
			error: `Wi-Fi password must be at least ${MIN_WPA_PASSPHRASE_LENGTH} characters (${byteLength} of ${MIN_WPA_PASSPHRASE_LENGTH}).`,
		};
	}

	if (byteLength > MAX_WPA_PASSPHRASE_LENGTH) {
		return {
			valid: false,
			error: `Wi-Fi password must be ${MAX_WPA_PASSPHRASE_LENGTH} characters or fewer.`,
		};
	}

	return { valid: true, value: input };
}

/**
 * Alias for `validateWpaPassphrase` for Wi-Fi password form validation.
 */
export const validateWifiPassword = validateWpaPassphrase;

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
 * Validates a rule name (`1–32` UTF-8 bytes after trimming, no control characters).
 *
 * Shared by Wi-Fi MAC Filter rules and Scheduled Blocking rules.
 */
export function validateRuleName(input: string): ValidationResult<string> {
	const trimmed = input.trim();
	if (trimmed.length === 0) {
		return { valid: false, error: "Rule name cannot be empty." };
	}

	if (CONTROL_CHAR_PATTERN.test(trimmed)) {
		return {
			valid: false,
			error: "Rule name cannot contain control characters.",
		};
	}

	if (getUtf8ByteLength(trimmed) > MAX_RULE_NAME_BYTES) {
		return { valid: false, error: `Rule name must be ${MAX_RULE_NAME_BYTES} bytes or fewer.` };
	}

	return { valid: true, value: trimmed };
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

	if (!MAC_ALLOWED_CHARS_PATTERN.test(trimmed)) {
		return {
			valid: false,
			error: "MAC address can only contain hex digits (0–9, A–F) separated by colons.",
		};
	}

	const hasColon = trimmed.includes(":");
	const hasDash = trimmed.includes("-");
	const hexCount = countMacHexChars(trimmed);

	if (hasColon && hasDash) {
		return {
			valid: false,
			error: "Use a single separator (: or -) in the MAC address (e.g. AA:BB:CC:DD:EE:FF).",
		};
	}

	if (!hasColon && !hasDash) {
		if (hexCount < MAX_MAC_HEX_LENGTH) {
			return {
				valid: false,
				error: `MAC address is incomplete (${hexCount} of ${MAX_MAC_HEX_LENGTH} hex digits).`,
			};
		}
		return {
			valid: false,
			error: "Enter a valid MAC address (e.g. AA:BB:CC:DD:EE:FF).",
		};
	}

	const separator: ":" | "-" = hasColon ? ":" : "-";
	const parts = trimmed.split(separator);

	if (
		parts.length <= 6 &&
		hexCount < MAX_MAC_HEX_LENGTH &&
		parts.every((part) => part.length === 0 || HEX_PARTIAL_OCTET_PATTERN.test(part))
	) {
		return {
			valid: false,
			error: `MAC address is incomplete (${hexCount} of ${MAX_MAC_HEX_LENGTH} hex digits).`,
		};
	}

	if (parts.length !== 6 || !parts.every((part) => HEX_OCTET_PATTERN.test(part))) {
		return {
			valid: false,
			error: "Enter a valid MAC address (e.g. AA:BB:CC:DD:EE:FF).",
		};
	}

	const normalized = parts.map((part) => part.toUpperCase()).join(":");
	if (normalized === "00:00:00:00:00:00") {
		return {
			valid: false,
			error: "All-zero MAC address (00:00:00:00:00:00) cannot be used in access control rules.",
		};
	}
	if (normalized === "FF:FF:FF:FF:FF:FF") {
		return {
			valid: false,
			error: "Broadcast MAC address (FF:FF:FF:FF:FF:FF) cannot be used in access control rules.",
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

export interface ValidatedParentalSchedule {
	daysMask: number;
	startTime: string;
	endTime: string;
}

/**
 * Validates the days mask and 24-hour time range of a scheduled blocking rule.
 */
export function validateParentalSchedule(
	daysMask: number,
	startTime: string,
	endTime: string,
): ValidationResult<ValidatedParentalSchedule> {
	if (!Number.isInteger(daysMask) || daysMask < 1 || daysMask > PARENTAL_DAYS_MASK_MAX) {
		return {
			valid: false,
			error: "Select at least one day of the week for the rule schedule.",
		};
	}

	const startResult = parseClockTime(startTime);
	if (!startResult.valid) {
		return startResult;
	}

	const endResult = parseClockTime(endTime);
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
			daysMask,
			startTime: startResult.value.canonical,
			endTime: endResult.value.canonical,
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

	const nameResult = validateRuleName(payload.name);
	if (!nameResult.valid) {
		return nameResult;
	}

	const macResult = validateMacAddress(payload.macAddress);
	if (!macResult.valid) {
		return macResult;
	}

	const scheduleResult = validateParentalSchedule(
		payload.daysMask,
		payload.startTime,
		payload.endTime,
	);
	if (!scheduleResult.valid) {
		return scheduleResult;
	}

	return {
		valid: true,
		value: {
			id,
			name: nameResult.value,
			macAddress: macResult.value,
			enabled: payload.enabled,
			daysMask: scheduleResult.value.daysMask,
			startTime: scheduleResult.value.startTime,
			endTime: scheduleResult.value.endTime,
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

	const nameResult = validateRuleName(payload.name);
	if (!nameResult.valid) {
		return nameResult;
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
			name: nameResult.value,
			ssidId,
			macAddress: macResult.value,
		},
	};
}

/**
 * Evaluates live ZTE F670L admin password requirements for inline UI feedback
 * without echoing any password values.
 */
export function getAdminPasswordChecks(
	newPassword: string,
	currentPassword = "",
	confirmPassword = "",
): AdminPasswordChecks {
	const bytes = utf8Encoder.encode(newPassword);
	const byteLength = bytes.byteLength;
	const isPrintableAscii = !hasNonPrintableAscii(newPassword);

	let hasDigit = false;
	let hasLower = false;
	let hasUpper = false;
	let hasPunct = false;

	for (const byte of bytes) {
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

	const categoryCount = Number(hasDigit) + Number(hasLower) + Number(hasUpper) + Number(hasPunct);
	const isLongPassphrase = byteLength >= ADMIN_PASSWORD_LONG_THRESHOLD;

	return {
		length: newPassword.length,
		byteLength,
		hasMinLength: byteLength >= MIN_ADMIN_PASSWORD_LENGTH,
		hasMaxLength: byteLength <= MAX_ADMIN_PASSWORD_LENGTH,
		isPrintableAscii,
		categoryCount,
		isLongPassphrase,
		meetsComplexity: isLongPassphrase || categoryCount >= 3,
		differsFromCurrent: currentPassword.length === 0 || newPassword !== currentPassword,
		matchesConfirmation: confirmPassword.length === 0 || newPassword === confirmPassword,
	};
}

/**
 * Validates a new router admin password against ZTE F670L firmware rules.
 *
 * Security invariant: Never echoes either password in error messages.
 */
export function validateAdminPassword(
	newPassword: string,
	currentPassword = "",
): ValidationResult<string> {
	if (newPassword.length === 0) {
		return { valid: false, error: "New password cannot be empty." };
	}

	const checks = getAdminPasswordChecks(newPassword, currentPassword);

	if (!checks.isPrintableAscii) {
		return {
			valid: false,
			error: "New password must use printable ASCII characters only.",
		};
	}

	if (!checks.hasMinLength) {
		return {
			valid: false,
			error: `New password must be at least ${MIN_ADMIN_PASSWORD_LENGTH} characters.`,
		};
	}

	if (!checks.hasMaxLength) {
		return {
			valid: false,
			error: `New password must be ${MAX_ADMIN_PASSWORD_LENGTH} characters or fewer.`,
		};
	}

	if (currentPassword.length > 0 && !checks.differsFromCurrent) {
		return {
			valid: false,
			error: "New password must be different from the current password.",
		};
	}

	if (!checks.meetsComplexity) {
		return {
			valid: false,
			error:
				"New password must be at least 15 characters or include 3 of: uppercase, lowercase, digits, and special symbols.",
		};
	}

	return { valid: true, value: newPassword };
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

	const newPasswordCheck = validateAdminPassword(payload.newPassword, payload.currentPassword);
	if (!newPasswordCheck.valid) {
		return newPasswordCheck;
	}

	return {
		valid: true,
		value: {
			currentPassword: payload.currentPassword,
			newPassword: newPasswordCheck.value,
		},
	};
}
