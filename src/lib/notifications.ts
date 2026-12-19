/**
 * Unified notification center domain model, preferences, and scoped storage.
 *
 * All persistence flows through `src/lib/storage-scope.ts` so live and demo
 * sessions stay strictly isolated. Never persists passwords, tokens, or secrets.
 */

import { resolveDeviceDisplayName } from "@/lib/device-display";
import { getDeviceLabel, normalizeMac } from "@/lib/device-labels";
import type {
	DevicesSubTab,
	NavigationTarget,
	ParentalSubTab,
	SystemSubTab,
	WifiSubTab,
} from "@/lib/global-search";
import {
	isSoundStyle,
	isSoundVolume,
	type SoundCue,
	type SoundStyle,
	type SoundVolume,
} from "@/lib/notification-sound";
import {
	getScopedStorageItem,
	removeScopedStorageItem,
	setScopedStorageItem,
} from "@/lib/storage-scope";
import { stripControlChars } from "@/lib/validators";
import type { DeviceInterface, RouterCapabilities } from "@/types/router";

export const NOTIFICATIONS_STORAGE_KEY = "zeddeck.notifications.v1";
export const NOTIFICATION_PREFS_STORAGE_KEY = "zeddeck.pref.notifications.v1";
export const MAX_NOTIFICATIONS = 50;

export const NOTIFICATION_TYPES = [
	"unknown_device",
	"wan_offline",
	"wan_restored",
	"device_joined",
	"device_left",
	"device_ip_changed",
	"app_update",
	"pon_los",
	"sync_error",
] as const;

export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export type DeviceNotificationType =
	| "unknown_device"
	| "device_joined"
	| "device_left"
	| "device_ip_changed";

export interface NotificationDeviceContext {
	readonly macAddress: string;
	readonly hostname?: string;
	readonly interface?: DeviceInterface;
	readonly ipAddress?: string;
	readonly previousIp?: string;
	readonly batchCount?: number;
}

export const NOTIFICATION_CATEGORIES = [
	"unknown_device",
	"wan",
	"device_activity",
	"app_update",
	"pon_los",
	"sync_error",
] as const;

export type NotificationCategory = (typeof NOTIFICATION_CATEGORIES)[number];

export interface AppNotification {
	readonly id: string;
	readonly type: NotificationType;
	readonly category: NotificationCategory;
	readonly title: string;
	readonly description: string;
	readonly detail?: string;
	readonly timestamp: number;
	readonly read: boolean;
	readonly target?: NavigationTarget;
	readonly device?: NotificationDeviceContext;
}

export interface NewNotificationInput {
	readonly id?: string;
	readonly type: NotificationType;
	readonly title: string;
	readonly description: string;
	readonly detail?: string;
	readonly timestamp?: number;
	readonly target?: NavigationTarget;
	readonly device?: NotificationDeviceContext;
	readonly read?: boolean;
}

export interface NotificationPreferences {
	readonly soundEnabled: boolean;
	readonly soundVolume: SoundVolume;
	readonly soundStyle: SoundStyle;
	readonly notifyUnknownDevice: boolean;
	readonly notifyWan: boolean;
	readonly notifyPonLos: boolean;
	readonly notifyAppUpdate: boolean;
	readonly notifySyncError: boolean;
	readonly notifyDeviceActivity: boolean;
}

export const DEFAULT_NOTIFICATION_PREFS: NotificationPreferences = {
	soundEnabled: true,
	soundVolume: "medium",
	soundStyle: "console",
	notifyUnknownDevice: true,
	notifyWan: true,
	notifyPonLos: true,
	notifyAppUpdate: true,
	notifySyncError: true,
	notifyDeviceActivity: false,
};

const VALID_TYPES: ReadonlySet<string> = new Set<NotificationType>(NOTIFICATION_TYPES);
const VALID_DEVICES_TABS: ReadonlySet<string> = new Set<DevicesSubTab>(["connected", "dhcp"]);
const VALID_WIFI_TABS: ReadonlySet<string> = new Set<WifiSubTab>([
	"networks",
	"advanced",
	"scanner",
]);
const VALID_PARENTAL_TABS: ReadonlySet<string> = new Set<ParentalSubTab>([
	"wlan-mac",
	"scheduled",
	"port-forwarding",
	"url-filter",
	"security-upnp",
]);
const VALID_SYSTEM_TABS: ReadonlySet<string> = new Set<SystemSubTab>([
	"general",
	"diagnostics",
	"logs",
	"updates-backup",
]);
const VALID_BAND_FILTERS: ReadonlySet<string> = new Set<"all" | DeviceInterface>([
	"all",
	"wifi_24g",
	"wifi_5g",
	"lan",
]);
const VALID_DEVICE_INTERFACES: ReadonlySet<string> = new Set<DeviceInterface>([
	"wifi_24g",
	"wifi_5g",
	"lan",
]);
const DEVICE_NOTIFICATION_TYPES: ReadonlySet<NotificationType> = new Set<DeviceNotificationType>([
	"unknown_device",
	"device_joined",
	"device_left",
	"device_ip_changed",
]);
const MAC_EXTRACT_PATTERN = /([0-9A-Fa-f]{2}(?::[0-9A-Fa-f]{2}){5})/;

const MAX_ID_LENGTH = 128;
const MAX_TITLE_LENGTH = 140;
const MAX_DESCRIPTION_LENGTH = 280;
const MAX_DETAIL_LENGTH = 200;
const MAX_DEVICE_HOSTNAME_LENGTH = 128;
const MAX_DEVICE_IP_LENGTH = 64;

function isPlainObject(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNotificationType(value: unknown): value is NotificationType {
	return typeof value === "string" && VALID_TYPES.has(value);
}

function isDeviceNotificationType(type: NotificationType): type is DeviceNotificationType {
	return DEVICE_NOTIFICATION_TYPES.has(type);
}

function sanitizeText(value: string, maxLength: number): string {
	return stripControlChars(value).trim().slice(0, maxLength);
}

function formatInterfaceActivityLabel(iface: DeviceInterface): string {
	switch (iface) {
		case "wifi_5g":
			return "5 GHz Wi-Fi";
		case "wifi_24g":
			return "2.4 GHz Wi-Fi";
		case "lan":
			return "LAN";
	}
}

function sanitizeDeviceContext(raw: unknown): NotificationDeviceContext | undefined {
	if (!isPlainObject(raw) || typeof raw.macAddress !== "string") {
		return undefined;
	}

	const macAddress = normalizeMac(raw.macAddress).slice(0, 32);
	if (macAddress.length === 0) {
		return undefined;
	}

	const hostname =
		typeof raw.hostname === "string"
			? sanitizeText(raw.hostname, MAX_DEVICE_HOSTNAME_LENGTH)
			: undefined;
	const iface =
		typeof raw.interface === "string" && VALID_DEVICE_INTERFACES.has(raw.interface)
			? (raw.interface as DeviceInterface)
			: undefined;
	const ipAddress =
		typeof raw.ipAddress === "string"
			? sanitizeText(raw.ipAddress, MAX_DEVICE_IP_LENGTH)
			: undefined;
	const previousIp =
		typeof raw.previousIp === "string"
			? sanitizeText(raw.previousIp, MAX_DEVICE_IP_LENGTH)
			: undefined;
	const batchCount =
		typeof raw.batchCount === "number" &&
		Number.isFinite(raw.batchCount) &&
		Math.trunc(raw.batchCount) > 1
			? Math.trunc(raw.batchCount)
			: undefined;

	return {
		macAddress,
		...(hostname ? { hostname } : {}),
		...(iface ? { interface: iface } : {}),
		...(ipAddress ? { ipAddress } : {}),
		...(previousIp ? { previousIp } : {}),
		...(batchCount !== undefined ? { batchCount } : {}),
	};
}

/**
 * Formats a device notification description using the single DRY device
 * display-name resolver (saved nickname -> router hostname -> `"Unknown Device"`).
 */
export function formatDeviceNotificationDescription(
	type: DeviceNotificationType,
	context: NotificationDeviceContext,
	labels?: Readonly<Record<string, string>>,
): string {
	const displayName = resolveDeviceDisplayName({
		macAddress: context.macAddress,
		hostname: context.hostname,
		labels,
	});

	switch (type) {
		case "device_joined":
			return context.interface
				? `${displayName} joined on ${formatInterfaceActivityLabel(context.interface)}.`
				: `${displayName} joined the network.`;
		case "device_left":
			return `${displayName} left the network.`;
		case "device_ip_changed":
			return `${displayName} moved from ${context.previousIp?.trim() || "previous IP"} to ${context.ipAddress?.trim() || "new IP"}.`;
		case "unknown_device":
			if (context.batchCount !== undefined && context.batchCount > 1) {
				return `${displayName} and ${context.batchCount - 1} more`;
			}
			return `${displayName} (${normalizeMac(context.macAddress) || context.macAddress})`;
	}
}

function extractLegacyNotificationMac(notification: AppNotification): string | undefined {
	if (notification.target?.view === "devices" && notification.target.deviceMac) {
		return normalizeMac(notification.target.deviceMac);
	}
	if (notification.detail) {
		const detailMatch = notification.detail.match(MAC_EXTRACT_PATTERN);
		if (detailMatch?.[1]) {
			return normalizeMac(detailMatch[1]);
		}
	}
	const descMatch = notification.description.match(MAC_EXTRACT_PATTERN);
	if (descMatch?.[1]) {
		return normalizeMac(descMatch[1]);
	}
	return undefined;
}

function findLegacyDescriptionSuffixIndex(
	type: DeviceNotificationType,
	description: string,
): number {
	switch (type) {
		case "device_joined": {
			const joinedOnIdx = description.lastIndexOf(" joined on ");
			return joinedOnIdx > 0 ? joinedOnIdx : description.lastIndexOf(" joined ");
		}
		case "device_left":
			return description.lastIndexOf(" left ");
		case "device_ip_changed": {
			const movedIdx = description.lastIndexOf(" moved from ");
			return movedIdx > 0 ? movedIdx : description.lastIndexOf(" changed IP from ");
		}
		case "unknown_device":
			return description.endsWith(" more")
				? description.lastIndexOf(" and ")
				: description.lastIndexOf(" (");
	}
}

/**
 * Resolves the display description for a notification against the current
 * MAC-keyed device nickname map so both newly created notifications and
 * previously stored notifications stay in sync when nicknames are added,
 * edited, or removed.
 */
export function resolveNotificationDescription(
	notification: AppNotification,
	labels: Readonly<Record<string, string>>,
): string {
	if (!isDeviceNotificationType(notification.type)) {
		return notification.description;
	}

	if (notification.device) {
		return formatDeviceNotificationDescription(notification.type, notification.device, labels);
	}

	const legacyMac = extractLegacyNotificationMac(notification);
	if (!legacyMac) {
		return notification.description;
	}

	const nickname = getDeviceLabel(labels, legacyMac)?.trim();
	if (!nickname) {
		return notification.description;
	}

	const suffixIdx = findLegacyDescriptionSuffixIndex(notification.type, notification.description);
	if (suffixIdx <= 0) {
		return notification.description;
	}

	return `${nickname}${notification.description.slice(suffixIdx)}`;
}

function sanitizeNavigationTarget(raw: unknown): NavigationTarget | undefined {
	if (!isPlainObject(raw) || typeof raw.view !== "string") {
		return undefined;
	}

	switch (raw.view) {
		case "overview":
			return { view: "overview" };
		case "devices": {
			const tab =
				typeof raw.tab === "string" && VALID_DEVICES_TABS.has(raw.tab)
					? (raw.tab as DevicesSubTab)
					: undefined;
			const deviceMac =
				typeof raw.deviceMac === "string" && normalizeMac(raw.deviceMac).length > 0
					? normalizeMac(raw.deviceMac).slice(0, 32)
					: undefined;
			const bandFilter =
				typeof raw.bandFilter === "string" && VALID_BAND_FILTERS.has(raw.bandFilter)
					? (raw.bandFilter as "all" | DeviceInterface)
					: undefined;
			return {
				view: "devices",
				...(tab ? { tab } : {}),
				...(deviceMac ? { deviceMac } : {}),
				...(bandFilter ? { bandFilter } : {}),
			};
		}
		case "wifi": {
			const tab =
				typeof raw.tab === "string" && VALID_WIFI_TABS.has(raw.tab)
					? (raw.tab as WifiSubTab)
					: undefined;
			return { view: "wifi", ...(tab ? { tab } : {}) };
		}
		case "parental": {
			const tab =
				typeof raw.tab === "string" && VALID_PARENTAL_TABS.has(raw.tab)
					? (raw.tab as ParentalSubTab)
					: undefined;
			return { view: "parental", ...(tab ? { tab } : {}) };
		}
		case "system": {
			const tab =
				typeof raw.tab === "string" && VALID_SYSTEM_TABS.has(raw.tab)
					? (raw.tab as SystemSubTab)
					: undefined;
			return { view: "system", ...(tab ? { tab } : {}) };
		}
		default:
			return undefined;
	}
}

/**
 * Maps a fine-grained `NotificationType` to its user-configurable `NotificationCategory`.
 */
export function getNotificationCategory(type: NotificationType): NotificationCategory {
	switch (type) {
		case "unknown_device":
			return "unknown_device";
		case "wan_offline":
		case "wan_restored":
			return "wan";
		case "device_joined":
		case "device_left":
		case "device_ip_changed":
			return "device_activity";
		case "app_update":
			return "app_update";
		case "pon_los":
			return "pon_los";
		case "sync_error":
			return "sync_error";
	}
}

/**
 * Maps a `NotificationType` to its acoustic `SoundCue` severity.
 */
export function getNotificationSoundCue(type: NotificationType): SoundCue {
	switch (type) {
		case "wan_offline":
		case "pon_los":
			return "critical";
		case "unknown_device":
		case "sync_error":
			return "warning";
		case "wan_restored":
			return "restored";
		case "device_joined":
		case "device_left":
		case "device_ip_changed":
		case "app_update":
			return "info";
	}
}

/**
 * Returns `true` when the given `NotificationCategory` is applicable for the
 * connected router's capability matrix (e.g. `pon_los` requires `ponOptical`).
 */
export function isNotificationCategorySupported(
	category: NotificationCategory,
	capabilities?: RouterCapabilities | null,
): boolean {
	if (!capabilities) {
		return true;
	}
	if (category === "pon_los") {
		return capabilities.ponOptical;
	}
	return true;
}

/**
 * Returns `true` when the given `NotificationCategory` is enabled in `prefs`.
 */
export function isNotificationCategoryEnabled(
	category: NotificationCategory,
	prefs: NotificationPreferences,
): boolean {
	switch (category) {
		case "unknown_device":
			return prefs.notifyUnknownDevice;
		case "wan":
			return prefs.notifyWan;
		case "pon_los":
			return prefs.notifyPonLos;
		case "app_update":
			return prefs.notifyAppUpdate;
		case "sync_error":
			return prefs.notifySyncError;
		case "device_activity":
			return prefs.notifyDeviceActivity;
	}
}

function sanitizeStoredNotification(raw: unknown): AppNotification | null {
	if (!isPlainObject(raw)) {
		return null;
	}

	const { id, type, title, description, detail, timestamp, read, target, device } = raw;
	if (
		typeof id !== "string" ||
		!isNotificationType(type) ||
		typeof title !== "string" ||
		typeof description !== "string" ||
		typeof timestamp !== "number" ||
		!Number.isFinite(timestamp) ||
		timestamp <= 0 ||
		typeof read !== "boolean"
	) {
		return null;
	}

	const sanitizedId = sanitizeText(id, MAX_ID_LENGTH);
	const sanitizedTitle = sanitizeText(title, MAX_TITLE_LENGTH);
	const sanitizedDescription = sanitizeText(description, MAX_DESCRIPTION_LENGTH);
	if (sanitizedId.length === 0 || sanitizedTitle.length === 0) {
		return null;
	}

	const sanitizedDetail =
		typeof detail === "string" ? sanitizeText(detail, MAX_DETAIL_LENGTH) : undefined;
	const sanitizedTarget = sanitizeNavigationTarget(target);
	const sanitizedDevice = sanitizeDeviceContext(device);

	return {
		id: sanitizedId,
		type,
		category: getNotificationCategory(type),
		title: sanitizedTitle,
		description: sanitizedDescription,
		...(sanitizedDetail ? { detail: sanitizedDetail } : {}),
		timestamp: Math.trunc(timestamp),
		read,
		...(sanitizedTarget ? { target: sanitizedTarget } : {}),
		...(sanitizedDevice ? { device: sanitizedDevice } : {}),
	};
}

/**
 * Reads persisted notifications (newest first, capped at `MAX_NOTIFICATIONS`)
 * from the active storage scope. Ignores malformed entries safely.
 */
export function readNotifications(): AppNotification[] {
	try {
		const raw = getScopedStorageItem(NOTIFICATIONS_STORAGE_KEY);
		if (!raw) {
			return [];
		}

		const parsed: unknown = JSON.parse(raw);
		if (!Array.isArray(parsed)) {
			return [];
		}

		const items: AppNotification[] = [];
		const seenIds = new Set<string>();
		for (const entry of parsed) {
			const clean = sanitizeStoredNotification(entry);
			if (clean && !seenIds.has(clean.id)) {
				seenIds.add(clean.id);
				items.push(clean);
				if (items.length >= MAX_NOTIFICATIONS) {
					break;
				}
			}
		}
		return items;
	} catch {
		return [];
	}
}

/**
 * Persists notifications (bounded at `MAX_NOTIFICATIONS`) to the active storage scope.
 */
export function writeNotifications(notifications: readonly AppNotification[]): void {
	try {
		if (notifications.length === 0) {
			removeScopedStorageItem(NOTIFICATIONS_STORAGE_KEY);
			return;
		}
		const bounded = notifications.slice(0, MAX_NOTIFICATIONS);
		setScopedStorageItem(NOTIFICATIONS_STORAGE_KEY, JSON.stringify(bounded));
	} catch {
		// Ignore storage quota or private-mode errors.
	}
}

/**
 * Normalizes a partial/unknown notification preferences object onto
 * `DEFAULT_NOTIFICATION_PREFS`, rejecting invalid values cleanly.
 */
export function sanitizeNotificationPrefs(raw: unknown): NotificationPreferences {
	if (!isPlainObject(raw)) {
		return { ...DEFAULT_NOTIFICATION_PREFS };
	}

	return {
		soundEnabled:
			typeof raw.soundEnabled === "boolean"
				? raw.soundEnabled
				: DEFAULT_NOTIFICATION_PREFS.soundEnabled,
		soundVolume: isSoundVolume(raw.soundVolume)
			? raw.soundVolume
			: DEFAULT_NOTIFICATION_PREFS.soundVolume,
		soundStyle: isSoundStyle(raw.soundStyle)
			? raw.soundStyle
			: DEFAULT_NOTIFICATION_PREFS.soundStyle,
		notifyUnknownDevice:
			typeof raw.notifyUnknownDevice === "boolean"
				? raw.notifyUnknownDevice
				: DEFAULT_NOTIFICATION_PREFS.notifyUnknownDevice,
		notifyWan:
			typeof raw.notifyWan === "boolean" ? raw.notifyWan : DEFAULT_NOTIFICATION_PREFS.notifyWan,
		notifyPonLos:
			typeof raw.notifyPonLos === "boolean"
				? raw.notifyPonLos
				: DEFAULT_NOTIFICATION_PREFS.notifyPonLos,
		notifyAppUpdate:
			typeof raw.notifyAppUpdate === "boolean"
				? raw.notifyAppUpdate
				: DEFAULT_NOTIFICATION_PREFS.notifyAppUpdate,
		notifySyncError:
			typeof raw.notifySyncError === "boolean"
				? raw.notifySyncError
				: DEFAULT_NOTIFICATION_PREFS.notifySyncError,
		notifyDeviceActivity:
			typeof raw.notifyDeviceActivity === "boolean"
				? raw.notifyDeviceActivity
				: DEFAULT_NOTIFICATION_PREFS.notifyDeviceActivity,
	};
}

/**
 * Strictly validates a full `NotificationPreferences` payload (used by Local Backup import).
 * Returns `null` with an error message when any field has an invalid type or enum value.
 */
export function validateNotificationPrefs(
	raw: unknown,
):
	| { readonly valid: true; readonly value: NotificationPreferences }
	| { readonly valid: false; readonly error: string } {
	if (!isPlainObject(raw)) {
		return { valid: false, error: "Backup preference `notifications` must be an object." };
	}

	if (
		typeof raw.soundEnabled !== "boolean" ||
		typeof raw.notifyUnknownDevice !== "boolean" ||
		typeof raw.notifyWan !== "boolean" ||
		typeof raw.notifyPonLos !== "boolean" ||
		typeof raw.notifyAppUpdate !== "boolean" ||
		typeof raw.notifySyncError !== "boolean" ||
		typeof raw.notifyDeviceActivity !== "boolean"
	) {
		return {
			valid: false,
			error: "Backup notification toggle preferences must be true or false.",
		};
	}

	if (!isSoundVolume(raw.soundVolume)) {
		return {
			valid: false,
			error: 'Backup notification `soundVolume` must be "low", "medium", or "high".',
		};
	}

	if (!isSoundStyle(raw.soundStyle)) {
		return {
			valid: false,
			error: 'Backup notification `soundStyle` must be "console", "soft", or "crisp".',
		};
	}

	return {
		valid: true,
		value: {
			soundEnabled: raw.soundEnabled,
			soundVolume: raw.soundVolume,
			soundStyle: raw.soundStyle,
			notifyUnknownDevice: raw.notifyUnknownDevice,
			notifyWan: raw.notifyWan,
			notifyPonLos: raw.notifyPonLos,
			notifyAppUpdate: raw.notifyAppUpdate,
			notifySyncError: raw.notifySyncError,
			notifyDeviceActivity: raw.notifyDeviceActivity,
		},
	};
}

/**
 * Reads persisted notification preferences from the active storage scope,
 * falling back to `DEFAULT_NOTIFICATION_PREFS` if missing or malformed.
 */
export function readNotificationPrefs(): NotificationPreferences {
	try {
		const raw = getScopedStorageItem(NOTIFICATION_PREFS_STORAGE_KEY);
		if (!raw) {
			return { ...DEFAULT_NOTIFICATION_PREFS };
		}
		const parsed: unknown = JSON.parse(raw);
		return sanitizeNotificationPrefs(parsed);
	} catch {
		return { ...DEFAULT_NOTIFICATION_PREFS };
	}
}

/**
 * Persists notification preferences to the active storage scope.
 */
export function writeNotificationPrefs(prefs: NotificationPreferences): void {
	try {
		setScopedStorageItem(
			NOTIFICATION_PREFS_STORAGE_KEY,
			JSON.stringify(sanitizeNotificationPrefs(prefs)),
		);
	} catch {
		// Ignore storage quota or private-mode errors.
	}
}

/**
 * Builds a sanitized `AppNotification` from partial input fields.
 */
export function createNotification(input: NewNotificationInput): AppNotification {
	const timestamp =
		typeof input.timestamp === "number" && Number.isFinite(input.timestamp) && input.timestamp > 0
			? Math.trunc(input.timestamp)
			: Date.now();
	const id = sanitizeText(
		input.id ?? `${timestamp}-${input.type}-${Math.random().toString(36).slice(2, 8)}`,
		MAX_ID_LENGTH,
	);
	const title = sanitizeText(input.title, MAX_TITLE_LENGTH) || "Router notification";
	const detail = input.detail ? sanitizeText(input.detail, MAX_DETAIL_LENGTH) : undefined;
	const target = input.target ? sanitizeNavigationTarget(input.target) : undefined;
	const device = input.device ? sanitizeDeviceContext(input.device) : undefined;
	const rawDescription = sanitizeText(input.description, MAX_DESCRIPTION_LENGTH);
	const description =
		rawDescription ||
		(device && isDeviceNotificationType(input.type)
			? sanitizeText(
					formatDeviceNotificationDescription(input.type, device),
					MAX_DESCRIPTION_LENGTH,
				)
			: "");

	return {
		id,
		type: input.type,
		category: getNotificationCategory(input.type),
		title,
		description,
		...(detail ? { detail } : {}),
		timestamp,
		read: Boolean(input.read),
		...(target ? { target } : {}),
		...(device ? { device } : {}),
	};
}

/**
 * Purely prepends a notification (newest first), deduplicating by `id` (moving
 * an existing matching `id` to the front with updated fields) and enforcing
 * the `maxItems` cap (`MAX_NOTIFICATIONS = 50`).
 */
export function appendNotification(
	existing: readonly AppNotification[],
	incoming: AppNotification,
	maxItems: number = MAX_NOTIFICATIONS,
): AppNotification[] {
	const limit = Math.max(0, Math.floor(maxItems));
	if (limit === 0) {
		return [];
	}

	const filtered = existing.filter((item) => item.id !== incoming.id);
	return [incoming, ...filtered].slice(0, limit);
}

/**
 * Purely marks a single notification as read by `id`.
 */
export function markNotificationReadById(
	existing: readonly AppNotification[],
	id: string,
): AppNotification[] {
	let changed = false;
	const next = existing.map((item) => {
		if (item.id === id && !item.read) {
			changed = true;
			return { ...item, read: true };
		}
		return item;
	});
	return changed ? next : [...existing];
}

/**
 * Purely marks all notifications as read.
 */
export function markAllNotificationsAsRead(
	existing: readonly AppNotification[],
): AppNotification[] {
	let changed = false;
	const next = existing.map((item) => {
		if (!item.read) {
			changed = true;
			return { ...item, read: true };
		}
		return item;
	});
	return changed ? next : [...existing];
}
