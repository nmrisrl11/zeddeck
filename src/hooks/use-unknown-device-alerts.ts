import { useEffect, useRef, useSyncExternalStore } from "react";

import { resolveDeviceDisplayName } from "@/lib/device-display";
import { normalizeMac } from "@/lib/device-labels";
import { getStorageScope, subscribeStorageScope, type StorageScope } from "@/lib/storage-scope";
import {
	clearKnownMacs,
	KNOWN_MACS_STORAGE_KEY,
	readKnownMacs,
	sendDesktopNotification,
	writeKnownMacs,
} from "@/lib/unknown-device-alerts";
import { useRouterStore } from "@/stores/router-store";
import type { ConnectedDevice } from "@/types/router";

export {
	clearKnownMacs,
	KNOWN_MACS_STORAGE_KEY,
	readKnownMacs,
	sendDesktopNotification,
	writeKnownMacs,
};

const MAX_KNOWN_MACS = 1_000;

function boundKnownMacs(
	knownMacs: ReadonlySet<string>,
	activeDevices: readonly ConnectedDevice[],
): Set<string> {
	if (knownMacs.size <= MAX_KNOWN_MACS) {
		return new Set(knownMacs);
	}

	const bounded = new Set<string>();
	for (const device of activeDevices) {
		const mac = normalizeMac(device.macAddress);
		if (mac.length > 0) {
			bounded.add(mac);
			if (bounded.size >= MAX_KNOWN_MACS) {
				return bounded;
			}
		}
	}

	const existing = Array.from(knownMacs);
	for (let idx = existing.length - 1; idx >= 0 && bounded.size < MAX_KNOWN_MACS; idx -= 1) {
		bounded.add(existing[idx]);
	}

	return bounded;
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
	const firstName = resolveDeviceDisplayName({
		macAddress: first.macAddress,
		hostname: first.hostname,
	});
	const body =
		devices.length === 1
			? `${firstName} (${first.macAddress})`
			: `${firstName} and ${devices.length - 1} more (${devices.map((d) => d.macAddress).join(", ")})`;

	void sendDesktopNotification(title, body, "zeddeck-unknown-device");
}

function getServerStorageScope(): StorageScope {
	return "live";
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
 *   are recorded in the Notification Center (with optional sound cue) and trigger
 *   a native OS desktop notification (via Rust IPC in Tauri, falling back to
 *   browser Notification).
 */
export function useUnknownDeviceAlerts(): void {
	const isConnected = useRouterStore((state) => state.connection.status === "connected");
	const dashboard = useRouterStore((state) => state.dashboard);
	const unknownDeviceAlerts = useRouterStore(
		(state) => state.unknownDeviceAlerts && state.notificationPrefs.notifyUnknownDevice,
	);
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
				writeKnownMacs(boundKnownMacs(knownMacs, dashboard.devices));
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

		writeKnownMacs(boundKnownMacs(knownMacs, dashboard.devices));

		if (unknownDeviceAlerts) {
			recordUnknownDevices(unseenDevices);
			notifyUnknownDevices(unseenDevices);
		}
	}, [isConnected, dashboard, unknownDeviceAlerts, recordUnknownDevices, storageScope]);
}
