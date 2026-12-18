import { ensureDemoConnected } from "@/dev/actions/session-actions";
import { createSyntheticDeviceEvent, UNKNOWN_SAMPLE_DEVICES } from "@/dev/scenarios/events";
import { appendDeviceEvents, type DeviceEventType, writeDeviceEvents } from "@/lib/device-events";
import type { SoundCue } from "@/lib/notification-sound";
import type { AppNotification, NewNotificationInput, NotificationType } from "@/lib/notifications";
import { useRouterStore } from "@/stores/router-store";
import type { RouterErrorPayload } from "@/types/router";

export type SyncErrorScenarioKind = "sessionExpired" | "unreachable";

let simNotificationSeq = 1;

const DEVICE_ACTIVITY_EVENT_MAP: Partial<Record<NotificationType, DeviceEventType>> = {
	device_joined: "joined",
	device_left: "left",
	device_ip_changed: "ip_changed",
};

/**
 * Pure builder producing synthetic Notification Center entries for every
 * `NotificationType` using strictly LAA MAC addresses (`02:00:00:xx:xx:xx`)
 * and RFC1918 / RFC5737 documentation IPs.
 */
export function buildSyntheticNotificationInput(
	type: NotificationType,
	now: number = Date.now(),
	seq: number = simNotificationSeq,
): NewNotificationInput {
	const id = `sim-notif-${type}-${now}-${seq}`;
	const octet = 150 + (seq % 60);
	const hex = (seq % 250).toString(16).toUpperCase().padStart(2, "0");

	switch (type) {
		case "unknown_device":
			return {
				id,
				type,
				title: "New device joined your network",
				description: `guest-tablet-${seq} (02:00:00:00:FA:${hex})`,
				detail: `192.168.1.${octet} · ExampleNet_5G`,
				timestamp: now,
				target: {
					view: "devices",
					tab: "connected",
					deviceMac: `02:00:00:00:FA:${hex}`,
				},
			};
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
		case "device_joined":
			return {
				id,
				type,
				title: "Device connected",
				description: "pixel-handset joined 5 GHz Wi-Fi",
				detail: `192.168.1.${octet} · 02:00:00:00:01:13`,
				timestamp: now,
				target: {
					view: "devices",
					tab: "connected",
					deviceMac: "02:00:00:00:01:13",
				},
			};
		case "device_left":
			return {
				id,
				type,
				title: "Device disconnected",
				description: "guest-ereader left 2.4 GHz Wi-Fi",
				detail: "192.168.1.38 · 02:00:00:00:02:29",
				timestamp: now,
				target: { view: "devices", tab: "connected" },
			};
		case "device_ip_changed":
			return {
				id,
				type,
				title: "Device IP changed",
				description: `studio-laptop changed IP from 192.168.1.${octet - 1} to 192.168.1.${octet}`,
				detail: "02:00:00:00:01:11",
				timestamp: now,
				target: {
					view: "devices",
					tab: "connected",
					deviceMac: "02:00:00:00:01:11",
				},
			};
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
 * For device activity types, also appends a matching entry to `deviceEvents`.
 */
export function triggerSyntheticNotification(type: NotificationType): AppNotification | null {
	if (!ensureDemoConnected()) {
		return null;
	}
	const now = Date.now();
	const seq = simNotificationSeq++;

	const activityType = DEVICE_ACTIVITY_EVENT_MAP[type];
	if (activityType) {
		const evt = createSyntheticDeviceEvent(activityType, now, seq);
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
	const firstName = first.hostname.trim() || first.macAddress;

	return useRouterStore.getState().pushNotification(
		{
			id: `sim-notif-unknown-batch-${now}-${seq}`,
			type: "unknown_device",
			title: `${sample.length} new devices joined your network`,
			description: `${firstName} and ${sample.length - 1} more`,
			detail: sample.map((device) => device.macAddress).join(", "),
			timestamp: now,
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
