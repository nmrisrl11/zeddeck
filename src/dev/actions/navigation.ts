import { useSyncExternalStore } from "react";

import {
	type DevicesSubTab,
	type NavigationTarget,
	type NavView,
	type ParentalSubTab,
	type SystemSubTab,
	useRouterStore,
	type WifiSubTab,
} from "@/stores/router-store";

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

const DEVICES_TAB_MAP: Readonly<Record<DevicesSubTabLabel, DevicesSubTab>> = {
	"Connected Devices": "connected",
	DHCP: "dhcp",
};

const WIFI_TAB_MAP: Readonly<Record<WifiSubTabLabel, WifiSubTab>> = {
	Networks: "networks",
	"Radio & Advanced": "advanced",
	"Nearby Scan": "scanner",
};

const PARENTAL_TAB_MAP: Readonly<Record<ParentalSubTabLabel, ParentalSubTab>> = {
	"MAC Filter": "wlan-mac",
	Schedules: "scheduled",
	"Port Forwarding": "port-forwarding",
	"URL Filter": "url-filter",
	Security: "security-upnp",
};

const SYSTEM_TAB_MAP: Readonly<Record<SystemSubTabLabel, SystemSubTab>> = {
	General: "general",
	Diagnostics: "diagnostics",
	Logs: "logs",
	"Updates & Backup": "updates-backup",
};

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

function resolveNavigationTarget(view: NavView, subTab?: ViewSubTabLabel): NavigationTarget {
	switch (view) {
		case "overview":
			return { view: "overview" };
		case "devices": {
			const tab =
				subTab && subTab in DEVICES_TAB_MAP
					? DEVICES_TAB_MAP[subTab as DevicesSubTabLabel]
					: undefined;
			return tab ? { view: "devices", tab } : { view: "devices" };
		}
		case "wifi": {
			const tab =
				subTab && subTab in WIFI_TAB_MAP ? WIFI_TAB_MAP[subTab as WifiSubTabLabel] : undefined;
			return tab ? { view: "wifi", tab } : { view: "wifi" };
		}
		case "parental": {
			const tab =
				subTab && subTab in PARENTAL_TAB_MAP
					? PARENTAL_TAB_MAP[subTab as ParentalSubTabLabel]
					: undefined;
			return tab ? { view: "parental", tab } : { view: "parental" };
		}
		case "system": {
			const tab =
				subTab && subTab in SYSTEM_TAB_MAP
					? SYSTEM_TAB_MAP[subTab as SystemSubTabLabel]
					: undefined;
			return tab ? { view: "system", tab } : { view: "system" };
		}
	}
}

export function navigateDemoTo(view: NavView, subTab?: ViewSubTabLabel): void {
	useRouterStore.getState().navigateToTarget(resolveNavigationTarget(view, subTab));
}

export function focusAffectedView(view: NavView, subTab?: ViewSubTabLabel): void {
	if (!autoNavigateEnabled) return;
	navigateDemoTo(view, subTab);
}
