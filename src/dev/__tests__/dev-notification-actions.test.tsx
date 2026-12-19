import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { NotificationCenter } from "@/components/layout/notification-center";
import { TooltipProvider } from "@/components/ui/tooltip";
import {
	buildSyntheticNotificationInput,
	clearDemoNotifications,
	clearDemoSyncError,
	openDemoGlobalSearch,
	previewDemoNotificationSound,
	triggerSyncErrorScenario,
	triggerSyntheticNotification,
	triggerUnknownDeviceBatchNotification,
} from "@/dev/actions/notification-actions";
import { enterDemoSession, exitDemoSession } from "@/dev/actions/session-actions";
import { getDevIpcMockSnapshot, uninstallDevIpcMock } from "@/dev/ipc/mock";
import { DEV_ROUTER_INFO } from "@/dev/scenarios/session";
import { SimAlertsTab } from "@/dev/ui/sim-alerts-tab";
import { SimSessionTab } from "@/dev/ui/sim-session-tab";
import { SimSystemTab } from "@/dev/ui/sim-system-tab";
import { removeDeviceLabel, setDeviceLabel } from "@/lib/device-labels";
import { resetNotificationAudioState } from "@/lib/notification-sound";
import {
	createNotification,
	NOTIFICATION_TYPES,
	NOTIFICATIONS_STORAGE_KEY,
	type NotificationType,
} from "@/lib/notifications";
import { clearDemoStorage, setStorageScope } from "@/lib/storage-scope";
import { useRouterStore } from "@/stores/router-store";

const LAA_MAC_PATTERN = /02:00:00:[0-9A-F]{2}:[0-9A-F]{2}:[0-9A-F]{2}/g;

function createMockAudioContextClass() {
	const oscStarts: number[] = [];
	class MockAudioContext {
		state: AudioContextState = "running";
		currentTime = 1;
		destination = {};

		resume = vi.fn(() => Promise.resolve());

		createOscillator() {
			return {
				type: "sine" as OscillatorType,
				frequency: { setValueAtTime: vi.fn() },
				connect: vi.fn(),
				disconnect: vi.fn(),
				start: vi.fn((when: number) => {
					oscStarts.push(when);
				}),
				stop: vi.fn(),
				onended: null as (() => void) | null,
			};
		}

		createGain() {
			return {
				gain: {
					setValueAtTime: vi.fn(),
					linearRampToValueAtTime: vi.fn(),
					exponentialRampToValueAtTime: vi.fn(),
				},
				connect: vi.fn(),
				disconnect: vi.fn(),
			};
		}
	}

	return { MockAudioContext, oscStarts };
}

describe("Dev Simulator notification, sound, sync-error, and navigation actions", () => {
	afterEach(() => {
		exitDemoSession();
		uninstallDevIpcMock();
		clearDemoStorage();
		setStorageScope("live");
		window.localStorage.clear();
		resetNotificationAudioState();
		vi.unstubAllGlobals();
		useRouterStore.setState({
			connection: { status: "idle" },
			dashboard: null,
			activeView: "overview",
			globalSearchOpen: false,
			notifications: [],
			refreshError: null,
		});
		useRouterStore.getState().rehydrateScopedState();
	});

	it("builds synthetic inputs for every NotificationType using strictly LAA MACs and valid targets", () => {
		for (const type of NOTIFICATION_TYPES) {
			const input = buildSyntheticNotificationInput(type, 1_750_000_000_000, 7);
			expect(input.type).toBe(type);
			expect(input.title.length).toBeGreaterThan(0);
			expect(input.description.length).toBeGreaterThan(0);
			expect(input.target).toBeDefined();

			const combined = `${input.description} ${input.detail ?? ""}`;
			const macs = combined.match(/[0-9A-F]{2}(?::[0-9A-F]{2}){5}/gi) ?? [];
			for (const mac of macs) {
				expect(mac.toUpperCase()).toMatch(LAA_MAC_PATTERN);
			}
		}
	});

	it("triggers all 9 notification types + batch unknown + sync-error scenarios into Demo storage without leaking into live localStorage", () => {
		expect(enterDemoSession()).toBe(true);
		const initialDeviceEvents = useRouterStore.getState().deviceEvents.length;
		expect(useRouterStore.getState().notificationPrefs.notifyDeviceActivity).toBe(false);

		const triggeredTypes: NotificationType[] = [];
		for (const type of NOTIFICATION_TYPES) {
			const item = triggerSyntheticNotification(type);
			expect(item).not.toBeNull();
			if (item) {
				triggeredTypes.push(item.type);
			}
		}

		expect(triggeredTypes).toEqual([...NOTIFICATION_TYPES]);
		expect(useRouterStore.getState().notifications).toHaveLength(NOTIFICATION_TYPES.length);
		// Device activity triggers also append matching entries to the Devices Activity Log
		expect(useRouterStore.getState().deviceEvents.length).toBe(initialDeviceEvents + 3);
		expect(window.localStorage.getItem(NOTIFICATIONS_STORAGE_KEY)).toBeNull();

		// Batch unknown-device trigger
		const batch = triggerUnknownDeviceBatchNotification(3);
		expect(batch?.title).toContain("3 new devices");

		// Sync error sets both GatewaySyncDock refreshError and Notification Center item
		const syncNotif = triggerSyncErrorScenario("sessionExpired");
		expect(syncNotif?.type).toBe("sync_error");
		expect(useRouterStore.getState().refreshError?.code).toBe("sessionExpired");

		clearDemoSyncError();
		expect(useRouterStore.getState().refreshError).toBeNull();

		clearDemoNotifications();
		expect(useRouterStore.getState().notifications).toHaveLength(0);
	});

	it("opens Global Search in Demo session and guards against hijacking a real live session", () => {
		useRouterStore.setState({
			connection: { status: "connected", info: { ...DEV_ROUTER_INFO } },
			globalSearchOpen: false,
		});

		expect(triggerSyntheticNotification("wan_offline")).toBeNull();
		expect(triggerSyncErrorScenario("unreachable")).toBeNull();
		openDemoGlobalSearch();
		expect(useRouterStore.getState().globalSearchOpen).toBe(false);
		expect(useRouterStore.getState().notifications).toHaveLength(0);
		expect(useRouterStore.getState().refreshError).toBeNull();

		useRouterStore.setState({ connection: { status: "idle" } });
		expect(enterDemoSession()).toBe(true);

		openDemoGlobalSearch();
		expect(useRouterStore.getState().globalSearchOpen).toBe(true);
	});

	it("previews Info, Warning, Critical, and Restored sound cues cleanly with or without Web Audio", () => {
		expect(previewDemoNotificationSound("info")).toBe(false);

		const { MockAudioContext, oscStarts } = createMockAudioContextClass();
		vi.stubGlobal("AudioContext", MockAudioContext);
		resetNotificationAudioState();

		expect(previewDemoNotificationSound("info")).toBe(true);
		expect(previewDemoNotificationSound("warning")).toBe(true);
		expect(previewDemoNotificationSound("critical")).toBe(true);
		expect(previewDemoNotificationSound("restored")).toBe(true);
		expect(oscStarts.length).toBeGreaterThanOrEqual(7);
	});

	it("renders crisp non-duplicated Alerts tab sections with zero stale Banner copy", () => {
		expect(enterDemoSession()).toBe(true);
		render(<SimAlertsTab />);

		expect(screen.queryByText(/Banner/i)).toBeNull();
		expect(screen.getByRole("heading", { name: /^Notification Center$/i })).toBeInTheDocument();
		expect(screen.getByRole("heading", { name: /^Synthetic Sound Preview$/i })).toBeInTheDocument();
		expect(
			screen.getByRole("heading", { name: /^Stress & Fault Injection$/i }),
		).toBeInTheDocument();
		expect(screen.getByRole("heading", { name: /^Native OS Toast Test$/i })).toBeInTheDocument();

		const expectedTriggerButtons = [
			"Unknown Device",
			"3 Unknown",
			"WAN Offline",
			"WAN Restored",
			"Fiber LOS",
			"Joined",
			"Left",
			"IP Changed",
			"App Update",
			"Sync: SessionTimeout",
			"Sync: Unreachable",
		];

		for (const label of expectedTriggerButtons) {
			fireEvent.click(screen.getByRole("button", { name: label }));
		}
		expect(useRouterStore.getState().notifications).toHaveLength(expectedTriggerButtons.length);
		expect(useRouterStore.getState().refreshError?.code).toBe("unreachable");

		fireEvent.click(screen.getByRole("button", { name: /Clear Sync Error/i }));
		expect(useRouterStore.getState().refreshError).toBeNull();

		fireEvent.click(screen.getByRole("button", { name: /Clear Notifications/i }));
		expect(useRouterStore.getState().notifications).toHaveLength(0);

		for (const cueLabel of ["Info", "Warning", "Critical", "Restored"]) {
			expect(screen.getByRole("button", { name: cueLabel })).toBeInTheDocument();
		}

		// Unsupported Router fault switch inside Stress & Fault Injection
		const unsupportedSwitch = screen.getByRole("switch", {
			name: /Unsupported Router on Connect/i,
		});
		expect(getDevIpcMockSnapshot().simulateUnsupportedRouter).toBe(false);
		fireEvent.click(unsupportedSwitch);
		expect(getDevIpcMockSnapshot().simulateUnsupportedRouter).toBe(true);
	});

	it("houses Router/ISP profiles, UnsupportedRouter preset, Open Global Search and sub-tab navigation in Session tab and OS Notification Permission in System tab", () => {
		expect(enterDemoSession()).toBe(true);
		const { unmount } = render(<SimSessionTab onStopTicker={() => {}} />);

		expect(screen.queryByText(/Force Next Mutation Error/i)).toBeNull();
		expect(screen.getByRole("heading", { name: /^Router \/ ISP Profile$/i })).toBeInTheDocument();

		fireEvent.click(screen.getByRole("button", { name: "Restricted ISP" }));
		expect(useRouterStore.getState().dashboard?.info.model).toBe("F670L (ISP-Locked)");
		expect(screen.getByText(/6\/16 caps/)).toBeInTheDocument();

		fireEvent.click(screen.getByRole("button", { name: "Generic F6600P" }));
		expect(useRouterStore.getState().dashboard?.info.model).toBe("F6600P");
		expect(screen.getByText(/16\/16 caps/)).toBeInTheDocument();

		fireEvent.click(screen.getByRole("button", { name: "PLDT F670L" }));
		expect(useRouterStore.getState().dashboard?.info.model).toBe("F670L");
		expect(screen.getByText(/\/PLDTadminLogin/)).toBeInTheDocument();

		expect(screen.getByRole("button", { name: "UnsupportedRouter" })).toBeInTheDocument();

		fireEvent.click(screen.getByRole("button", { name: /Open Global Search/i }));
		expect(useRouterStore.getState().globalSearchOpen).toBe(true);

		fireEvent.click(screen.getByRole("button", { name: /Wi-Fi → Radio/i }));
		expect(useRouterStore.getState().activeView).toBe("wifi");
		expect(useRouterStore.getState().wifiTab).toBe("advanced");
		unmount();

		render(<SimSystemTab />);
		expect(
			screen.getByRole("heading", { name: /^OS Notification Permission$/i }),
		).toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: "denied" }));
		expect(useRouterStore.getState().notificationStatus).toEqual({
			supported: true,
			permission: "denied",
		});
		expect(useRouterStore.getState().activeView).toBe("system");
		expect(useRouterStore.getState().systemTab).toBe("general");
	});

	it("respects saved Demo nicknames in Dev Simulator device notifications and keeps Recent Activity MACs aligned", () => {
		expect(enterDemoSession()).toBe(true);

		// Without nicknames -> hostname fallbacks
		const joinedNoLabel = triggerSyntheticNotification("device_joined");
		expect(joinedNoLabel?.description).toBe("pixel-handset joined on 5 GHz Wi-Fi.");
		expect(useRouterStore.getState().deviceEvents[0]?.macAddress).toBe("02:00:00:00:01:13");

		// Save Demo nicknames for the simulated devices
		setDeviceLabel("02:00:00:00:01:13", "Kesh");
		setDeviceLabel("02:00:00:00:02:29", "TV");
		setDeviceLabel("02:00:00:00:01:11", "Ate Len");
		setDeviceLabel("02:00:00:00:FA:01", "Guest iPad");

		const joined = triggerSyntheticNotification("device_joined");
		expect(joined?.description).toBe("Kesh joined on 5 GHz Wi-Fi.");
		expect(useRouterStore.getState().deviceEvents[0]?.macAddress).toBe("02:00:00:00:01:13");

		const left = triggerSyntheticNotification("device_left");
		expect(left?.description).toBe("TV left the network.");
		expect(useRouterStore.getState().deviceEvents[0]?.macAddress).toBe("02:00:00:00:02:29");

		const ipChanged = triggerSyntheticNotification("device_ip_changed");
		expect(ipChanged?.description).toMatch(
			/^Ate Len moved from 192\.168\.1\.\d+ to 192\.168\.1\.\d+\.$/,
		);
		expect(useRouterStore.getState().deviceEvents[0]?.macAddress).toBe("02:00:00:00:01:11");

		const batchUnknown = triggerUnknownDeviceBatchNotification(3);
		expect(batchUnknown?.description).toBe("Guest iPad and 2 more");

		// Pure builder also respects explicit label maps for unknown_device
		const singleUnknown = buildSyntheticNotificationInput("unknown_device", 1_750_000_000_000, 1, {
			"02:00:00:00:FA:01": "Guest iPad",
		});
		expect(singleUnknown.description).toBe("Guest iPad (02:00:00:00:FA:01)");
	});

	it("updates NotificationCenter dropdown live when a device is nicknamed, renamed, or cleared (including legacy persisted items)", () => {
		expect(enterDemoSession()).toBe(true);

		// Trigger a new structured notification + inject a legacy pre-upgrade notification (no `device` field)
		triggerSyntheticNotification("device_joined");
		const legacyLeft = createNotification({
			id: "legacy-left-1",
			type: "device_left",
			title: "Device disconnected",
			description: "Unknown Device left the network.",
			detail: "192.168.1.38 · 02:00:00:00:02:29",
			target: { view: "devices", tab: "connected" },
		});
		useRouterStore.setState((state) => ({
			notifications: [legacyLeft, ...state.notifications],
		}));

		render(
			<TooltipProvider>
				<NotificationCenter open onOpenChange={() => {}} />
			</TooltipProvider>,
		);

		expect(screen.getByText("pixel-handset joined on 5 GHz Wi-Fi.")).toBeInTheDocument();
		expect(screen.getByText("Unknown Device left the network.")).toBeInTheDocument();

		// Add nicknames -> both structured and legacy rows update immediately
		act(() => {
			setDeviceLabel("02:00:00:00:01:13", "Kesh");
			setDeviceLabel("02:00:00:00:02:29", "TV");
		});
		expect(screen.getByText("Kesh joined on 5 GHz Wi-Fi.")).toBeInTheDocument();
		expect(screen.getByText("TV left the network.")).toBeInTheDocument();

		// Rename and clear nickname -> updates and falls back cleanly
		act(() => {
			setDeviceLabel("02:00:00:00:01:13", "Kesh Phone");
			removeDeviceLabel("02:00:00:00:02:29");
		});
		expect(screen.getByText("Kesh Phone joined on 5 GHz Wi-Fi.")).toBeInTheDocument();
		expect(screen.getByText("Unknown Device left the network.")).toBeInTheDocument();
	});
});
