import { useSyncExternalStore } from "react";

import { type NavView, useRouterStore } from "@/stores/router-store";

type SystemSubTabLabel = "General" | "Diagnostics" | "Updates & Backup";
type ParentalSubTabLabel = "Wi-Fi MAC Filter" | "Scheduled Blocking" | "Port Forwarding";
type ViewSubTabLabel = SystemSubTabLabel | ParentalSubTabLabel;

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
	const tryActivate = () => {
		const main = document.querySelector("main");
		if (!main) return;
		const tabs = main.querySelectorAll<HTMLElement>('[role="tab"]');
		for (const tab of tabs) {
			if (tab.textContent?.trim().startsWith(tabLabel)) {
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

export function focusAffectedView(view: NavView, subTab?: ViewSubTabLabel): void {
	if (!autoNavigateEnabled) return;
	if (useRouterStore.getState().activeView !== view) {
		useRouterStore.setState({ activeView: view });
	}
	if ((view === "system" || view === "parental") && subTab) {
		activateSubTab(subTab);
	}
}
