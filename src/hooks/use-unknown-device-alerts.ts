import { useEffect, useRef, useSyncExternalStore } from "react";

import { normalizeMac } from "@/lib/device-labels";
import {
	getScopedStorageItem,
	getStorageScope,
	removeScopedStorageItem,
	setScopedStorageItem,
	subscribeStorageScope,
	type StorageScope,
} from "@/lib/storage-scope";
import {
	getNativeNotificationStatus,
	isTauriRuntime,
	sendNativeNotification,
} from "@/lib/tauri-api";
import { useRouterStore } from "@/stores/router-store";
import type { ConnectedDevice } from "@/types/router";

/**
 * Local storage key for non-sensitive known device MAC addresses.
 * Never stores credentials, passwords, or router tokens.
 */
export const KNOWN_MACS_STORAGE_KEY = "zeddeck.knownMacs.v1";

/**
 * Reads the persisted set of normalized MAC addresses from the active storage scope.
 */
export function readKnownMacs(): Set<string> {
	try {
		const raw = getScopedStorageItem(KNOWN_MACS_STORAGE_KEY);
		if (!raw) {
			return new Set<string>();
		}

		const parsed: unknown = JSON.parse(raw);
		if (!Array.isArray(parsed)) {
			return new Set<string>();
		}

		const result = new Set<string>();
		for (const entry of parsed) {
			if (typeof entry !== "string") {
				continue;
			}
			const normalized = normalizeMac(entry);
			if (normalized.length > 0) {
				result.add(normalized);
			}
		}
		return result;
	} catch {
		return new Set<string>();
	}
}

/**
 * Persists a deduplicated, sorted list of normalized MAC addresses to the active storage scope.
 */
export function writeKnownMacs(macs: Iterable<string>): void {
	const unique = new Set<string>();
	for (const mac of macs) {
		const normalized = normalizeMac(mac);
		if (normalized.length > 0) {
			unique.add(normalized);
		}
	}

	if (unique.size === 0) {
		removeScopedStorageItem(KNOWN_MACS_STORAGE_KEY);
		return;
	}
	const sorted = Array.from(unique).sort();
	setScopedStorageItem(KNOWN_MACS_STORAGE_KEY, JSON.stringify(sorted));
}

/**
 * Removes all persisted known MAC addresses from the active storage scope.
 */
export function clearKnownMacs(): void {
	removeScopedStorageItem(KNOWN_MACS_STORAGE_KEY);
}

/**
 * Requests desktop notification permission.
 * Uses native OS notification status when running inside Tauri, falling back
 * to the browser/WebView `Notification` API outside the desktop shell.
 */
export async function requestNotificationPermission(): Promise<
	NotificationPermission | "unsupported"
> {
	if (isTauriRuntime()) {
		try {
			const status = await getNativeNotificationStatus();
			if (!status.supported) {
				return "unsupported";
			}
			if (status.permission === "granted" || status.permission === "denied") {
				return status.permission;
			}
			return "default";
		} catch {
			// Fall through to WebView Notification API if native check fails.
		}
	}

	if (
		typeof window === "undefined" ||
		!("Notification" in window) ||
		typeof window.Notification !== "function"
	) {
		return "unsupported";
	}

	if (window.Notification.permission !== "default") {
		return window.Notification.permission;
	}

	try {
		return await window.Notification.requestPermission();
	} catch {
		return window.Notification.permission;
	}
}

function sendWebViewNotification(title: string, body: string, tag?: string): boolean {
	if (
		typeof window === "undefined" ||
		!("Notification" in window) ||
		typeof window.Notification !== "function" ||
		window.Notification.permission !== "granted"
	) {
		return false;
	}

	try {
		new window.Notification(title, {
			body,
			...(tag ? { tag } : {}),
		});
		return true;
	} catch {
		// Some WebView runtimes disallow Notification construction even when exposed.
		return false;
	}
}

/**
 * Dispatches a local desktop notification.
 * Prefers the Rust `send_native_notification` IPC command when running in Tauri,
 * gracefully falling back to the browser `Notification` API in non-Tauri / E2E mode.
 */
export async function sendDesktopNotification(
	title: string,
	body: string,
	tag?: string,
): Promise<boolean> {
	if (isTauriRuntime()) {
		try {
			return await sendNativeNotification(title, body);
		} catch {
			// Fall back to WebView Notification API if native dispatch fails.
		}
	}

	return sendWebViewNotification(title, body, tag);
}

function notifyUnknownDevices(devices: readonly ConnectedDevice[]): void {
	if (devices.length === 0) {
		return;
	}

	const title =
		devices.length === 1
			? "New device joined your network"
			: `${devices.length} new devices joined your network`;

	const first = devices[0];
	const firstName = first.hostname.trim() || first.macAddress;
	const body =
		devices.length === 1
			? `${firstName} (${first.macAddress})`
			: `${firstName} and ${devices.length - 1} more (${devices.map((d) => d.macAddress).join(", ")})`;

	void sendDesktopNotification(title, body, "zeddeck-unknown-device");
}

/**
 * Monitors connected router devices across dashboard polls and alerts when
 * previously unseen MAC addresses join the LAN/Wi-Fi.
 *
 * Behavior:
 * - On the first dashboard snapshot after connecting (or whenever the known-MAC
 *   store is empty), silently seeds all currently connected MAC addresses.
 * - On subsequent snapshots within the session, any brand-new MAC addresses are
 *   added to `zeddeck.knownMacs.v1`. When `unknownDeviceAlerts` is enabled, they
 *   are recorded in the router store for the in-app banner and trigger a native
 *   OS desktop notification (via Rust IPC in Tauri, falling back to browser Notification).
 */
function getServerStorageScope(): StorageScope {
	return "live";
}

export function useUnknownDeviceAlerts(): void {
	const isConnected = useRouterStore((state) => state.connection.status === "connected");
	const dashboard = useRouterStore((state) => state.dashboard);
	const unknownDeviceAlerts = useRouterStore((state) => state.unknownDeviceAlerts);
	const recordUnknownDevices = useRouterStore((state) => state.recordUnknownDevices);
	const storageScope = useSyncExternalStore(
		subscribeStorageScope,
		getStorageScope,
		getServerStorageScope,
	);

	const hasSeededSessionRef = useRef(false);
	const lastScopeRef = useRef<StorageScope>(storageScope);

	useEffect(() => {
		if (lastScopeRef.current !== storageScope) {
			lastScopeRef.current = storageScope;
			hasSeededSessionRef.current = false;
		}

		if (!isConnected) {
			hasSeededSessionRef.current = false;
			return;
		}

		if (!dashboard) {
			return;
		}

		const knownMacs = readKnownMacs();

		if (!hasSeededSessionRef.current || knownMacs.size === 0) {
			let updated = false;
			for (const device of dashboard.devices) {
				const mac = normalizeMac(device.macAddress);
				if (mac.length > 0 && !knownMacs.has(mac)) {
					knownMacs.add(mac);
					updated = true;
				}
			}
			if (updated || knownMacs.size > 0) {
				writeKnownMacs(knownMacs);
			}
			hasSeededSessionRef.current = true;
			return;
		}

		const unseenDevices: ConnectedDevice[] = [];
		const seenInBatch = new Set<string>();

		for (const device of dashboard.devices) {
			const mac = normalizeMac(device.macAddress);
			if (mac.length === 0 || knownMacs.has(mac) || seenInBatch.has(mac)) {
				continue;
			}
			seenInBatch.add(mac);
			knownMacs.add(mac);
			unseenDevices.push(device);
		}

		if (unseenDevices.length === 0) {
			return;
		}

		writeKnownMacs(knownMacs);

		if (unknownDeviceAlerts) {
			recordUnknownDevices(unseenDevices);
			notifyUnknownDevices(unseenDevices);
		}
	}, [isConnected, dashboard, unknownDeviceAlerts, recordUnknownDevices, storageScope]);
}
