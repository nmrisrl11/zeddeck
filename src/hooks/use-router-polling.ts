import { useEffect } from "react";

import { APP_CONFIG } from "@/config/app";
import { useRouterStore } from "@/stores/router-store";

/**
 * Periodically refreshes router dashboard state while connected and
 * `autoRefresh` is enabled. Automatically pauses while the window/document is
 * hidden and cleans up timers on unmount or disconnect.
 */
export function useRouterPolling(
	intervalMs: number = APP_CONFIG.desktop.autoRefreshIntervalMs,
): void {
	const isConnected = useRouterStore((state) => state.connection.status === "connected");
	const autoRefresh = useRouterStore((state) => state.autoRefresh);
	const refreshDashboard = useRouterStore((state) => state.refreshDashboard);

	useEffect(() => {
		if (!isConnected || !autoRefresh || intervalMs <= 0) {
			return;
		}

		let timerId: number | null = null;

		const stopTimer = (): void => {
			if (timerId !== null) {
				window.clearInterval(timerId);
				timerId = null;
			}
		};

		const startTimer = (): void => {
			stopTimer();
			if (document.visibilityState !== "hidden") {
				timerId = window.setInterval(() => {
					void refreshDashboard();
				}, intervalMs);
			}
		};

		const handleVisibilityChange = (): void => {
			if (document.visibilityState === "hidden") {
				stopTimer();
			} else {
				startTimer();
			}
		};

		startTimer();
		document.addEventListener("visibilitychange", handleVisibilityChange);

		return () => {
			stopTimer();
			document.removeEventListener("visibilitychange", handleVisibilityChange);
		};
	}, [isConnected, autoRefresh, intervalMs, refreshDashboard]);
}
