import { useCallback, useSyncExternalStore } from "react";

import { getStorageScope, subscribeStorageScope } from "@/lib/storage-scope";

export type Theme = "dark" | "light";

const THEME_STORAGE_KEY = "zeddeck.theme.v1";

const DEFAULT_THEME: Theme = "dark";

const listeners = new Set<() => void>();

function normalizeTheme(value: string | null | undefined): Theme {
	return value === "light" ? "light" : "dark";
}

function readDomTheme(): Theme | null {
	if (typeof document === "undefined") return null;
	const { classList, dataset } = document.documentElement;
	if (dataset.theme === "light" || classList.contains("light")) return "light";
	if (dataset.theme === "dark" || classList.contains("dark")) return "dark";
	return null;
}

function getStoredTheme(): Theme {
	if (typeof window === "undefined") return DEFAULT_THEME;
	try {
		const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
		if (stored === "light" || stored === "dark") {
			return stored;
		}
	} catch {
		// Fall through to DOM / default when storage is blocked.
	}
	return readDomTheme() ?? DEFAULT_THEME;
}

let currentTheme: Theme = getStoredTheme();

function syncDocumentTheme(theme: Theme): void {
	if (typeof document === "undefined") return;
	const root = document.documentElement;
	root.classList.toggle("dark", theme === "dark");
	root.classList.toggle("light", theme === "light");
	root.dataset.theme = theme;
	root.style.colorScheme = theme;

	const meta = document.querySelector('meta[name="color-scheme"]');
	if (meta) {
		meta.setAttribute("content", theme);
	}
}

function notifyListeners(): void {
	for (const listener of listeners) {
		listener();
	}
}

/**
 * Applies the selected theme to `<html>`, syncs `<meta name="color-scheme">`,
 * persists to `localStorage`, and notifies all subscribed React trees.
 */
function applyTheme(theme: Theme, options?: { persist?: boolean }): void {
	const next = normalizeTheme(theme);
	const persist = options?.persist ?? true;
	const changed = currentTheme !== next;

	currentTheme = next;
	syncDocumentTheme(next);

	if (persist && getStorageScope() !== "demo" && typeof window !== "undefined") {
		try {
			window.localStorage.setItem(THEME_STORAGE_KEY, next);
		} catch {
			// Still apply theme in-memory even if storage write fails.
		}
	}

	if (changed) {
		notifyListeners();
	}
}

function setTheme(theme: Theme): void {
	applyTheme(theme, { persist: true });
}

function toggleTheme(): Theme {
	const next: Theme = currentTheme === "dark" ? "light" : "dark";
	applyTheme(next, { persist: true });
	return next;
}

function subscribe(listener: () => void): () => void {
	listeners.add(listener);

	if (typeof window === "undefined") {
		return () => {
			listeners.delete(listener);
		};
	}

	const handleStorage = (event: StorageEvent) => {
		if (event.key !== THEME_STORAGE_KEY) return;
		const next = normalizeTheme(event.newValue);
		if (next !== currentTheme) {
			applyTheme(next, { persist: false });
		}
	};

	window.addEventListener("storage", handleStorage);
	return () => {
		listeners.delete(listener);
		window.removeEventListener("storage", handleStorage);
	};
}

function getSnapshot(): Theme {
	return currentTheme;
}

function getServerSnapshot(): Theme {
	return DEFAULT_THEME;
}

// Keep DOM synced immediately on module evaluation as a fallback if inline head script did not run.
syncDocumentTheme(currentTheme);

// Re-sync persisted live theme whenever leaving an ephemeral demo session.
subscribeStorageScope(() => {
	if (getStorageScope() === "live") {
		applyTheme(getStoredTheme(), { persist: false });
	}
});

export interface UseThemeResult {
	readonly theme: Theme;
	readonly isDark: boolean;
	readonly setTheme: (theme: Theme) => void;
	readonly toggleTheme: () => void;
}

export function useTheme(): UseThemeResult {
	const theme = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

	const handleSetTheme = useCallback((next: Theme) => {
		setTheme(next);
	}, []);

	const handleToggleTheme = useCallback(() => {
		toggleTheme();
	}, []);

	return {
		theme,
		isDark: theme === "dark",
		setTheme: handleSetTheme,
		toggleTheme: handleToggleTheme,
	};
}
