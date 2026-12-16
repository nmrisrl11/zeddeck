import { normalizeMac } from "@/lib/device-labels";
import { formatCount } from "@/lib/formatters";
import type {
	ConnectedDevice,
	ParentalControlAction,
	ParentalControlPayload,
	ParentalControlRule,
} from "@/types/router";

/** 7-bit ZTE day-of-week mask: Sun=64, Mon=32, Tue=16, Wed=8, Thu=4, Fri=2, Sat=1. */
export const ALL_DAYS_MASK = 127;
export const WEEKDAYS_MASK = 62;
export const WEEKENDS_MASK = 65;

export const ALWAYS_START_TIME = "00:00";
export const ALWAYS_END_TIME = "23:59";
export const MAX_RULE_NAME_BYTES = 32;

const CONTROL_CHARS_GLOBAL = /\p{Cc}+/gu;
const utf8Encoder = new TextEncoder();

export interface ParentalDayOption {
	readonly bit: number;
	readonly short: string;
	readonly label: string;
}

export const PARENTAL_DAY_OPTIONS: readonly ParentalDayOption[] = [
	{ bit: 32, short: "Mon", label: "Monday" },
	{ bit: 16, short: "Tue", label: "Tuesday" },
	{ bit: 8, short: "Wed", label: "Wednesday" },
	{ bit: 4, short: "Thu", label: "Thursday" },
	{ bit: 2, short: "Fri", label: "Friday" },
	{ bit: 1, short: "Sat", label: "Saturday" },
	{ bit: 64, short: "Sun", label: "Sunday" },
] as const;

export interface FormattedRuleSchedule {
	label: string;
	timeRange: string | null;
	isAlways: boolean;
}

export function isAlwaysBlockSchedule(
	daysMask: number,
	startTime: string,
	endTime: string,
): boolean {
	return (
		daysMask === ALL_DAYS_MASK &&
		startTime.trim() === ALWAYS_START_TIME &&
		endTime.trim() === ALWAYS_END_TIME
	);
}

export function formatDaysMask(daysMask: number): string {
	if (daysMask === ALL_DAYS_MASK) {
		return "Daily";
	}
	if (daysMask === WEEKDAYS_MASK) {
		return "Weekdays";
	}
	if (daysMask === WEEKENDS_MASK) {
		return "Weekends";
	}

	const names = PARENTAL_DAY_OPTIONS.filter((day) => (daysMask & day.bit) !== 0).map(
		(day) => day.short,
	);
	return names.length > 0 ? names.join(", ") : "Custom";
}

export function formatRuleSchedule(
	rule: Pick<ParentalControlRule, "daysMask" | "startTime" | "endTime">,
): FormattedRuleSchedule {
	if (isAlwaysBlockSchedule(rule.daysMask, rule.startTime, rule.endTime)) {
		return {
			label: "Always (24/7)",
			timeRange: null,
			isAlways: true,
		};
	}

	return {
		label: formatDaysMask(rule.daysMask),
		timeRange: `${rule.startTime}–${rule.endTime}`,
		isAlways: false,
	};
}

export function formatRuleActionLabel(action: ParentalControlAction): string {
	switch (action) {
		case "block_internet":
			return "Block Internet";
		case "url_blacklist":
			return "URL Blacklist";
		case "url_whitelist":
			return "URL Whitelist";
	}
}

export function formatRuleCount(count: number): string {
	return count === 1 ? "1 rule" : `${formatCount(count)} rules`;
}

export function countUtf8Bytes(input: string): number {
	return utf8Encoder.encode(input).byteLength;
}

/**
 * Truncates a string on Unicode code-point boundaries so its UTF-8 encoding
 * never exceeds `maxBytes` (matching router 32-byte rule name limits).
 */
export function clampUtf8Bytes(input: string, maxBytes: number): string {
	let result = "";
	let totalBytes = 0;

	for (const char of input) {
		const charBytes = utf8Encoder.encode(char).byteLength;
		if (totalBytes + charBytes > maxBytes) {
			break;
		}
		result += char;
		totalBytes += charBytes;
	}

	return result.trim();
}

export function buildDefaultRuleName(
	device: Pick<ConnectedDevice, "hostname" | "macAddress">,
	nickname: string | undefined,
): string {
	const raw = (nickname?.trim() || device.hostname.trim())
		.replace(CONTROL_CHARS_GLOBAL, " ")
		.trim();
	const clamped = clampUtf8Bytes(raw, MAX_RULE_NAME_BYTES);
	if (clamped.length > 0) {
		return clamped;
	}

	const suffix = normalizeMac(device.macAddress).replace(/:/g, "").slice(-4);
	return suffix.length > 0 ? `Device ${suffix}` : "Blocked Device";
}

export function toParentalControlPayload(
	rule: ParentalControlRule,
	overrides?: Partial<ParentalControlPayload>,
): ParentalControlPayload {
	return {
		id: rule.id,
		name: rule.name,
		macAddress: rule.macAddress,
		enabled: rule.enabled,
		daysMask: rule.daysMask,
		startTime: rule.startTime,
		endTime: rule.endTime,
		...overrides,
	};
}

function getRulePriority(rule: ParentalControlRule): number {
	if (rule.enabled && rule.action === "block_internet") {
		return 3;
	}
	if (rule.enabled) {
		return 2;
	}
	if (rule.action === "block_internet") {
		return 1;
	}
	return 0;
}

/**
 * Indexes parental control rules by normalized uppercase MAC address,
 * preferring active internet-blocking rules when multiple rules share a MAC.
 */
export function buildMacRuleMap(
	rules: readonly ParentalControlRule[],
): Map<string, ParentalControlRule> {
	const map = new Map<string, ParentalControlRule>();

	for (const rule of rules) {
		const mac = normalizeMac(rule.macAddress);
		if (!mac) {
			continue;
		}

		const existing = map.get(mac);
		if (!existing || getRulePriority(rule) > getRulePriority(existing)) {
			map.set(mac, rule);
		}
	}

	return map;
}

export function areParentalRulesEqual(
	a: ParentalControlRule | undefined,
	b: ParentalControlRule | undefined,
): boolean {
	if (a === b) return true;
	if (!a || !b) return false;
	return (
		a.id === b.id &&
		a.name === b.name &&
		a.macAddress === b.macAddress &&
		a.enabled === b.enabled &&
		a.daysMask === b.daysMask &&
		a.startTime === b.startTime &&
		a.endTime === b.endTime &&
		a.action === b.action
	);
}
