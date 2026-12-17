import { useSyncExternalStore } from "react";

import { type NavView, useRouterStore } from "@/stores/router-store";

export type DevicesSubTabLabel = "Connected Devices" | "DHCP";
export type WifiSubTabLabel = "Networks" | "Radio & Advanced" | "Nearby Scan";
export type SystemSubTabLabel = "General" | "Diagnostics" | "Logs" | "Updates & Backup";
export type ParentalSubTabLabel =
	| "MAC Filter"
	| "Schedules"
	| "Port Forwarding"
	| "URL Filter"
	| "Security";
export type ViewSubTabLabel =
	| DevicesSubTabLabel
	| WifiSubTabLabel
	| SystemSubTabLabel
	| ParentalSubTabLabel;

let autoNavigateEnabled = true;
const prefListeners = new Set<() => void>();

function emitPrefChange(): void {
	for (const listener of prefListeners) {
		listener();
	}
}

function subscribePrefs(listener: () => void): () => void {
	prefListeners.add(listener);
	return () => {
		prefListeners.delete(listener);
	};
}

function getAutoNavigateSnapshot(): boolean {
	return autoNavigateEnabled;
}

export function setDevAutoNavigate(enabled: boolean): void {
	if (autoNavigateEnabled === enabled) return;
	autoNavigateEnabled = enabled;
	emitPrefChange();
}

export function useDevAutoNavigate(): boolean {
	return useSyncExternalStore(subscribePrefs, getAutoNavigateSnapshot, getAutoNavigateSnapshot);
}

function activateSubTab(tabLabel: ViewSubTabLabel): void {
	if (typeof document === "undefined" || typeof window === "undefined") return;
	const needle = tabLabel.toLowerCase();
	const tryActivate = () => {
		const main = document.querySelector("main");
		if (!main) return;
		const tabs = main.querySelectorAll<HTMLElement>('[role="tab"]');
		for (const tab of tabs) {
			const text = tab.textContent?.trim().toLowerCase() ?? "";
			if (text.startsWith(needle) || text.includes(needle)) {
				if (tab.getAttribute("data-state") !== "active") {
					tab.dispatchEvent(
						new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 }),
					);
					tab.click();
				}
				return;
			}
		}
	};
	window.requestAnimationFrame(() => {
		tryActivate();
		window.requestAnimationFrame(tryActivate);
	});
}

export function navigateDemoTo(view: NavView, subTab?: ViewSubTabLabel): void {
	if (useRouterStore.getState().activeView !== view) {
		useRouterStore.setState({ activeView: view });
	}
	if (subTab) {
		activateSubTab(subTab);
	}
}

export function focusAffectedView(view: NavView, subTab?: ViewSubTabLabel): void {
	if (!autoNavigateEnabled) return;
	navigateDemoTo(view, subTab);
}
