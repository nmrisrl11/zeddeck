import { useEffect, useRef } from "react";

import type { NavView } from "@/stores/router-store";

const DEFAULT_REFRESH_SHORTCUT_THROTTLE_MS = 1_500;

const NAV_VIEW_SHORTCUTS: Readonly<Record<string, NavView>> = {
	"1": "overview",
	"2": "devices",
	"3": "wifi",
	"4": "parental",
	"5": "system",
};

export interface UseKeyboardShortcutsOptions {
	/** Enables or disables global keyboard shortcut handling (e.g., only when connected). */
	readonly enabled: boolean;
	/** Switches the active workspace view (`1`–`5`). */
	readonly onSelectView: (view: NavView) => void;
	/** Triggers a router refresh (`Ctrl/Cmd+R`). */
	readonly onRefresh: () => void;
	/** Optional custom search focus handler (`/` or legacy `Ctrl/Cmd+K` fallback). */
	readonly onFocusSearch?: () => void;
	/** Toggles the Global Search command palette (`Ctrl/Cmd+K`, and `/` when no local searchbox is mounted). */
	readonly onToggleGlobalSearch?: () => void;
	/** Indicates whether Global Search is currently open so `Ctrl/Cmd+K` can toggle it closed. */
	readonly isGlobalSearchOpen?: boolean;
	/** Minimum interval in ms between consecutive `Ctrl/Cmd+R` refresh invocations. */
	readonly refreshThrottleMs?: number;
}

function isEditableElement(node: EventTarget | Element | null): boolean {
	if (!node || typeof (node as Element).tagName !== "string") {
		return false;
	}
	const el = node as HTMLElement;
	const tag = el.tagName.toUpperCase();
	if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
		return true;
	}
	if (el.isContentEditable) {
		return true;
	}
	const contentEditableAttr = el.getAttribute("contenteditable");
	if (contentEditableAttr !== null && contentEditableAttr.toLowerCase() !== "false") {
		return true;
	}
	return (
		typeof el.closest === "function" &&
		el.closest("[contenteditable]:not([contenteditable='false'])") !== null
	);
}

function isDialogOpen(): boolean {
	if (typeof document === "undefined") {
		return false;
	}
	return document.querySelector('[role="dialog"], [role="alertdialog"]') !== null;
}

/**
 * Focuses the first visible search input on the current screen, returning `true`
 * if a search field was located and focused.
 */
function focusActiveSearchInput(): boolean {
	if (typeof document === "undefined") {
		return false;
	}
	const input = document.querySelector<HTMLElement>(
		'input[role="searchbox"], [role="searchbox"], input[type="search"], [data-shortcut-search]',
	);
	if (!input) {
		return false;
	}
	input.focus();
	if (input instanceof HTMLInputElement) {
		input.select();
	}
	return true;
}

/**
 * Global desktop keyboard shortcuts while connected to the router:
 * - `Ctrl/Cmd+K`: toggle Global Search (even while the Global Search dialog itself is open)
 * - `/`: focus a mounted local search input if present, otherwise open Global Search
 * - `Ctrl/Cmd+R`: prevent WebView reload and trigger a throttled router refresh
 * - `1`–`5`: switch between Overview, Devices, Wi-Fi, Access Control, and System
 *
 * Strictly ignores keystrokes when focus is in an editable field (`<input>`,
 * `<textarea>`, `<select>`, `[contenteditable]`) or while any other modal dialog
 * (`[role="dialog"]` / `[role="alertdialog"]`) is open.
 */
export function useKeyboardShortcuts({
	enabled,
	onSelectView,
	onRefresh,
	onFocusSearch,
	onToggleGlobalSearch,
	isGlobalSearchOpen = false,
	refreshThrottleMs = DEFAULT_REFRESH_SHORTCUT_THROTTLE_MS,
}: UseKeyboardShortcutsOptions): void {
	const lastRefreshAtRef = useRef<number>(0);

	useEffect(() => {
		if (!enabled || typeof window === "undefined") {
			return;
		}

		let pendingFocusFrame: number | null = null;

		const handleKeyDown = (event: KeyboardEvent): void => {
			if (event.defaultPrevented || event.isComposing) {
				return;
			}

			const hasPrimaryModifier = event.ctrlKey || event.metaKey;
			const key = event.key;
			const lowerKey = key.toLowerCase();
			const isCmdKShortcut =
				hasPrimaryModifier && !event.altKey && !event.shiftKey && lowerKey === "k";

			// Ctrl/Cmd+K toggles Global Search even while the Global Search dialog itself is open.
			if (isCmdKShortcut && onToggleGlobalSearch && isGlobalSearchOpen) {
				event.preventDefault();
				onToggleGlobalSearch();
				return;
			}

			if (
				isDialogOpen() ||
				isEditableElement(event.target) ||
				isEditableElement(document.activeElement)
			) {
				return;
			}

			// Ctrl/Cmd+K -> open Global Search when no modal or editable element is active
			if (isCmdKShortcut && onToggleGlobalSearch) {
				event.preventDefault();
				onToggleGlobalSearch();
				return;
			}

			// Ctrl/Cmd+R -> throttled router refresh (prevent full WebView reload)
			if (hasPrimaryModifier && !event.altKey && !event.shiftKey && lowerKey === "r") {
				event.preventDefault();
				const now = Date.now();
				if (now - lastRefreshAtRef.current < refreshThrottleMs) {
					return;
				}
				lastRefreshAtRef.current = now;
				onRefresh();
				return;
			}

			// `/` (or legacy Ctrl/Cmd+K without Global Search) -> focus local searchbox, else open Global Search
			const isSlashShortcut = key === "/" && !hasPrimaryModifier && !event.altKey;

			if (isSlashShortcut || isCmdKShortcut) {
				event.preventDefault();
				if (onFocusSearch) {
					onFocusSearch();
					return;
				}
				if (!focusActiveSearchInput()) {
					if (onToggleGlobalSearch) {
						onToggleGlobalSearch();
						return;
					}
					onSelectView("devices");
					if (pendingFocusFrame !== null) {
						window.cancelAnimationFrame(pendingFocusFrame);
					}
					pendingFocusFrame = window.requestAnimationFrame(() => {
						pendingFocusFrame = null;
						focusActiveSearchInput();
					});
				}
				return;
			}

			// 1-5 -> switch views (no modifiers)
			if (!hasPrimaryModifier && !event.altKey && !event.shiftKey) {
				const targetView = NAV_VIEW_SHORTCUTS[key];
				if (targetView) {
					event.preventDefault();
					onSelectView(targetView);
				}
			}
		};

		window.addEventListener("keydown", handleKeyDown);
		return () => {
			window.removeEventListener("keydown", handleKeyDown);
			if (pendingFocusFrame !== null) {
				window.cancelAnimationFrame(pendingFocusFrame);
			}
		};
	}, [
		enabled,
		onSelectView,
		onRefresh,
		onFocusSearch,
		onToggleGlobalSearch,
		isGlobalSearchOpen,
		refreshThrottleMs,
	]);
}
