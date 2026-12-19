import { useSyncExternalStore } from "react";

import {
	getScopedStorageItem,
	getStorageScope,
	removeScopedStorageItem,
	setScopedStorageItem,
	subscribeStorageScope,
	type StorageScope,
} from "@/lib/storage-scope";
import { MAX_DEVICE_NICKNAME_LENGTH, stripControlChars } from "@/lib/validators";

const STORAGE_KEY = "zeddeck.deviceLabels.v1";

export const MAX_DEVICE_LABEL_LENGTH = MAX_DEVICE_NICKNAME_LENGTH;

const EMPTY_LABELS: Record<string, string> = Object.freeze({});

const listeners = new Set<() => void>();

let cachedScope: StorageScope | undefined;
let cachedRaw: string | null | undefined;
let cachedSnapshot: Record<string, string> = EMPTY_LABELS;

/**
 * Normalizes a MAC address for consistent scoped storage key lookup.
 */
export function normalizeMac(mac: string): string {
	return mac.trim().toUpperCase();
}

function sanitizeLabel(label: string): string {
	return stripControlChars(label).trim().slice(0, MAX_DEVICE_LABEL_LENGTH);
}

function notifyListeners(): void {
	for (const listener of listeners) {
		listener();
	}
}

/**
 * Invalidates the in-memory label snapshot cache and notifies subscribed React trees
 * so labels re-read cleanly from the currently active storage scope.
 */
export function refreshDeviceLabels(): void {
	cachedScope = undefined;
	cachedRaw = undefined;
	notifyListeners();
}

subscribeStorageScope(refreshDeviceLabels);

function handleStorageEvent(event: StorageEvent): void {
	if (getStorageScope() !== "live") {
		return;
	}
	if (event.key !== null && event.key !== STORAGE_KEY) {
		return;
	}
	cachedScope = undefined;
	cachedRaw = undefined;
	notifyListeners();
}

function subscribe(listener: () => void): () => void {
	listeners.add(listener);
	if (listeners.size === 1 && typeof window !== "undefined") {
		window.addEventListener("storage", handleStorageEvent);
	}

	return () => {
		listeners.delete(listener);
		if (listeners.size === 0 && typeof window !== "undefined") {
			window.removeEventListener("storage", handleStorageEvent);
		}
	};
}

function parseStoredLabels(raw: string | null): Record<string, string> {
	if (!raw) {
		return EMPTY_LABELS;
	}

	try {
		const parsed: unknown = JSON.parse(raw);
		if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
			return EMPTY_LABELS;
		}

		const next: Record<string, string> = {};
		let hasEntries = false;
		for (const [rawMac, rawLabel] of Object.entries(parsed as Record<string, unknown>)) {
			if (typeof rawLabel !== "string") {
				continue;
			}
			const mac = normalizeMac(rawMac);
			const label = sanitizeLabel(rawLabel);
			if (mac && label) {
				next[mac] = label;
				hasEntries = true;
			}
		}

		return hasEntries ? Object.freeze(next) : EMPTY_LABELS;
	} catch {
		return EMPTY_LABELS;
	}
}

function getSnapshot(): Record<string, string> {
	const scope = getStorageScope();
	const raw = getScopedStorageItem(STORAGE_KEY);

	if (scope === cachedScope && raw === cachedRaw) {
		return cachedSnapshot;
	}

	cachedScope = scope;
	cachedRaw = raw;
	cachedSnapshot = parseStoredLabels(raw);
	return cachedSnapshot;
}

function getServerSnapshot(): Record<string, string> {
	return EMPTY_LABELS;
}

function writeSnapshot(next: Record<string, string>): void {
	const entries = Object.keys(next);
	const frozen = entries.length === 0 ? EMPTY_LABELS : Object.freeze(next);
	const scope = getStorageScope();

	if (entries.length === 0) {
		removeScopedStorageItem(STORAGE_KEY);
		cachedRaw = null;
	} else {
		const serialized = JSON.stringify(frozen);
		setScopedStorageItem(STORAGE_KEY, serialized);
		cachedRaw = serialized;
	}

	cachedScope = scope;
	cachedSnapshot = frozen;
	notifyListeners();
}

function hasOwnKey(record: Readonly<Record<string, string>>, key: string): boolean {
	return Object.prototype.hasOwnProperty.call(record, key);
}

/**
 * Reads the current MAC-keyed device nickname map from the active storage scope
 * (live `localStorage` or ephemeral demo memory map).
 */
export function readDeviceLabels(): Readonly<Record<string, string>> {
	return getSnapshot();
}

/**
 * Looks up a saved friendly nickname for a MAC address in a label map.
 */
export function getDeviceLabel(
	labels: Readonly<Record<string, string>>,
	mac: string,
): string | undefined {
	const key = normalizeMac(mac);
	if (!key || !hasOwnKey(labels, key)) {
		return undefined;
	}
	return labels[key];
}

/**
 * Persists a friendly local nickname for a MAC address.
 * Strips control characters, trims whitespace, clamps to 32 characters,
 * and removes the entry if empty.
 */
export function setDeviceLabel(mac: string, label: string): void {
	const key = normalizeMac(mac);
	if (!key) {
		return;
	}

	const sanitized = sanitizeLabel(label);
	if (!sanitized) {
		removeDeviceLabel(key);
		return;
	}

	const current = getSnapshot();
	if (hasOwnKey(current, key) && current[key] === sanitized) {
		return;
	}

	writeSnapshot({ ...current, [key]: sanitized });
}

/**
 * Removes a saved friendly nickname for a MAC address.
 */
export function removeDeviceLabel(mac: string): void {
	const key = normalizeMac(mac);
	if (!key) {
		return;
	}

	const current = getSnapshot();
	if (!hasOwnKey(current, key)) {
		return;
	}

	const next: Record<string, string> = { ...current };
	delete next[key];
	writeSnapshot(next);
}

export interface UseDeviceLabelsResult {
	labels: Record<string, string>;
	setLabel: (mac: string, label: string) => void;
	removeLabel: (mac: string) => void;
}

/**
 * Subscribes to local MAC-keyed device nicknames without effect-based state mirroring.
 */
export function useDeviceLabels(): UseDeviceLabelsResult {
	const labels = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

	return {
		labels,
		setLabel: setDeviceLabel,
		removeLabel: removeDeviceLabel,
	};
}
