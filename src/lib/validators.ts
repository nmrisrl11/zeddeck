import { APP_CONFIG } from "@/config/app";
import type {
	AdminPasswordPayload,
	BandSteeringConfig,
	DdnsUpdatePayload,
	DhcpStaticLeasePayload,
	DiagnosticKind,
	DmzPayload,
	FirewallConfigPayload,
	FirewallLevel,
	ParentalControlPayload,
	PortForwardingPayload,
	PortForwardingProtocol,
	UpnpConfigPayload,
	UrlFilterRulePayload,
	WifiRadioRfPayload,
	WifiRadioSchedule,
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
export const MAX_LOGIN_PATH_LENGTH = 64;
export const MAX_USERNAME_LENGTH = 64;
export const MAX_LOGIN_PASSWORD_LENGTH = 128;
export const MAX_SSID_BYTES = 32;
export const MAX_RULE_NAME_BYTES = 32;
export const MAX_PORT_FORWARDING_NAME_BYTES = 64;
export const MIN_PORT_NUMBER = 1;
export const MAX_PORT_NUMBER = 65_535;
export const MIN_DOS_THRESHOLD = 1;
export const MAX_DOS_THRESHOLD = 65_535;
export const MIN_UPNP_AD_PERIOD_MINUTES = 4;
export const MAX_UPNP_AD_PERIOD_MINUTES = 1_440;
export const MIN_UPNP_TTL = 1;
export const MAX_UPNP_TTL = 255;
export const MIN_WIFI_TX_POWER_PERCENT = 1;
export const MAX_WIFI_TX_POWER_PERCENT = 100;
export const MAX_URL_FILTER_LENGTH = 128;
export const MAX_DDNS_USERNAME_LENGTH = 64;
export const MAX_DDNS_PASSWORD_LENGTH = 64;
export const MAX_DDNS_DOMAIN_LENGTH = 128;
export const MIN_WPA_PASSPHRASE_LENGTH = 8;
export const MAX_WPA_PASSPHRASE_LENGTH = 63;
const MIN_ADMIN_PASSWORD_LENGTH = 8;
export const MAX_ADMIN_PASSWORD_LENGTH = 63;
const ADMIN_PASSWORD_LONG_THRESHOLD = 15;
export const MAX_MAC_HEX_LENGTH = 12;
export const MAX_MAC_FORMATTED_LENGTH = 17;
export const MAX_DEVICE_NICKNAME_LENGTH = 32;
export const MAX_PROFILE_NAME_LENGTH = 40;
export const MIN_WIFI_MAX_CLIENTS = 1;
export const MAX_WIFI_MAX_CLIENTS = 64;
export const MIN_BAND_STEERING_RSSI = -95;
export const MAX_BAND_STEERING_RSSI = -30;
export const MAX_DIAGNOSTIC_TARGET_LENGTH = 253;

const IPV4_PATTERN = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;
const BARE_IPV4_PORT_PATTERN = /^(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})(?::(\d{1,5}))?$/;
const URL_SCHEME_PATTERN = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//;
const LOGIN_PATH_ALLOWED_CHARS_PATTERN = /^[A-Za-z0-9/_-]+$/;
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

function isRfc1918Ipv4(a: number, b: number): boolean {
	return (a === 192 && b === 168) || a === 10 || (a === 172 && b >= 16 && b <= 31);
}

function isAllowedLanIpv4(a: number, b: number, c: number, d: number): boolean {
	return isRfc1918Ipv4(a, b) || (a === 127 && b === 0 && c === 0 && d === 1);
}

function ipv4ToUint32(octets: readonly [number, number, number, number]): number {
	return ((octets[0] << 24) >>> 0) + (octets[1] << 16) + (octets[2] << 8) + octets[3];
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
 * Trims surrounding whitespace from an optional router login portal path.
 * Empty values and `"/"` normalize to `null` (root portal default).
 * Strips a single trailing `"/"` when length > 1 while preserving `"//"`
 * so subsequent validation still rejects duplicate slashes.
 */
export function normalizeLoginPath(input: string | null | undefined): string | null {
	if (input == null) {
		return null;
	}

	if (CONTROL_CHAR_PATTERN.test(input)) {
		return input;
	}

	const trimmed = input.trim();
	if (trimmed.length === 0 || trimmed === "/") {
		return null;
	}

	if (trimmed.length > 1 && trimmed.endsWith("/") && !trimmed.endsWith("//")) {
		return trimmed.slice(0, -1);
	}

	return trimmed;
}

/**
 * Validates an optional router login portal path (e.g. `"/PLDTadminLogin"`, `"/fh"`).
 *
 * Returns `null` when valid (including `null`, `undefined`, empty, or `"/"`),
 * or an actionable error message when invalid.
 *
 * Mirrors `src-tauri/src/security.rs::validate_login_path`.
 */
export function validateLoginPath(input: string | null | undefined): string | null {
	if (input != null && CONTROL_CHAR_PATTERN.test(input)) {
		return "Login portal path cannot contain control characters.";
	}

	const normalized = normalizeLoginPath(input);
	if (normalized === null) {
		return null;
	}

	if (!normalized.startsWith("/")) {
		return "Login portal path must start with '/' (e.g. /PLDTadminLogin).";
	}

	if (normalized.length > MAX_LOGIN_PATH_LENGTH) {
		return `Login portal path must be ${MAX_LOGIN_PATH_LENGTH} characters or fewer.`;
	}

	if (normalized.includes("..")) {
		return "Login portal path cannot contain '..'.";
	}

	if (normalized.includes("//")) {
		return "Login portal path cannot contain consecutive slashes ('//').";
	}

	if (normalized.includes("?") || normalized.includes("#")) {
		return "Login portal path cannot contain query parameters or fragments.";
	}

	if (CONTROL_CHAR_PATTERN.test(normalized) || ASCII_WHITESPACE_PATTERN.test(normalized)) {
		return "Login portal path cannot contain whitespace or control characters.";
	}

	if (!LOGIN_PATH_ALLOWED_CHARS_PATTERN.test(normalized)) {
		return "Login portal path can only contain letters, digits, '/', '_', and '-'.";
	}

	return null;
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

	const next: WifiUpdatePayload = {
		id,
		ssid: ssidResult.value,
		password: passwordResult.value,
		enabled: payload.enabled,
		hidden: payload.hidden,
	};

	if (payload.vapIsolationEnabled !== undefined) {
		next.vapIsolationEnabled = payload.vapIsolationEnabled;
	}

	if (payload.maxClients !== undefined) {
		if (payload.maxClients !== null) {
			const maxClientsResult = validateMaxClients(payload.maxClients);
			if (!maxClientsResult.valid) {
				return maxClientsResult;
			}
			next.maxClients = maxClientsResult.value;
		} else {
			next.maxClients = null;
		}
	}

	return {
		valid: true,
		value: next,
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

const VALID_PORT_FORWARDING_PROTOCOLS: ReadonlySet<PortForwardingProtocol> = new Set([
	"tcp",
	"udp",
	"both",
]);

/**
 * Validates a port forwarding rule name (`1–64` UTF-8 bytes after trimming, no control characters).
 */
export function validatePortForwardingName(input: string): ValidationResult<string> {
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

	if (getUtf8ByteLength(trimmed) > MAX_PORT_FORWARDING_NAME_BYTES) {
		return {
			valid: false,
			error: `Rule name must be ${MAX_PORT_FORWARDING_NAME_BYTES} bytes or fewer.`,
		};
	}

	return { valid: true, value: trimmed };
}

/**
 * Validates a port forwarding LAN client IPv4 address.
 *
 * Strictly requires an RFC1918 private LAN host address (`192.168.x.x`, `10.x.x.x`,
 * `172.16–31.x.x`) and rejects loopback (`127.x.x.x`), unspecified (`0.0.0.0`),
 * public IPs, and network/broadcast addresses.
 */
export function validatePortForwardingLanIp(input: string): ValidationResult<string> {
	const trimmed = input.trim();
	if (trimmed.length === 0) {
		return { valid: false, error: "LAN client IP address is required." };
	}

	const octets = parseIpv4Octets(trimmed);
	if (!octets) {
		return {
			valid: false,
			error: "Enter a valid private LAN IPv4 address (e.g. 192.168.1.50).",
		};
	}

	const [a, b, c, d] = octets;
	if (a === 0 && b === 0 && c === 0 && d === 0) {
		return {
			valid: false,
			error: "LAN client IP cannot be 0.0.0.0.",
		};
	}

	if (a === 127) {
		return {
			valid: false,
			error: "Loopback addresses (127.x.x.x) cannot be used as a LAN client IP.",
		};
	}

	if (a === 255 && b === 255 && c === 255 && d === 255) {
		return {
			valid: false,
			error: "Broadcast IP addresses cannot be used as a LAN client IP.",
		};
	}

	if (!isRfc1918Ipv4(a, b)) {
		return {
			valid: false,
			error:
				"LAN client IP must be a private RFC1918 IPv4 address (192.168.x.x, 10.x.x.x, or 172.16–31.x.x).",
		};
	}

	if (d === 0 || d === 255) {
		return {
			valid: false,
			error: "Network and broadcast IP addresses (.0 or .255) cannot be used as a LAN client IP.",
		};
	}

	return { valid: true, value: `${a}.${b}.${c}.${d}` };
}

/**
 * Validates a TCP/UDP port number (`1–65535`).
 */
function validatePortNumber(port: number, label = "Port"): ValidationResult<number> {
	if (!Number.isInteger(port) || port < MIN_PORT_NUMBER || port > MAX_PORT_NUMBER) {
		return {
			valid: false,
			error: `${label} must be a whole number between ${MIN_PORT_NUMBER} and ${MAX_PORT_NUMBER}.`,
		};
	}
	return { valid: true, value: port };
}

/**
 * Validates a start/end TCP/UDP port range (`1–65535` with `start <= end`).
 */
export function validatePortRange(
	start: number,
	end: number,
	label = "Port",
): ValidationResult<{ start: number; end: number }> {
	const startCheck = validatePortNumber(start, `${label} start`);
	if (!startCheck.valid) {
		return startCheck;
	}

	const endCheck = validatePortNumber(end, `${label} end`);
	if (!endCheck.valid) {
		return endCheck;
	}

	if (startCheck.value > endCheck.value) {
		return {
			valid: false,
			error: `${label} end port must be greater than or equal to start port.`,
		};
	}

	return { valid: true, value: { start: startCheck.value, end: endCheck.value } };
}

/**
 * Validates optional remote host IPv4 bounds. Empty/omitted values normalize to `"0.0.0.0"` (any).
 */
export function validateRemoteHostBounds(
	start?: string | null,
	end?: string | null,
): ValidationResult<{ start: string; end: string }> {
	const startTrimmed = (start ?? "").trim();
	const endTrimmed = (end ?? "").trim();

	if (startTrimmed.length === 0 && endTrimmed.length === 0) {
		return { valid: true, value: { start: "0.0.0.0", end: "0.0.0.0" } };
	}

	const resolvedStart = startTrimmed.length > 0 ? startTrimmed : "0.0.0.0";
	const resolvedEnd = endTrimmed.length > 0 ? endTrimmed : resolvedStart;

	const startOctets = parseIpv4Octets(resolvedStart);
	if (!startOctets) {
		return {
			valid: false,
			error: "Remote host start must be a valid IPv4 address (or 0.0.0.0 for any).",
		};
	}

	const endOctets = parseIpv4Octets(resolvedEnd);
	if (!endOctets) {
		return {
			valid: false,
			error: "Remote host end must be a valid IPv4 address (or 0.0.0.0 for any).",
		};
	}

	const canonicalStart = `${startOctets[0]}.${startOctets[1]}.${startOctets[2]}.${startOctets[3]}`;
	const canonicalEnd = `${endOctets[0]}.${endOctets[1]}.${endOctets[2]}.${endOctets[3]}`;

	const startIsAny = canonicalStart === "0.0.0.0";
	const endIsAny = canonicalEnd === "0.0.0.0";
	if (startIsAny !== endIsAny) {
		return {
			valid: false,
			error: "Specify both remote host start and end IPs, or use 0.0.0.0 for both to allow any.",
		};
	}

	if (ipv4ToUint32(startOctets) > ipv4ToUint32(endOctets)) {
		return {
			valid: false,
			error: "Remote host end IP must be greater than or equal to start IP.",
		};
	}

	return {
		valid: true,
		value: {
			start: canonicalStart,
			end: canonicalEnd,
		},
	};
}

/**
 * Validates and normalizes a `PortForwardingPayload` before sending to the router.
 *
 * Mirrors `src-tauri/src/security.rs::validate_port_forwarding_payload`.
 */
export function validatePortForwardingPayload(
	payload: PortForwardingPayload,
): ValidationResult<PortForwardingPayload> {
	let id: string | null = null;
	if (payload.id !== null) {
		const trimmedId = payload.id.trim();
		if (trimmedId.length === 0 || trimmedId === "-1" || CONTROL_CHAR_PATTERN.test(trimmedId)) {
			return {
				valid: false,
				error: "Port forwarding rule identifier is invalid.",
			};
		}
		id = trimmedId;
	}

	const nameResult = validatePortForwardingName(payload.name);
	if (!nameResult.valid) {
		return nameResult;
	}

	if (!VALID_PORT_FORWARDING_PROTOCOLS.has(payload.protocol)) {
		return {
			valid: false,
			error: "Select a valid protocol (TCP, UDP, or TCP & UDP).",
		};
	}

	const lanIpResult = validatePortForwardingLanIp(payload.internalClient);
	if (!lanIpResult.valid) {
		return lanIpResult;
	}

	const externalPorts = validatePortRange(
		payload.externalPortStart,
		payload.externalPortEnd,
		"External",
	);
	if (!externalPorts.valid) {
		return externalPorts;
	}

	const internalPorts = validatePortRange(
		payload.internalPortStart,
		payload.internalPortEnd,
		"Internal",
	);
	if (!internalPorts.valid) {
		return internalPorts;
	}

	const remoteBounds = validateRemoteHostBounds(payload.remoteHostStart, payload.remoteHostEnd);
	if (!remoteBounds.valid) {
		return remoteBounds;
	}

	return {
		valid: true,
		value: {
			id,
			name: nameResult.value,
			enabled: payload.enabled,
			protocol: payload.protocol,
			internalClient: lanIpResult.value,
			externalPortStart: externalPorts.value.start,
			externalPortEnd: externalPorts.value.end,
			internalPortStart: internalPorts.value.start,
			internalPortEnd: internalPorts.value.end,
			remoteHostStart: remoteBounds.value.start,
			remoteHostEnd: remoteBounds.value.end,
		},
	};
}

const VALID_FIREWALL_LEVELS: ReadonlySet<FirewallLevel> = new Set(["low", "medium", "high"]);

/**
 * Validates and normalizes a `DhcpStaticLeasePayload` before sending to the router.
 *
 * Reuses `validateRuleName`, `validateMacAddress`, and `validatePortForwardingLanIp`
 * (strict RFC1918 LAN host IPv4).
 */
export function validateDhcpStaticLeasePayload(
	payload: DhcpStaticLeasePayload,
): ValidationResult<DhcpStaticLeasePayload> {
	let id: string | null = null;
	if (payload.id !== null) {
		const trimmedId = payload.id.trim();
		if (trimmedId.length === 0 || trimmedId === "-1" || CONTROL_CHAR_PATTERN.test(trimmedId)) {
			return { valid: false, error: "DHCP static lease identifier is invalid." };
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

	const ipResult = validatePortForwardingLanIp(payload.ipAddress);
	if (!ipResult.valid) {
		return ipResult;
	}

	return {
		valid: true,
		value: {
			id,
			name: nameResult.value,
			macAddress: macResult.value,
			ipAddress: ipResult.value,
		},
	};
}

/**
 * Validates and normalizes a `WifiRadioRfPayload` before sending to the router.
 */
export function validateWifiRfPayload(
	payload: WifiRadioRfPayload,
): ValidationResult<WifiRadioRfPayload> {
	const id = payload.id.trim();
	if (id.length === 0 || CONTROL_CHAR_PATTERN.test(id)) {
		return { valid: false, error: "Wi-Fi radio identifier is invalid." };
	}

	const channel = payload.channel.trim();
	if (channel.length === 0 || channel.length > 32 || CONTROL_CHAR_PATTERN.test(channel)) {
		return { valid: false, error: "Select a valid Wi-Fi channel." };
	}

	const bandwidth = payload.bandwidth.trim();
	if (bandwidth.length === 0 || bandwidth.length > 32 || CONTROL_CHAR_PATTERN.test(bandwidth)) {
		return { valid: false, error: "Select a valid Wi-Fi channel width." };
	}

	if (
		!Number.isInteger(payload.txPowerPercent) ||
		payload.txPowerPercent < MIN_WIFI_TX_POWER_PERCENT ||
		payload.txPowerPercent > MAX_WIFI_TX_POWER_PERCENT
	) {
		return {
			valid: false,
			error: `Transmit power must be between ${MIN_WIFI_TX_POWER_PERCENT}% and ${MAX_WIFI_TX_POWER_PERCENT}%.`,
		};
	}

	return {
		valid: true,
		value: {
			id,
			autoChannel: payload.autoChannel,
			autoChannelSkipDfs: payload.autoChannelSkipDfs,
			channel,
			bandwidth,
			txPowerPercent: payload.txPowerPercent,
		},
	};
}

/**
 * Validates and normalizes a `DmzPayload` before sending to the router.
 *
 * When enabled, requires a strict RFC1918 private LAN host IPv4 address.
 * When disabled, allows an empty string or a valid RFC1918 LAN host IPv4.
 */
export function validateDmzPayload(payload: DmzPayload): ValidationResult<DmzPayload> {
	const trimmedIp = payload.internalClient.trim();
	if (!payload.enabled && trimmedIp.length === 0) {
		return {
			valid: true,
			value: { enabled: false, internalClient: "" },
		};
	}

	const ipResult = validatePortForwardingLanIp(trimmedIp);
	if (!ipResult.valid) {
		return {
			valid: false,
			error: payload.enabled
				? ipResult.error
				: "Enter a valid private LAN IPv4 address or clear the DMZ host IP.",
		};
	}

	return {
		valid: true,
		value: {
			enabled: payload.enabled,
			internalClient: ipResult.value,
		},
	};
}

/**
 * Validates a `FirewallConfigPayload` (`level` enum + Anti-DoS `dosThreshold` `1..=65535`).
 */
export function validateFirewallConfigPayload(
	payload: FirewallConfigPayload,
): ValidationResult<FirewallConfigPayload> {
	if (!VALID_FIREWALL_LEVELS.has(payload.level)) {
		return {
			valid: false,
			error: "Select a valid firewall protection level (Low, Medium, or High).",
		};
	}

	if (
		!Number.isInteger(payload.dosThreshold) ||
		payload.dosThreshold < MIN_DOS_THRESHOLD ||
		payload.dosThreshold > MAX_DOS_THRESHOLD
	) {
		return {
			valid: false,
			error: `Anti-DoS threshold must be a whole number between ${MIN_DOS_THRESHOLD} and ${MAX_DOS_THRESHOLD}.`,
		};
	}

	return {
		valid: true,
		value: {
			enabled: payload.enabled,
			level: payload.level,
			dosEnabled: payload.dosEnabled,
			dosThreshold: payload.dosThreshold,
		},
	};
}

/**
 * Validates a `UpnpConfigPayload` (`advertisementPeriodMinutes` `4..=1440`, `ttl` `1..=255`).
 */
export function validateUpnpConfigPayload(
	payload: UpnpConfigPayload,
): ValidationResult<UpnpConfigPayload> {
	if (
		!Number.isInteger(payload.advertisementPeriodMinutes) ||
		payload.advertisementPeriodMinutes < MIN_UPNP_AD_PERIOD_MINUTES ||
		payload.advertisementPeriodMinutes > MAX_UPNP_AD_PERIOD_MINUTES
	) {
		return {
			valid: false,
			error: `Advertisement period must be a whole number between ${MIN_UPNP_AD_PERIOD_MINUTES} and ${MAX_UPNP_AD_PERIOD_MINUTES} minutes.`,
		};
	}

	if (!Number.isInteger(payload.ttl) || payload.ttl < MIN_UPNP_TTL || payload.ttl > MAX_UPNP_TTL) {
		return {
			valid: false,
			error: `UPnP TTL must be a whole number between ${MIN_UPNP_TTL} and ${MAX_UPNP_TTL} hops.`,
		};
	}

	return {
		valid: true,
		value: {
			enabled: payload.enabled,
			advertisementPeriodMinutes: payload.advertisementPeriodMinutes,
			ttl: payload.ttl,
		},
	};
}

/**
 * Evaluates live router admin password requirements for inline UI feedback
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
 * Validates a new router admin password against ZTE V9+ firmware rules.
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
 * Validates a router admin password change payload against ZTE V9+ firmware rules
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

/**
 * Validates a saved router profile display name (`1–40` characters after trimming, no control characters).
 *
 * Mirrors `src-tauri/src/security.rs::validate_profile_name`.
 */
export function validateProfileName(input: string): ValidationResult<string> {
	if (CONTROL_CHAR_PATTERN.test(input)) {
		return { valid: false, error: "Profile name cannot contain control characters." };
	}

	const trimmed = input.trim();
	if (trimmed.length === 0) {
		return { valid: false, error: "Profile name cannot be empty." };
	}

	if (trimmed.length > MAX_PROFILE_NAME_LENGTH) {
		return {
			valid: false,
			error: `Profile name must be ${MAX_PROFILE_NAME_LENGTH} characters or fewer.`,
		};
	}

	return { valid: true, value: trimmed };
}

/**
 * Validates a 24-hour `HH:MM` time string and returns canonical zero-padded `HH:MM`.
 *
 * Mirrors `src-tauri/src/security.rs::validate_time_hhmm`.
 */
export function validateTimeHhmm(input: string): ValidationResult<string> {
	const parsed = parseClockTime(input);
	if (!parsed.valid) {
		return parsed;
	}
	return { valid: true, value: parsed.value.canonical };
}

/**
 * Validates a Wi-Fi radio sleep/timer schedule (`HH:MM` 24-hour clock).
 * Overnight windows (e.g. `23:00` to `06:00`) are allowed; when `enabled`,
 * `startTime` and `endTime` cannot be identical.
 */
export function validateWifiRadioSchedule(
	schedule: WifiRadioSchedule,
): ValidationResult<WifiRadioSchedule> {
	const start = validateTimeHhmm(schedule.startTime);
	if (!start.valid) {
		return start;
	}

	const end = validateTimeHhmm(schedule.endTime);
	if (!end.valid) {
		return end;
	}

	if (schedule.enabled && start.value === end.value) {
		return {
			valid: false,
			error: "Schedule start and end times cannot be identical when enabled.",
		};
	}

	return {
		valid: true,
		value: {
			enabled: schedule.enabled,
			startTime: start.value,
			endTime: end.value,
		},
	};
}

/**
 * Validates per-SSID maximum concurrent Wi-Fi clients (`1..=64`).
 *
 * Mirrors `src-tauri/src/security.rs::validate_max_clients`.
 */
export function validateMaxClients(value: number): ValidationResult<number> {
	if (!Number.isInteger(value) || value < MIN_WIFI_MAX_CLIENTS || value > MAX_WIFI_MAX_CLIENTS) {
		return {
			valid: false,
			error: `Max clients must be a whole number between ${MIN_WIFI_MAX_CLIENTS} and ${MAX_WIFI_MAX_CLIENTS}.`,
		};
	}
	return { valid: true, value };
}

/**
 * Validates a Band Steering RSSI threshold in dBm (`-95..=-30`).
 *
 * Mirrors `src-tauri/src/security.rs::validate_rssi_limit`.
 */
export function validateRssiLimit(value: number): ValidationResult<number> {
	if (
		!Number.isInteger(value) ||
		value < MIN_BAND_STEERING_RSSI ||
		value > MAX_BAND_STEERING_RSSI
	) {
		return {
			valid: false,
			error: `RSSI threshold must be a whole number between ${MIN_BAND_STEERING_RSSI} and ${MAX_BAND_STEERING_RSSI} dBm.`,
		};
	}
	return { valid: true, value };
}

/**
 * Validates a full `BandSteeringConfig` payload before sending to the router.
 */
export function validateBandSteeringConfig(
	config: BandSteeringConfig,
): ValidationResult<BandSteeringConfig> {
	const rssi24 = validateRssiLimit(config.rssiLimit24g);
	if (!rssi24.valid) {
		return rssi24;
	}

	const rssi5 = validateRssiLimit(config.rssiLimit5g);
	if (!rssi5.valid) {
		return rssi5;
	}

	return {
		valid: true,
		value: {
			enabled: config.enabled,
			loadBalanceEnabled: config.loadBalanceEnabled,
			rssiLimit24g: rssi24.value,
			rssiLimit5g: rssi5.value,
		},
	};
}

const ASCII_WHITESPACE_PATTERN = /\s/;
const HOSTNAME_ALLOWED_PATTERN = /^[a-zA-Z0-9.-]+$/;
const ONLY_DIGITS_AND_DOTS_PATTERN = /^[0-9.]+$/;
const HOSTNAME_LABEL_PATTERN = /^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?$/;

function isValidIpv6Literal(candidate: string): boolean {
	if (!candidate.includes(":") || candidate.includes("[") || candidate.includes("]")) {
		return false;
	}
	try {
		const url = new URL(`http://[${candidate}]/`);
		return url.hostname.startsWith("[") && url.hostname.endsWith("]");
	} catch {
		return false;
	}
}

function isValidRfcHostname(candidate: string): boolean {
	if (candidate.length === 0 || candidate.length > MAX_DIAGNOSTIC_TARGET_LENGTH) {
		return false;
	}
	if (candidate.startsWith("-") || candidate.startsWith(".") || candidate.endsWith(".")) {
		return false;
	}
	if (!HOSTNAME_ALLOWED_PATTERN.test(candidate)) {
		return false;
	}
	if (ONLY_DIGITS_AND_DOTS_PATTERN.test(candidate)) {
		return false;
	}
	return candidate.split(".").every((label) => HOSTNAME_LABEL_PATTERN.test(label));
}

/**
 * Validates a local diagnostic target strictly according to `kind`.
 *
 * Mirrors `src-tauri/src/diagnostics.rs::validate_diagnostic_target`.
 */
export function validateDiagnosticTarget(
	kind: DiagnosticKind,
	target: string,
): ValidationResult<string> {
	if (kind === "gatewayLatency") {
		return validateGatewayUrl(target);
	}

	if (CONTROL_CHAR_PATTERN.test(target)) {
		return {
			valid: false,
			error: "Diagnostic target cannot contain spaces or control characters.",
		};
	}

	const trimmed = target.trim();
	if (trimmed.length === 0) {
		return { valid: false, error: "Diagnostic target cannot be empty." };
	}

	if (trimmed.length > MAX_DIAGNOSTIC_TARGET_LENGTH) {
		return {
			valid: false,
			error: `Diagnostic target must be ${MAX_DIAGNOSTIC_TARGET_LENGTH} characters or fewer.`,
		};
	}

	if (trimmed.startsWith("-")) {
		return { valid: false, error: "Diagnostic target cannot start with '-'." };
	}

	if (ASCII_WHITESPACE_PATTERN.test(trimmed)) {
		return {
			valid: false,
			error: "Diagnostic target cannot contain spaces or control characters.",
		};
	}

	const ipv4 = parseIpv4Octets(trimmed);
	if (ipv4) {
		return { valid: true, value: `${ipv4[0]}.${ipv4[1]}.${ipv4[2]}.${ipv4[3]}` };
	}

	if (isValidIpv6Literal(trimmed)) {
		return { valid: true, value: trimmed.toLowerCase() };
	}

	if (isValidRfcHostname(trimmed)) {
		return { valid: true, value: trimmed.toLowerCase() };
	}

	return {
		valid: false,
		error:
			"Enter a valid IPv4 address, IPv6 address, or hostname (letters, digits, dots, and hyphens only).",
	};
}

/**
 * Validates and normalizes a `UrlFilterRulePayload` (`name` 1–32 UTF-8 bytes,
 * `url` 1–128 printable ASCII characters without whitespace or control chars).
 */
export function validateUrlFilterRulePayload(
	payload: UrlFilterRulePayload,
): ValidationResult<UrlFilterRulePayload> {
	let id: string | null = null;
	if (payload.id !== null) {
		const trimmedId = payload.id.trim();
		if (trimmedId.length === 0 || trimmedId === "-1" || CONTROL_CHAR_PATTERN.test(trimmedId)) {
			return { valid: false, error: "URL filter rule identifier is invalid." };
		}
		id = trimmedId;
	}

	const nameResult = validateRuleName(payload.name);
	if (!nameResult.valid) {
		return nameResult;
	}

	const trimmedUrl = payload.url.trim();
	if (trimmedUrl.length === 0) {
		return { valid: false, error: "URL or domain cannot be empty." };
	}
	if (trimmedUrl.length > MAX_URL_FILTER_LENGTH) {
		return {
			valid: false,
			error: `URL or domain must be ${MAX_URL_FILTER_LENGTH} characters or fewer.`,
		};
	}
	if (ASCII_WHITESPACE_PATTERN.test(trimmedUrl) || hasNonPrintableAscii(trimmedUrl)) {
		return {
			valid: false,
			error: "URL or domain must use printable ASCII characters without spaces.",
		};
	}

	return {
		valid: true,
		value: {
			id,
			name: nameResult.value,
			url: trimmedUrl,
		},
	};
}

/**
 * Validates and normalizes a `DdnsUpdatePayload`.
 *
 * Security invariant: Never echoes the password in validation error messages.
 */
export function validateDdnsUpdatePayload(
	payload: DdnsUpdatePayload,
): ValidationResult<DdnsUpdatePayload> {
	const provider = payload.provider.trim();
	const username = payload.username.trim();
	const domainName = payload.domainName.trim().toLowerCase();
	const password = payload.password ?? null;

	if (payload.enabled) {
		if (provider.length === 0 || provider.length > 64 || hasNonPrintableAscii(provider)) {
			return { valid: false, error: "Select a valid Dynamic DNS provider." };
		}
		if (
			username.length === 0 ||
			username.length > MAX_DDNS_USERNAME_LENGTH ||
			hasNonPrintableAscii(username)
		) {
			return {
				valid: false,
				error: `DDNS username must be 1 to ${MAX_DDNS_USERNAME_LENGTH} printable ASCII characters.`,
			};
		}
		if (
			domainName.length === 0 ||
			domainName.length > MAX_DDNS_DOMAIN_LENGTH ||
			!isValidRfcHostname(domainName)
		) {
			return {
				valid: false,
				error: "Enter a valid DDNS domain hostname (e.g. myhome.ddns.net).",
			};
		}
	} else {
		if (provider.length > 64 || hasNonPrintableAscii(provider)) {
			return { valid: false, error: "Dynamic DNS provider value is invalid." };
		}
		if (username.length > MAX_DDNS_USERNAME_LENGTH || hasNonPrintableAscii(username)) {
			return {
				valid: false,
				error: `DDNS username must be ${MAX_DDNS_USERNAME_LENGTH} printable ASCII characters or fewer.`,
			};
		}
		if (
			domainName.length > 0 &&
			(domainName.length > MAX_DDNS_DOMAIN_LENGTH || !isValidRfcHostname(domainName))
		) {
			return {
				valid: false,
				error: "Enter a valid DDNS domain hostname or clear the field.",
			};
		}
	}

	if (password !== null && password.length > 0) {
		if (password.length > MAX_DDNS_PASSWORD_LENGTH || hasNonPrintableAscii(password)) {
			return {
				valid: false,
				error: `DDNS password must be ${MAX_DDNS_PASSWORD_LENGTH} printable ASCII characters or fewer.`,
			};
		}
	}

	return {
		valid: true,
		value: {
			enabled: payload.enabled,
			provider,
			username,
			password: password !== null && password.length > 0 ? password : null,
			domainName,
		},
	};
}
