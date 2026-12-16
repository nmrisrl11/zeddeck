import { useSyncExternalStore } from "react";

import { MAX_DEVICE_NICKNAME_LENGTH, stripControlChars } from "@/lib/validators";

const STORAGE_KEY = "zeddeck.deviceLabels.v1";

export const MAX_DEVICE_LABEL_LENGTH = MAX_DEVICE_NICKNAME_LENGTH;

const EMPTY_LABELS: Record<string, string> = Object.freeze({});

const listeners = new Set<() => void>();

let cachedRaw: string | null | undefined;
let cachedSnapshot: Record<string, string> = EMPTY_LABELS;

/**
 * Normalizes a MAC address for consistent localStorage key lookup.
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

function handleStorageEvent(event: StorageEvent): void {
	if (event.key !== null && event.key !== STORAGE_KEY) {
		return;
	}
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
	if (typeof window === "undefined") {
		return EMPTY_LABELS;
	}

	let raw: string | null;
	try {
		raw = window.localStorage.getItem(STORAGE_KEY);
	} catch {
		return cachedSnapshot;
	}

	if (raw === cachedRaw) {
		return cachedSnapshot;
	}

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

	if (typeof window !== "undefined") {
		try {
			if (entries.length === 0) {
				window.localStorage.removeItem(STORAGE_KEY);
				cachedRaw = null;
			} else {
				const serialized = JSON.stringify(frozen);
				window.localStorage.setItem(STORAGE_KEY, serialized);
				cachedRaw = serialized;
			}
		} catch {
			// Ignore storage quota or access errors; keep in-memory cache consistent.
			cachedRaw = entries.length === 0 ? null : JSON.stringify(frozen);
		}
	}

	cachedSnapshot = frozen;
	notifyListeners();
}

function hasOwnKey(record: Record<string, string>, key: string): boolean {
	return Object.prototype.hasOwnProperty.call(record, key);
}

/**
 * Looks up a saved friendly nickname for a MAC address in a label map.
 */
export function getDeviceLabel(labels: Record<string, string>, mac: string): string | undefined {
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
