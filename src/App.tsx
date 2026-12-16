import { useEffect } from "react";

import { AppShell } from "@/components/layout";
import { TooltipProvider } from "@/components/ui/tooltip";
import { APP_CONFIG } from "@/config/app";
import { ConnectScreen } from "@/features/connect";
import { useRouterPolling } from "@/hooks/use-router-polling";
import { useUnknownDeviceAlerts } from "@/hooks/use-unknown-device-alerts";
import { setMinimizeToTray, updateTrayStatus } from "@/lib/tauri-api";
import { useRouterStore } from "@/stores/router-store";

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
	const loadSavedProfile = useRouterStore((state) => state.loadSavedProfile);

	useEffect(() => {
		void loadSavedProfile();
	}, [loadSavedProfile]);

	useEffect(() => {
		const initialMinimizeToTray = useRouterStore.getState().minimizeToTray;
		void setMinimizeToTray(initialMinimizeToTray).catch(() => {
			// Ignore tray IPC errors when running outside the Tauri desktop shell.
		});
	}, []);

	useEffect(() => {
		const label = formatTrayStatusLabel(isConnected, totalDevices);
		void updateTrayStatus(label).catch(() => {
			// Ignore tray IPC errors when running outside the Tauri desktop shell.
		});
	}, [isConnected, totalDevices]);

	useRouterPolling();
	useUnknownDeviceAlerts();

	return (
		<TooltipProvider delayDuration={300} skipDelayDuration={300}>
			{isConnected ? <AppShell /> : <ConnectScreen />}
		</TooltipProvider>
	);
}
