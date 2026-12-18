/**
 * Local device activity log, RFC-4180 CSV / JSON device inventory export,
 * and schema-validated local backup export/import for non-sensitive ZedDeck data.
 *
 * Security invariant: Never stores, exports, or imports router passwords,
 * session tokens, or keychain credentials.
 */

import { getDeviceLabel, normalizeMac } from "@/lib/device-labels";
import {
	sanitizeNotificationPrefs,
	validateNotificationPrefs,
	type NotificationPreferences,
} from "@/lib/notifications";
import {
	getScopedStorageItem,
	removeScopedStorageItem,
	setScopedStorageItem,
} from "@/lib/storage-scope";
import {
	MAX_DEVICE_NICKNAME_LENGTH,
	stripControlChars,
	validateMacAddress,
	type ValidationResult,
} from "@/lib/validators";
import type { ConnectedDevice, DeviceInterface } from "@/types/router";

export const DEVICE_EVENTS_STORAGE_KEY = "zeddeck.deviceEvents.v1";
export const MAX_DEVICE_EVENTS = 100;

export const LOCAL_BACKUP_VERSION = 1 as const;
export const ALLOWED_POLLING_INTERVALS_MS = [10_000, 15_000, 30_000, 60_000] as const;
export type PollingIntervalMs = (typeof ALLOWED_POLLING_INTERVALS_MS)[number];

const MAX_BACKUP_JSON_BYTES = 256 * 1024;
const MAX_BACKUP_DEVICE_LABELS = 500;
const MAX_BACKUP_KNOWN_MACS = 1000;
const MAX_EVENT_HOSTNAME_LENGTH = 128;
const MAX_EVENT_IP_LENGTH = 64;

const VALID_INTERFACES: ReadonlySet<string> = new Set<DeviceInterface>([
	"wifi_24g",
	"wifi_5g",
	"lan",
]);

const VALID_EVENT_TYPES: ReadonlySet<string> = new Set<DeviceEventType>([
	"joined",
	"left",
	"ip_changed",
]);

const FORBIDDEN_SECRET_KEYS: ReadonlySet<string> = new Set([
	"password",
	"passwords",
	"passphrase",
	"keypassphrase",
	"newpassword",
	"currentpassword",
	"token",
	"tokens",
	"sessiontoken",
	"_sessiontoken",
	"logintoken",
	"login_token",
	"secret",
	"secrets",
	"credential",
	"credentials",
	"keychain",
	"cookie",
	"cookies",
	"sid",
]);

export type DeviceEventType = "joined" | "left" | "ip_changed";

export interface DeviceActivityEvent {
	readonly id: string;
	readonly type: DeviceEventType;
	readonly timestamp: number;
	readonly macAddress: string;
	readonly hostname: string;
	readonly ipAddress: string;
	readonly previousIp?: string;
	readonly interface: DeviceInterface;
}

export interface LocalBackupPreferences {
	readonly theme: "dark" | "light";
	readonly pollingIntervalMs: PollingIntervalMs;
	readonly minimizeToTray: boolean;
	readonly unknownDeviceAlerts: boolean;
	readonly wanAlerts: boolean;
	readonly autoCheckUpdates: boolean;
	readonly notifications?: NotificationPreferences;
}

export interface ZedDeckLocalBackup {
	readonly version: typeof LOCAL_BACKUP_VERSION;
	readonly exportedAt: string;
	readonly deviceLabels: Record<string, string>;
	readonly knownMacs: string[];
	readonly preferences: LocalBackupPreferences;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isDeviceInterface(value: unknown): value is DeviceInterface {
	return typeof value === "string" && VALID_INTERFACES.has(value);
}

function isDeviceEventType(value: unknown): value is DeviceEventType {
	return typeof value === "string" && VALID_EVENT_TYPES.has(value);
}

/**
 * Type guard verifying a numeric polling interval belongs to the supported preset set.
 */
export function isValidPollingIntervalMs(value: unknown): value is PollingIntervalMs {
	return (
		typeof value === "number" && (ALLOWED_POLLING_INTERVALS_MS as readonly number[]).includes(value)
	);
}

function sanitizeShortText(value: string, maxLength: number): string {
	return stripControlChars(value).trim().slice(0, maxLength);
}

function sanitizeStoredEvent(raw: unknown): DeviceActivityEvent | null {
	if (!isPlainObject(raw)) {
		return null;
	}

	const { id, type, timestamp, macAddress, hostname, ipAddress, previousIp } = raw;
	const iface = raw.interface;

	if (
		typeof id !== "string" ||
		!isDeviceEventType(type) ||
		typeof timestamp !== "number" ||
		!Number.isFinite(timestamp) ||
		timestamp <= 0 ||
		typeof macAddress !== "string" ||
		typeof hostname !== "string" ||
		typeof ipAddress !== "string" ||
		!isDeviceInterface(iface)
	) {
		return null;
	}

	const normalizedMac = normalizeMac(macAddress);
	if (normalizedMac.length === 0) {
		return null;
	}

	const sanitizedId = sanitizeShortText(id, 96);
	if (sanitizedId.length === 0) {
		return null;
	}

	const base: DeviceActivityEvent = {
		id: sanitizedId,
		type,
		timestamp: Math.trunc(timestamp),
		macAddress: normalizedMac,
		hostname: sanitizeShortText(hostname, MAX_EVENT_HOSTNAME_LENGTH),
		ipAddress: sanitizeShortText(ipAddress, MAX_EVENT_IP_LENGTH),
		interface: iface,
	};

	if (type === "ip_changed" && typeof previousIp === "string") {
		const sanitizedPrevIp = sanitizeShortText(previousIp, MAX_EVENT_IP_LENGTH);
		if (sanitizedPrevIp.length > 0) {
			return { ...base, previousIp: sanitizedPrevIp };
		}
	}

	return base;
}

/**
 * Reads the persisted device activity log (newest first, capped at `MAX_DEVICE_EVENTS`)
 * from the active storage scope. Malformed entries are ignored safely.
 */
export function readDeviceEvents(): DeviceActivityEvent[] {
	try {
		const raw = getScopedStorageItem(DEVICE_EVENTS_STORAGE_KEY);
		if (!raw) {
			return [];
		}

		const parsed: unknown = JSON.parse(raw);
		if (!Array.isArray(parsed)) {
			return [];
		}

		const events: DeviceActivityEvent[] = [];
		for (const item of parsed) {
			const clean = sanitizeStoredEvent(item);
			if (clean) {
				events.push(clean);
				if (events.length >= MAX_DEVICE_EVENTS) {
					break;
				}
			}
		}
		return events;
	} catch {
		return [];
	}
}

/**
 * Persists the bounded device activity log to the active storage scope.
 */
export function writeDeviceEvents(events: readonly DeviceActivityEvent[]): void {
	try {
		if (events.length === 0) {
			removeScopedStorageItem(DEVICE_EVENTS_STORAGE_KEY);
			return;
		}
		const bounded = events.slice(0, MAX_DEVICE_EVENTS);
		setScopedStorageItem(DEVICE_EVENTS_STORAGE_KEY, JSON.stringify(bounded));
	} catch {
		// Ignore storage quota or private-mode access errors.
	}
}

/**
 * Clears all persisted device activity events from the active storage scope.
 */
export function clearDeviceEvents(): void {
	removeScopedStorageItem(DEVICE_EVENTS_STORAGE_KEY);
}

/**
 * Purely prepends newly observed events onto an existing activity log (newest first)
 * while enforcing the `maxEvents` cap.
 */
export function appendDeviceEvents(
	existing: readonly DeviceActivityEvent[],
	incoming: readonly DeviceActivityEvent[],
	maxEvents: number = MAX_DEVICE_EVENTS,
): DeviceActivityEvent[] {
	const limit = Math.max(0, Math.floor(maxEvents));
	if (limit === 0) {
		return [];
	}
	if (incoming.length === 0) {
		return existing.slice(0, limit);
	}
	return [...incoming, ...existing].slice(0, limit);
}

/**
 * Purely computes `joined`, `left`, and `ip_changed` activity events between two
 * consecutive `ConnectedDevice` snapshots keyed by normalized MAC address.
 */
export function diffConnectedDevices(
	prev: readonly ConnectedDevice[],
	next: readonly ConnectedDevice[],
	now: number = Date.now(),
): DeviceActivityEvent[] {
	const timestamp = Number.isFinite(now) ? Math.trunc(now) : Date.now();
	const prevByMac = new Map<string, ConnectedDevice>();
	for (const device of prev) {
		const mac = normalizeMac(device.macAddress);
		if (mac.length > 0 && !prevByMac.has(mac)) {
			prevByMac.set(mac, device);
		}
	}

	const nextByMac = new Map<string, ConnectedDevice>();
	for (const device of next) {
		const mac = normalizeMac(device.macAddress);
		if (mac.length > 0 && !nextByMac.has(mac)) {
			nextByMac.set(mac, device);
		}
	}

	const events: DeviceActivityEvent[] = [];

	for (const [mac, device] of nextByMac) {
		const previous = prevByMac.get(mac);
		const hostname = sanitizeShortText(device.hostname, MAX_EVENT_HOSTNAME_LENGTH);
		const ipAddress = sanitizeShortText(device.ipAddress, MAX_EVENT_IP_LENGTH);

		if (!previous) {
			events.push({
				id: `${timestamp}-joined-${mac}`,
				type: "joined",
				timestamp,
				macAddress: mac,
				hostname,
				ipAddress,
				interface: device.interface,
			});
			continue;
		}

		const previousIp = sanitizeShortText(previous.ipAddress, MAX_EVENT_IP_LENGTH);
		if (ipAddress.length > 0 && previousIp.length > 0 && ipAddress !== previousIp) {
			events.push({
				id: `${timestamp}-ip_changed-${mac}`,
				type: "ip_changed",
				timestamp,
				macAddress: mac,
				hostname,
				ipAddress,
				previousIp,
				interface: device.interface,
			});
		}
	}

	for (const [mac, previous] of prevByMac) {
		if (nextByMac.has(mac)) {
			continue;
		}
		events.push({
			id: `${timestamp}-left-${mac}`,
			type: "left",
			timestamp,
			macAddress: mac,
			hostname: sanitizeShortText(previous.hostname, MAX_EVENT_HOSTNAME_LENGTH),
			ipAddress: sanitizeShortText(previous.ipAddress, MAX_EVENT_IP_LENGTH),
			interface: previous.interface,
		});
	}

	return events;
}

const CSV_FORMULA_PREFIX_PATTERN = /^[\t\r ]*[=+\-@\t\r]/;

/**
 * Escapes a string cell according to RFC-4180 and neutralizes spreadsheet CSV
 * formula injection (values starting with `=`, `+`, `-`, `@`, `\t`, or `\r`).
 */
export function escapeCsvCell(value: string): string {
	let safe = value;
	if (CSV_FORMULA_PREFIX_PATTERN.test(safe)) {
		safe = `'${safe}`;
	}

	if (safe.includes(",") || safe.includes('"') || safe.includes("\n") || safe.includes("\r")) {
		return `"${safe.replace(/"/g, '""')}"`;
	}

	return safe;
}

function formatCsvValue(value: string | number | boolean | null | undefined): string {
	if (value === null || value === undefined) {
		return "";
	}
	if (typeof value === "number") {
		return Number.isFinite(value) ? String(value) : "";
	}
	if (typeof value === "boolean") {
		return value ? "true" : "false";
	}
	return escapeCsvCell(value);
}

const DEVICE_CSV_HEADERS = [
	"Nickname",
	"Hostname",
	"Interface",
	"SSID / Port",
	"IP Address",
	"IPv6 Address",
	"MAC Address",
	"Signal (dBm)",
	"TX Rate (Mbps)",
	"RX Rate (Mbps)",
	"Active",
] as const;

/**
 * Exports connected devices as an RFC-4180 CSV document with formula-injection
 * neutralization on all string fields.
 */
export function exportDevicesToCsv(
	devices: readonly ConnectedDevice[],
	labels: Readonly<Record<string, string>> = {},
): string {
	const rows: string[] = [DEVICE_CSV_HEADERS.map(escapeCsvCell).join(",")];

	for (const device of devices) {
		const nickname = getDeviceLabel(labels as Record<string, string>, device.macAddress) ?? "";
		const networkDetail = device.ssidName ?? device.lanPort ?? "";
		const cells = [
			formatCsvValue(nickname),
			formatCsvValue(device.hostname),
			formatCsvValue(device.interface),
			formatCsvValue(networkDetail),
			formatCsvValue(device.ipAddress),
			formatCsvValue(device.ipv6Address ?? ""),
			formatCsvValue(device.macAddress),
			formatCsvValue(device.signalStrength),
			formatCsvValue(device.txRateMbps),
			formatCsvValue(device.rxRateMbps),
			formatCsvValue(device.active),
		];
		rows.push(cells.join(","));
	}

	return rows.join("\r\n");
}

export interface ExportedDeviceRecord {
	readonly nickname: string | null;
	readonly hostname: string;
	readonly interface: DeviceInterface;
	readonly ssidName: string | null;
	readonly lanPort: string | null;
	readonly ipAddress: string;
	readonly ipv6Address: string | null;
	readonly macAddress: string;
	readonly signalStrength: number | null;
	readonly txRateMbps: number | null;
	readonly rxRateMbps: number | null;
	readonly active: boolean;
}

export interface ExportedDevicesJson {
	readonly exportedAt: string;
	readonly count: number;
	readonly devices: readonly ExportedDeviceRecord[];
}

/**
 * Exports connected devices as a formatted JSON document (non-sensitive fields only).
 */
export function exportDevicesToJson(
	devices: readonly ConnectedDevice[],
	labels: Readonly<Record<string, string>> = {},
	exportedAt: string = new Date().toISOString(),
): string {
	const payload: ExportedDevicesJson = {
		exportedAt,
		count: devices.length,
		devices: devices.map((device) => ({
			nickname: getDeviceLabel(labels as Record<string, string>, device.macAddress) ?? null,
			hostname: device.hostname,
			interface: device.interface,
			ssidName: device.ssidName,
			lanPort: device.lanPort,
			ipAddress: device.ipAddress,
			ipv6Address: device.ipv6Address,
			macAddress: device.macAddress,
			signalStrength: device.signalStrength,
			txRateMbps: device.txRateMbps,
			rxRateMbps: device.rxRateMbps,
			active: device.active,
		})),
	};

	return JSON.stringify(payload, null, 2);
}

export interface CreateLocalBackupInput {
	readonly deviceLabels: Readonly<Record<string, string>>;
	readonly knownMacs: Iterable<string>;
	readonly preferences: LocalBackupPreferences;
	readonly exportedAt?: string;
}

/**
 * Builds a clean, normalized v1 local backup object containing only non-sensitive
 * ZedDeck preferences, device nicknames, and known MAC baselines.
 */
export function createLocalBackup(input: CreateLocalBackupInput): ZedDeckLocalBackup {
	const deviceLabels: Record<string, string> = {};
	let labelCount = 0;

	for (const [rawMac, rawLabel] of Object.entries(input.deviceLabels)) {
		if (labelCount >= MAX_BACKUP_DEVICE_LABELS) {
			break;
		}
		const macCheck = validateMacAddress(rawMac);
		if (!macCheck.valid) {
			continue;
		}
		const cleanLabel = stripControlChars(rawLabel).trim().slice(0, MAX_DEVICE_NICKNAME_LENGTH);
		if (cleanLabel.length === 0) {
			continue;
		}
		deviceLabels[macCheck.value] = cleanLabel;
		labelCount += 1;
	}

	const uniqueKnownMacs = new Set<string>();
	for (const rawMac of input.knownMacs) {
		if (uniqueKnownMacs.size >= MAX_BACKUP_KNOWN_MACS) {
			break;
		}
		const macCheck = validateMacAddress(rawMac);
		if (macCheck.valid) {
			uniqueKnownMacs.add(macCheck.value);
		}
	}

	return {
		version: LOCAL_BACKUP_VERSION,
		exportedAt: input.exportedAt ?? new Date().toISOString(),
		deviceLabels,
		knownMacs: Array.from(uniqueKnownMacs).sort(),
		preferences: {
			theme: input.preferences.theme === "light" ? "light" : "dark",
			pollingIntervalMs: isValidPollingIntervalMs(input.preferences.pollingIntervalMs)
				? input.preferences.pollingIntervalMs
				: 15_000,
			minimizeToTray: Boolean(input.preferences.minimizeToTray),
			unknownDeviceAlerts: Boolean(input.preferences.unknownDeviceAlerts),
			wanAlerts: Boolean(input.preferences.wanAlerts),
			autoCheckUpdates: Boolean(input.preferences.autoCheckUpdates),
			...(input.preferences.notifications !== undefined
				? { notifications: sanitizeNotificationPrefs(input.preferences.notifications) }
				: {}),
		},
	};
}

/**
 * Serializes a validated local backup object to formatted JSON.
 */
export function serializeLocalBackup(backup: ZedDeckLocalBackup): string {
	return JSON.stringify(backup, null, 2);
}

function containsForbiddenSecretKeys(root: unknown): boolean {
	const stack: unknown[] = [root];
	while (stack.length > 0) {
		const current = stack.pop();
		if (Array.isArray(current)) {
			for (const item of current) {
				if (typeof item === "object" && item !== null) {
					stack.push(item);
				}
			}
			continue;
		}
		if (isPlainObject(current)) {
			for (const [key, value] of Object.entries(current)) {
				if (FORBIDDEN_SECRET_KEYS.has(key.toLowerCase())) {
					return true;
				}
				if (typeof value === "object" && value !== null) {
					stack.push(value);
				}
			}
		}
	}
	return false;
}

/**
 * Parses and strictly validates an imported ZedDeck local backup JSON string.
 * Enforces schema version 1, caps sizes, strips control characters, validates
 * MAC addresses and preferences, and rejects credential/secret payloads.
 */
export function parseAndValidateLocalBackup(rawJson: string): ValidationResult<ZedDeckLocalBackup> {
	const byteLength = new TextEncoder().encode(rawJson).byteLength;
	if (byteLength === 0) {
		return { valid: false, error: "Backup file is empty." };
	}
	if (byteLength > MAX_BACKUP_JSON_BYTES) {
		return {
			valid: false,
			error: "Backup file exceeds the 256 KB size limit.",
		};
	}

	let parsed: unknown;
	try {
		parsed = JSON.parse(rawJson);
	} catch {
		return { valid: false, error: "Backup file is not valid JSON." };
	}

	if (!isPlainObject(parsed)) {
		return { valid: false, error: "Backup root must be a JSON object." };
	}

	if (containsForbiddenSecretKeys(parsed)) {
		return {
			valid: false,
			error: "Backup files must not contain passwords, tokens, or credential fields.",
		};
	}

	if (parsed.version !== LOCAL_BACKUP_VERSION) {
		return {
			valid: false,
			error: `Unsupported backup version. Expected version ${LOCAL_BACKUP_VERSION}.`,
		};
	}

	if (!isPlainObject(parsed.deviceLabels)) {
		return { valid: false, error: "Backup `deviceLabels` must be an object." };
	}

	const labelEntries = Object.entries(parsed.deviceLabels);
	if (labelEntries.length > MAX_BACKUP_DEVICE_LABELS) {
		return {
			valid: false,
			error: `Backup contains too many device labels (max ${MAX_BACKUP_DEVICE_LABELS}).`,
		};
	}

	const deviceLabels: Record<string, string> = {};
	for (const [rawMac, rawLabel] of labelEntries) {
		if (typeof rawLabel !== "string") {
			return { valid: false, error: "Every device label must be a string." };
		}
		const macCheck = validateMacAddress(rawMac);
		if (!macCheck.valid) {
			return { valid: false, error: `Invalid MAC address in deviceLabels: ${macCheck.error}` };
		}
		const sanitizedLabel = stripControlChars(rawLabel).trim().slice(0, MAX_DEVICE_NICKNAME_LENGTH);
		if (sanitizedLabel.length > 0) {
			deviceLabels[macCheck.value] = sanitizedLabel;
		}
	}

	if (!Array.isArray(parsed.knownMacs)) {
		return { valid: false, error: "Backup `knownMacs` must be an array of MAC addresses." };
	}

	if (parsed.knownMacs.length > MAX_BACKUP_KNOWN_MACS) {
		return {
			valid: false,
			error: `Backup contains too many known MAC addresses (max ${MAX_BACKUP_KNOWN_MACS}).`,
		};
	}

	const knownMacsSet = new Set<string>();
	for (const entry of parsed.knownMacs) {
		if (typeof entry !== "string") {
			return { valid: false, error: "Every entry in `knownMacs` must be a string." };
		}
		const macCheck = validateMacAddress(entry);
		if (!macCheck.valid) {
			return { valid: false, error: `Invalid MAC address in knownMacs: ${macCheck.error}` };
		}
		knownMacsSet.add(macCheck.value);
	}

	if (!isPlainObject(parsed.preferences)) {
		return { valid: false, error: "Backup `preferences` must be an object." };
	}

	const prefs = parsed.preferences;

	if (prefs.theme !== "dark" && prefs.theme !== "light") {
		return { valid: false, error: 'Backup preference `theme` must be "dark" or "light".' };
	}

	if (!isValidPollingIntervalMs(prefs.pollingIntervalMs)) {
		return {
			valid: false,
			error: "Backup preference `pollingIntervalMs` must be 10000, 15000, 30000, or 60000.",
		};
	}

	if (
		typeof prefs.minimizeToTray !== "boolean" ||
		typeof prefs.unknownDeviceAlerts !== "boolean" ||
		typeof prefs.wanAlerts !== "boolean" ||
		typeof prefs.autoCheckUpdates !== "boolean"
	) {
		return {
			valid: false,
			error: "Backup boolean preferences must be true or false.",
		};
	}

	let validatedNotifications: NotificationPreferences | undefined;
	if (prefs.notifications !== undefined) {
		const notificationCheck = validateNotificationPrefs(prefs.notifications);
		if (!notificationCheck.valid) {
			return notificationCheck;
		}
		validatedNotifications = notificationCheck.value;
	}

	const exportedAt =
		typeof parsed.exportedAt === "string" && sanitizeShortText(parsed.exportedAt, 64).length > 0
			? sanitizeShortText(parsed.exportedAt, 64)
			: new Date().toISOString();

	return {
		valid: true,
		value: {
			version: LOCAL_BACKUP_VERSION,
			exportedAt,
			deviceLabels,
			knownMacs: Array.from(knownMacsSet).sort(),
			preferences: {
				theme: prefs.theme,
				pollingIntervalMs: prefs.pollingIntervalMs,
				minimizeToTray: prefs.minimizeToTray,
				unknownDeviceAlerts: prefs.unknownDeviceAlerts,
				wanAlerts: prefs.wanAlerts,
				autoCheckUpdates: prefs.autoCheckUpdates,
				...(validatedNotifications !== undefined ? { notifications: validatedNotifications } : {}),
			},
		},
	};
}
