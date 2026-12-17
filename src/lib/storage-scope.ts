/**
 * Process-local storage scope separating real `"live"` router sessions
 * (`window.localStorage`) from ephemeral `"demo"` simulator sessions
 * (in-memory `Map<string, string>`).
 *
 * Security & privacy invariant:
 * While scope is `"demo"`, reads/writes/removals NEVER touch `window.localStorage`,
 * preventing demo activity events, device nicknames, known MAC baselines, or
 * preferences from leaking into real live sessions.
 */

export type StorageScope = "live" | "demo";

let currentScope: StorageScope = "live";
const demoStorage = new Map<string, string>();
const scopeListeners = new Set<() => void>();

function notifyScopeListeners(): void {
	for (const listener of scopeListeners) {
		listener();
	}
}

/**
 * Returns the currently active storage scope (`"live"` or `"demo"`).
 */
export function getStorageScope(): StorageScope {
	return currentScope;
}

/**
 * Switches the active storage scope and notifies subscribed stores/hooks so
 * React state and caches re-sync immediately against the target scope.
 */
export function setStorageScope(scope: StorageScope): void {
	if (scope === currentScope) {
		return;
	}
	currentScope = scope;
	notifyScopeListeners();
}

/**
 * Clears all ephemeral in-memory demo storage entries without touching
 * `window.localStorage`. Notifies listeners when currently in `"demo"` scope.
 */
export function clearDemoStorage(): void {
	demoStorage.clear();
	if (currentScope === "demo") {
		notifyScopeListeners();
	}
}

/**
 * Reads a string item from the active scope (`window.localStorage` in `"live"`,
 * ephemeral in-memory `Map` in `"demo"`).
 */
export function getScopedStorageItem(key: string): string | null {
	if (currentScope === "demo") {
		return demoStorage.get(key) ?? null;
	}
	if (typeof window === "undefined") {
		return null;
	}
	try {
		return window.localStorage.getItem(key);
	} catch {
		return null;
	}
}

/**
 * Writes a string item to the active scope (`window.localStorage` in `"live"`,
 * ephemeral in-memory `Map` in `"demo"`).
 */
export function setScopedStorageItem(key: string, value: string): void {
	if (currentScope === "demo") {
		demoStorage.set(key, value);
		return;
	}
	if (typeof window === "undefined") {
		return;
	}
	try {
		window.localStorage.setItem(key, value);
	} catch {
		// Ignore storage quota or private-mode access errors.
	}
}

/**
 * Removes an item from the active scope (`window.localStorage` in `"live"`,
 * ephemeral in-memory `Map` in `"demo"`).
 */
export function removeScopedStorageItem(key: string): void {
	if (currentScope === "demo") {
		demoStorage.delete(key);
		return;
	}
	if (typeof window === "undefined") {
		return;
	}
	try {
		window.localStorage.removeItem(key);
	} catch {
		// Ignore storage access errors.
	}
}

/**
 * Subscribes to storage scope transitions (and in-demo storage clears) so
 * hooks like `useDeviceLabels` and `useUnknownDeviceAlerts` re-sync automatically.
 */
export function subscribeStorageScope(listener: () => void): () => void {
	scopeListeners.add(listener);
	return () => {
		scopeListeners.delete(listener);
	};
}
