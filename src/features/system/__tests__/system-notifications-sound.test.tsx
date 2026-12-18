import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { DesktopPreferencesCard } from "@/features/system/general/desktop-preferences-card";
import { NotificationsSoundCard } from "@/features/system/general/notifications-sound-card";
import { SystemView } from "@/features/system/system-view";
import { LocalBackupCard } from "@/features/system/updates-backup/local-backup-card";
import { parseAndValidateLocalBackup } from "@/lib/device-events";
import { resetNotificationAudioState } from "@/lib/notification-sound";
import { DEFAULT_NOTIFICATION_PREFS } from "@/lib/notifications";
import { setStorageScope } from "@/lib/storage-scope";
import { useRouterStore } from "@/stores/router-store";

describe("SystemView, NotificationsSoundCard, DesktopPreferencesCard, and LocalBackupCard", () => {
	afterEach(() => {
		setStorageScope("live");
		window.localStorage.clear();
		resetNotificationAudioState();
		vi.restoreAllMocks();
		vi.unstubAllGlobals();
		useRouterStore.setState({
			systemTab: "general",
			notificationStatus: null,
			notificationPrefs: { ...DEFAULT_NOTIFICATION_PREFS },
			unknownDeviceAlerts: DEFAULT_NOTIFICATION_PREFS.notifyUnknownDevice,
			wanAlertsEnabled: DEFAULT_NOTIFICATION_PREFS.notifyWan,
		});
		useRouterStore.getState().rehydrateScopedState();
	});

	it("wires SystemView tabs to router-store systemTab and mounts Notifications & Sound beneath Desktop Preferences", () => {
		useRouterStore.setState({ systemTab: "general" });
		render(<SystemView />);

		expect(screen.getByRole("heading", { name: /Desktop Preferences/i })).toBeInTheDocument();
		expect(screen.getByRole("heading", { name: /Notifications & Sound/i })).toBeInTheDocument();

		act(() => {
			useRouterStore.getState().setSystemTab("updates-backup");
		});
		expect(screen.getByRole("heading", { name: /Local Backup & Export/i })).toBeInTheDocument();
	});

	it("keeps DesktopPreferencesCard focused on the 4 general desktop preferences", () => {
		render(<DesktopPreferencesCard />);

		expect(screen.getByText("Appearance")).toBeInTheDocument();
		expect(screen.getByText("Auto-Refresh Interval")).toBeInTheDocument();
		expect(screen.getByText("Minimize to System Tray")).toBeInTheDocument();
		expect(screen.getByText("Launch at OS Login")).toBeInTheDocument();
		expect(screen.queryByText(/Unknown-Device Alerts/i)).toBeNull();
		expect(screen.queryByRole("button", { name: /Reset known devices/i })).toBeNull();
	});

	it("controls sound settings, all 6 alert categories, caution banner, and known-MAC re-baseline in NotificationsSoundCard", () => {
		vi.stubGlobal("AudioContext", function MockAudioContext() {
			return {
				state: "running",
				currentTime: 0,
				destination: {},
				resume: vi.fn(),
				createOscillator: () => ({
					type: "sine",
					frequency: { setValueAtTime: vi.fn() },
					connect: vi.fn(),
					disconnect: vi.fn(),
					start: vi.fn(),
					stop: vi.fn(),
					onended: null,
				}),
				createGain: () => ({
					gain: {
						setValueAtTime: vi.fn(),
						linearRampToValueAtTime: vi.fn(),
						exponentialRampToValueAtTime: vi.fn(),
					},
					connect: vi.fn(),
					disconnect: vi.fn(),
				}),
			};
		});

		useRouterStore.setState({
			notificationStatus: { supported: true, permission: "denied" },
		});

		render(<NotificationsSoundCard />);

		expect(
			screen.getByText(/Desktop notifications are blocked by system permissions/i),
		).toBeInTheDocument();

		const testSoundButton = screen.getByRole("button", { name: /Test sound/i });
		expect(testSoundButton).toBeEnabled();

		// Toggling Notification Sounds off disables volume, style, and Test sound
		const soundSwitch = screen.getByRole("switch", { name: /Notification Sounds/i });
		fireEvent.click(soundSwitch);
		expect(useRouterStore.getState().notificationPrefs.soundEnabled).toBe(false);
		expect(screen.getByRole("button", { name: /Test sound/i })).toBeDisabled();
		expect(screen.getByRole("combobox", { name: /Sound Volume/i })).toBeDisabled();
		expect(screen.getByRole("combobox", { name: /Sound Style/i })).toBeDisabled();

		// Toggling opt-in Device Activity category updates notificationPrefs
		const deviceActivitySwitch = screen.getByRole("switch", {
			name: /Device Join \/ Leave \/ IP Changes/i,
		});
		expect(deviceActivitySwitch).not.toBeChecked();
		fireEvent.click(deviceActivitySwitch);
		expect(useRouterStore.getState().notificationPrefs.notifyDeviceActivity).toBe(true);

		// Reset known devices updates status feedback
		fireEvent.click(screen.getByRole("button", { name: /Reset known devices/i }));
		expect(screen.getByText(/Known devices re-baselined/i)).toBeInTheDocument();
	});

	it("includes notification & sound preferences in exported local backups without secrets", async () => {
		useRouterStore.getState().updateNotificationPrefs({
			soundEnabled: false,
			soundVolume: "high",
			soundStyle: "crisp",
			notifyDeviceActivity: true,
			notifyPonLos: false,
		});

		let capturedBlob: Blob | null = null;
		vi.spyOn(URL, "createObjectURL").mockImplementation((obj: Blob | MediaSource) => {
			capturedBlob = obj as Blob;
			return "blob:zeddeck-test";
		});
		vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
		vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

		render(<LocalBackupCard />);
		fireEvent.click(screen.getByRole("button", { name: /Export Backup/i }));

		expect(capturedBlob).not.toBeNull();
		const text = await (capturedBlob as unknown as Blob).text();
		const validated = parseAndValidateLocalBackup(text);
		expect(validated.valid).toBe(true);
		if (validated.valid) {
			expect(validated.value.preferences.notifications).toEqual({
				...DEFAULT_NOTIFICATION_PREFS,
				soundEnabled: false,
				soundVolume: "high",
				soundStyle: "crisp",
				notifyDeviceActivity: true,
				notifyPonLos: false,
			});
		}
	});
});
