import { lazy, Suspense, useCallback, useEffect } from "react";

import { TooltipProvider } from "@/components/ui/tooltip";
import { APP_CONFIG } from "@/config/app";
import { ConnectScreen } from "@/features/connect";
import { useKeyboardShortcuts } from "@/hooks/use-keyboard-shortcuts";
import { useRouterPolling } from "@/hooks/use-router-polling";
import { useUnknownDeviceAlerts } from "@/hooks/use-unknown-device-alerts";
import { unlockNotificationAudio } from "@/lib/notification-sound";
import { setMinimizeToTray, updateTrayStatus } from "@/lib/tauri-api";
import { useRouterStore } from "@/stores/router-store";

const AppShell = lazy(() =>
	import("@/components/layout/app-shell").then((module) => ({ default: module.AppShell })),
);

function formatTrayStatusLabel(isConnected: boolean, totalDevices: number | null): string {
	if (!isConnected) {
		return `${APP_CONFIG.name} — Disconnected`;
	}
	if (totalDevices === null) {
		return `${APP_CONFIG.name} — Connected`;
	}
	const unit = totalDevices === 1 ? "device" : "devices";
	return `${APP_CONFIG.name} — Connected (${totalDevices} ${unit})`;
}

export default function App() {
	const isConnected = useRouterStore((state) => state.connection.status === "connected");
	const totalDevices = useRouterStore((state) => state.dashboard?.status.totalDevices ?? null);
	const globalSearchOpen = useRouterStore((state) => state.globalSearchOpen);
	const loadSavedProfiles = useRouterStore((state) => state.loadSavedProfiles);
	const setActiveView = useRouterStore((state) => state.setActiveView);
	const refreshDashboard = useRouterStore((state) => state.refreshDashboard);
	const toggleGlobalSearch = useRouterStore((state) => state.toggleGlobalSearch);
	const checkForAppUpdate = useRouterStore((state) => state.checkForAppUpdate);

	useEffect(() => {
		if (typeof window === "undefined") {
			return;
		}
		const handleFirstUserGesture = (): void => {
			unlockNotificationAudio();
			window.removeEventListener("pointerdown", handleFirstUserGesture);
			window.removeEventListener("keydown", handleFirstUserGesture);
		};
		window.addEventListener("pointerdown", handleFirstUserGesture, { passive: true });
		window.addEventListener("keydown", handleFirstUserGesture, { passive: true });
		return () => {
			window.removeEventListener("pointerdown", handleFirstUserGesture);
			window.removeEventListener("keydown", handleFirstUserGesture);
		};
	}, []);

	useEffect(() => {
		void loadSavedProfiles();
	}, [loadSavedProfiles]);

	useEffect(() => {
		const { minimizeToTray, autoCheckUpdates } = useRouterStore.getState();
		void setMinimizeToTray(minimizeToTray).catch(() => {
			// Ignore tray IPC errors when running outside the Tauri desktop shell.
		});

		// Strictly opt-in update check on launch (default is false -> zero outbound network requests).
		if (autoCheckUpdates) {
			void checkForAppUpdate();
		}
	}, [checkForAppUpdate]);

	useEffect(() => {
		const label = formatTrayStatusLabel(isConnected, totalDevices);
		void updateTrayStatus(label).catch(() => {
			// Ignore tray IPC errors when running outside the Tauri desktop shell.
		});
	}, [isConnected, totalDevices]);

	const handleShortcutRefresh = useCallback(() => {
		void refreshDashboard();
	}, [refreshDashboard]);

	useKeyboardShortcuts({
		enabled: isConnected,
		onSelectView: setActiveView,
		onRefresh: handleShortcutRefresh,
		onToggleGlobalSearch: toggleGlobalSearch,
		isGlobalSearchOpen: globalSearchOpen,
	});

	useRouterPolling();
	useUnknownDeviceAlerts();

	return (
		<TooltipProvider delayDuration={300} skipDelayDuration={300}>
			{isConnected ? (
				<Suspense fallback={null}>
					<AppShell />
				</Suspense>
			) : (
				<ConnectScreen />
			)}
		</TooltipProvider>
	);
}
