import { useEffect } from "react";

import { useRouterStore } from "@/stores/router-store";

/**
 * Periodically refreshes router dashboard state while connected and
 * `autoRefresh` is enabled, using the user's configured `pollingIntervalMs`
 * from the store (or an explicit override). Automatically pauses while the
 * window/document is hidden and resets timers cleanly on interval change,
 * disconnect, or unmount.
 */
export function useRouterPolling(intervalMsOverride?: number): void {
	const isConnected = useRouterStore((state) => state.connection.status === "connected");
	const autoRefresh = useRouterStore((state) => state.autoRefresh);
	const storePollingIntervalMs = useRouterStore((state) => state.pollingIntervalMs);
	const refreshDashboard = useRouterStore((state) => state.refreshDashboard);

	const effectiveIntervalMs = intervalMsOverride ?? storePollingIntervalMs;

	useEffect(() => {
		if (!isConnected || !autoRefresh || effectiveIntervalMs <= 0) {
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
				}, effectiveIntervalMs);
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
	}, [isConnected, autoRefresh, effectiveIntervalMs, refreshDashboard]);
}
