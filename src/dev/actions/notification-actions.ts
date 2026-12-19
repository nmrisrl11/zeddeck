import { ensureDemoConnected } from "@/dev/actions/session-actions";
import { UNKNOWN_SAMPLE_DEVICES } from "@/dev/scenarios/events";
import {
	appendDeviceEvents,
	type DeviceActivityEvent,
	type DeviceEventType,
	writeDeviceEvents,
} from "@/lib/device-events";
import { normalizeMac, readDeviceLabels } from "@/lib/device-labels";
import type { SoundCue } from "@/lib/notification-sound";
import {
	formatDeviceNotificationDescription,
	type AppNotification,
	type NewNotificationInput,
	type NotificationDeviceContext,
	type NotificationType,
} from "@/lib/notifications";
import { useRouterStore } from "@/stores/router-store";
import type { DeviceInterface, RouterErrorPayload } from "@/types/router";

export type SyncErrorScenarioKind = "sessionExpired" | "unreachable";

let simNotificationSeq = 1;

type SyntheticDeviceActivityNotificationType =
	| "device_joined"
	| "device_left"
	| "device_ip_changed";

interface SyntheticActivitySeed {
	readonly eventType: DeviceEventType;
	readonly macAddress: string;
	readonly hostname: string;
	readonly ipAddress: string;
	readonly previousIp?: string;
	readonly interface: DeviceInterface;
}

function getSyntheticActivitySeed(
	type: SyntheticDeviceActivityNotificationType,
	seq: number,
): SyntheticActivitySeed {
	const octet = 150 + (seq % 60);
	switch (type) {
		case "device_joined":
			return {
				eventType: "joined",
				macAddress: "02:00:00:00:01:13",
				hostname: "pixel-handset",
				ipAddress: `192.168.1.${octet}`,
				interface: "wifi_5g",
			};
		case "device_left":
			return {
				eventType: "left",
				macAddress: "02:00:00:00:02:29",
				hostname: "guest-ereader",
				ipAddress: "192.168.1.38",
				interface: "wifi_24g",
			};
		case "device_ip_changed":
			return {
				eventType: "ip_changed",
				macAddress: "02:00:00:00:01:11",
				hostname: "studio-laptop",
				ipAddress: `192.168.1.${octet}`,
				previousIp: `192.168.1.${octet - 1}`,
				interface: "wifi_5g",
			};
	}
}

function isSyntheticActivityNotificationType(
	type: NotificationType,
): type is SyntheticDeviceActivityNotificationType {
	return type === "device_joined" || type === "device_left" || type === "device_ip_changed";
}

/**
 * Pure builder producing synthetic Notification Center entries for every
 * `NotificationType` using strictly LAA MAC addresses (`02:00:00:xx:xx:xx`),
 * RFC1918 / RFC5737 documentation IPs, and the shared DRY device display-name
 * resolver (saved nickname -> router hostname -> `"Unknown Device"`).
 */
export function buildSyntheticNotificationInput(
	type: NotificationType,
	now: number = Date.now(),
	seq: number = simNotificationSeq,
	labels?: Readonly<Record<string, string>>,
): NewNotificationInput {
	const id = `sim-notif-${type}-${now}-${seq}`;
	const octet = 150 + (seq % 60);
	const hex = (seq % 250).toString(16).toUpperCase().padStart(2, "0");
	const resolvedLabels = labels ?? readDeviceLabels();

	switch (type) {
		case "unknown_device": {
			const macAddress = `02:00:00:00:FA:${hex}`;
			const device: NotificationDeviceContext = {
				macAddress,
				hostname: `guest-tablet-${seq}`,
			};
			return {
				id,
				type,
				title: "New device joined your network",
				description: formatDeviceNotificationDescription(type, device, resolvedLabels),
				detail: `192.168.1.${octet} · ExampleNet_5G`,
				timestamp: now,
				device,
				target: {
					view: "devices",
					tab: "connected",
					deviceMac: macAddress,
				},
			};
		}
		case "wan_offline":
			return {
				id,
				type,
				title: "WAN internet disconnected",
				description: "1_INTERNET_R_VID_1030 lost its internet connection.",
				detail: "PPPoE uplink down",
				timestamp: now,
				target: { view: "overview" },
			};
		case "wan_restored":
			return {
				id,
				type,
				title: "WAN internet restored",
				description: "1_INTERNET_R_VID_1030 is back online.",
				detail: "IPv4 203.0.113.42",
				timestamp: now,
				target: { view: "overview" },
			};
		case "device_joined": {
			const seed = getSyntheticActivitySeed("device_joined", seq);
			const device: NotificationDeviceContext = {
				macAddress: seed.macAddress,
				hostname: seed.hostname,
				interface: seed.interface,
				ipAddress: seed.ipAddress,
			};
			return {
				id,
				type,
				title: "Device connected",
				description: formatDeviceNotificationDescription(type, device, resolvedLabels),
				detail: `${seed.ipAddress} · ${seed.macAddress}`,
				timestamp: now,
				device,
				target: {
					view: "devices",
					tab: "connected",
					deviceMac: seed.macAddress,
				},
			};
		}
		case "device_left": {
			const seed = getSyntheticActivitySeed("device_left", seq);
			const device: NotificationDeviceContext = {
				macAddress: seed.macAddress,
				hostname: seed.hostname,
				interface: seed.interface,
				ipAddress: seed.ipAddress,
			};
			return {
				id,
				type,
				title: "Device disconnected",
				description: formatDeviceNotificationDescription(type, device, resolvedLabels),
				detail: `${seed.ipAddress} · ${seed.macAddress}`,
				timestamp: now,
				device,
				target: { view: "devices", tab: "connected" },
			};
		}
		case "device_ip_changed": {
			const seed = getSyntheticActivitySeed("device_ip_changed", seq);
			const device: NotificationDeviceContext = {
				macAddress: seed.macAddress,
				hostname: seed.hostname,
				interface: seed.interface,
				ipAddress: seed.ipAddress,
				...(seed.previousIp ? { previousIp: seed.previousIp } : {}),
			};
			return {
				id,
				type,
				title: "Device IP changed",
				description: formatDeviceNotificationDescription(type, device, resolvedLabels),
				detail: seed.macAddress,
				timestamp: now,
				device,
				target: {
					view: "devices",
					tab: "connected",
					deviceMac: seed.macAddress,
				},
			};
		}
		case "pon_los":
			return {
				id,
				type,
				title: "Fiber optical Loss of Signal (LOS)",
				description:
					"GPON transceiver reports active Loss of Signal. Check fiber patch cable and OLT uplink.",
				detail: "Rx -40.00 dBm · LOS active",
				timestamp: now,
				target: { view: "overview" },
			};
		case "app_update":
			return {
				id,
				type,
				title: "ZedDeck 1.1.0 available",
				description: "Version 1.1.0 is ready to install.",
				detail: "Current: v1.0.0",
				timestamp: now,
				target: { view: "system", tab: "updates-backup" },
			};
		case "sync_error":
			return {
				id,
				type,
				title: "Router sync failed",
				description: "Simulated gateway unreachable during background poll.",
				detail: "unreachable",
				timestamp: now,
				target: { view: "overview" },
			};
	}
}

/**
 * Triggers a synthetic notification of any `NotificationType` directly into
 * the Demo Notification Center (bypassing category mute filters so every type
 * can be verified interactively, while respecting current sound settings).
 * For device activity types, also appends a matching entry (same MAC, IP, and
 * interface) to `deviceEvents`.
 */
export function triggerSyntheticNotification(type: NotificationType): AppNotification | null {
	if (!ensureDemoConnected()) {
		return null;
	}
	const now = Date.now();
	const seq = simNotificationSeq++;

	if (isSyntheticActivityNotificationType(type)) {
		const seed = getSyntheticActivitySeed(type, seq);
		const evt: DeviceActivityEvent = {
			id: `sim-${seed.eventType}-${now}-${seq}`,
			type: seed.eventType,
			timestamp: now,
			macAddress: seed.macAddress,
			hostname: seed.hostname,
			ipAddress: seed.ipAddress,
			...(seed.previousIp ? { previousIp: seed.previousIp } : {}),
			interface: seed.interface,
		};
		const merged = appendDeviceEvents(useRouterStore.getState().deviceEvents, [evt]);
		writeDeviceEvents(merged);
		useRouterStore.setState({ deviceEvents: merged });
	}

	const input = buildSyntheticNotificationInput(type, now, seq);
	return useRouterStore.getState().pushNotification(input, { ignoreCategoryFilter: true });
}

/**
 * Triggers either a single unknown-device notification or a 3-device batch
 * notification into the Demo Notification Center.
 */
export function triggerUnknownDeviceBatchNotification(count: 1 | 3): AppNotification | null {
	if (count === 1) {
		return triggerSyntheticNotification("unknown_device");
	}
	if (!ensureDemoConnected()) {
		return null;
	}
	const now = Date.now();
	const seq = simNotificationSeq++;
	const sample = UNKNOWN_SAMPLE_DEVICES.slice(0, 3);
	const first = sample[0];
	const labels = readDeviceLabels();
	const device: NotificationDeviceContext = {
		macAddress: normalizeMac(first.macAddress),
		...(first.hostname.trim() ? { hostname: first.hostname.trim() } : {}),
		batchCount: sample.length,
	};

	return useRouterStore.getState().pushNotification(
		{
			id: `sim-notif-unknown-batch-${now}-${seq}`,
			type: "unknown_device",
			title: `${sample.length} new devices joined your network`,
			description: formatDeviceNotificationDescription("unknown_device", device, labels),
			detail: sample.map((item) => item.macAddress).join(", "),
			timestamp: now,
			device,
			target: { view: "devices", tab: "connected" },
		},
		{ ignoreCategoryFilter: true },
	);
}

/**
 * Simulates a background sync error affecting both the Sidebar `GatewaySyncDock`
 * sync-error indicator (`refreshError`) and the Notification Center (`sync_error`).
 */
export function triggerSyncErrorScenario(kind: SyncErrorScenarioKind): AppNotification | null {
	if (!ensureDemoConnected()) {
		return null;
	}
	const now = Date.now();
	const seq = simNotificationSeq++;
	const error: RouterErrorPayload =
		kind === "sessionExpired"
			? {
					code: "sessionExpired",
					message: "Simulated session timeout during background poll.",
				}
			: {
					code: "unreachable",
					message: "Simulated gateway unreachable during background poll.",
				};

	useRouterStore.setState({ refreshError: error });

	return useRouterStore.getState().pushNotification(
		{
			id: `sim-notif-sync-${kind}-${now}-${seq}`,
			type: "sync_error",
			title: "Router sync failed",
			description: error.message,
			detail: error.code,
			timestamp: now,
			target: { view: "overview" },
		},
		{ ignoreCategoryFilter: true },
	);
}

/**
 * Clears the active `refreshError` so `GatewaySyncDock` returns to Connected.
 */
export function clearDemoSyncError(): void {
	if (!ensureDemoConnected()) {
		return;
	}
	useRouterStore.setState({ refreshError: null });
}

/**
 * Clears all Notification Center entries inside the active Demo sandbox.
 */
export function clearDemoNotifications(): void {
	if (!ensureDemoConnected()) {
		return;
	}
	useRouterStore.getState().clearNotifications();
}

/**
 * Plays an immediate synthetic Web Audio preview cue using the current
 * notification sound style and volume preferences.
 */
export function previewDemoNotificationSound(cue: SoundCue): boolean {
	return useRouterStore.getState().playNotificationSoundPreview(cue);
}

/**
 * Opens the Global Search dialog inside the Demo sandbox.
 */
export function openDemoGlobalSearch(): void {
	if (!ensureDemoConnected()) {
		return;
	}
	useRouterStore.getState().setGlobalSearchOpen(true);
}
