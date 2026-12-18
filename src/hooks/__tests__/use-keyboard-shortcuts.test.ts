import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useKeyboardShortcuts } from "@/hooks/use-keyboard-shortcuts";

function dispatchKey(
	target: EventTarget,
	key: string,
	init: Omit<KeyboardEventInit, "key"> = {},
): KeyboardEvent {
	const event = new KeyboardEvent("keydown", {
		key,
		bubbles: true,
		cancelable: true,
		...init,
	});
	target.dispatchEvent(event);
	return event;
}

beforeEach(() => {
	document.body.innerHTML = "";
});

afterEach(() => {
	document.body.innerHTML = "";
	vi.restoreAllMocks();
});

describe("useKeyboardShortcuts", () => {
	it("switches views with keys 1-5 when enabled and ignores when disabled", () => {
		const onSelectView = vi.fn();
		const onRefresh = vi.fn();

		const { rerender } = renderHook(
			({ enabled }) => useKeyboardShortcuts({ enabled, onSelectView, onRefresh }),
			{ initialProps: { enabled: false } },
		);

		dispatchKey(window, "2");
		expect(onSelectView).not.toHaveBeenCalled();

		rerender({ enabled: true });

		dispatchKey(window, "1");
		dispatchKey(window, "2");
		dispatchKey(window, "3");
		dispatchKey(window, "4");
		dispatchKey(window, "5");

		expect(onSelectView.mock.calls.map((c) => c[0])).toEqual([
			"overview",
			"devices",
			"wifi",
			"parental",
			"system",
		]);

		// Ignores modified number keys (e.g. Ctrl+1)
		onSelectView.mockClear();
		dispatchKey(window, "1", { ctrlKey: true });
		dispatchKey(window, "2", { altKey: true });
		expect(onSelectView).not.toHaveBeenCalled();
	});

	it("prevents default and throttles Ctrl/Cmd+R refresh triggers", () => {
		const onSelectView = vi.fn();
		const onRefresh = vi.fn();
		let now = 10_000;
		vi.spyOn(Date, "now").mockImplementation(() => now);

		renderHook(() =>
			useKeyboardShortcuts({
				enabled: true,
				onSelectView,
				onRefresh,
				refreshThrottleMs: 1_500,
			}),
		);

		const firstEvent = dispatchKey(window, "r", { ctrlKey: true });
		expect(firstEvent.defaultPrevented).toBe(true);
		expect(onRefresh).toHaveBeenCalledTimes(1);

		// Within 1.5s throttle window -> prevented but coalesced
		now = 10_800;
		const secondEvent = dispatchKey(window, "R", { metaKey: true });
		expect(secondEvent.defaultPrevented).toBe(true);
		expect(onRefresh).toHaveBeenCalledTimes(1);

		// After throttle window -> executes again
		now = 12_000;
		dispatchKey(window, "r", { ctrlKey: true });
		expect(onRefresh).toHaveBeenCalledTimes(2);
	});

	it("focuses the active searchbox on / and Ctrl/Cmd+K", () => {
		const onSelectView = vi.fn();
		const onRefresh = vi.fn();

		const searchInput = document.createElement("input");
		searchInput.setAttribute("role", "searchbox");
		document.body.appendChild(searchInput);

		renderHook(() => useKeyboardShortcuts({ enabled: true, onSelectView, onRefresh }));

		const slashEvent = dispatchKey(window, "/");
		expect(slashEvent.defaultPrevented).toBe(true);
		expect(document.activeElement).toBe(searchInput);

		searchInput.blur();
		const cmdKEvent = dispatchKey(window, "k", { metaKey: true });
		expect(cmdKEvent.defaultPrevented).toBe(true);
		expect(document.activeElement).toBe(searchInput);
	});

	it("strictly ignores shortcuts when focus is in editable elements or a dialog is open", () => {
		const onSelectView = vi.fn();
		const onRefresh = vi.fn();
		const onFocusSearch = vi.fn();

		renderHook(() =>
			useKeyboardShortcuts({ enabled: true, onSelectView, onRefresh, onFocusSearch }),
		);

		// 1. <input>
		const input = document.createElement("input");
		document.body.appendChild(input);
		input.focus();
		dispatchKey(input, "2");
		dispatchKey(input, "/");
		dispatchKey(input, "r", { ctrlKey: true });
		expect(onSelectView).not.toHaveBeenCalled();
		expect(onFocusSearch).not.toHaveBeenCalled();
		expect(onRefresh).not.toHaveBeenCalled();

		// 2. <textarea>
		const textarea = document.createElement("textarea");
		document.body.appendChild(textarea);
		textarea.focus();
		dispatchKey(textarea, "3");
		expect(onSelectView).not.toHaveBeenCalled();

		// 3. <select>
		const select = document.createElement("select");
		document.body.appendChild(select);
		select.focus();
		dispatchKey(select, "4");
		expect(onSelectView).not.toHaveBeenCalled();

		// 4. [contenteditable]
		const editable = document.createElement("div");
		editable.setAttribute("contenteditable", "true");
		editable.tabIndex = 0;
		document.body.appendChild(editable);
		editable.focus();
		dispatchKey(editable, "5");
		expect(onSelectView).not.toHaveBeenCalled();

		editable.blur();

		// 5. Open Radix Dialog ([role="dialog"])
		const dialog = document.createElement("div");
		dialog.setAttribute("role", "dialog");
		document.body.appendChild(dialog);
		dispatchKey(window, "1");
		dispatchKey(window, "/");
		dispatchKey(window, "k", { ctrlKey: true });
		dispatchKey(window, "r", { ctrlKey: true });
		expect(onSelectView).not.toHaveBeenCalled();
		expect(onFocusSearch).not.toHaveBeenCalled();
		expect(onRefresh).not.toHaveBeenCalled();
	});

	it("toggles Global Search on Ctrl/Cmd+K (including while open) and uses / for local searchbox or Global Search fallback", () => {
		const onSelectView = vi.fn();
		const onRefresh = vi.fn();
		const onToggleGlobalSearch = vi.fn();

		const { rerender } = renderHook(
			({ isGlobalSearchOpen }) =>
				useKeyboardShortcuts({
					enabled: true,
					onSelectView,
					onRefresh,
					onToggleGlobalSearch,
					isGlobalSearchOpen,
				}),
			{ initialProps: { isGlobalSearchOpen: false } },
		);

		// Ctrl+K opens Global Search
		const openEvent = dispatchKey(window, "k", { ctrlKey: true });
		expect(openEvent.defaultPrevented).toBe(true);
		expect(onToggleGlobalSearch).toHaveBeenCalledTimes(1);

		// `/` with no mounted local searchbox opens Global Search
		const slashFallback = dispatchKey(window, "/");
		expect(slashFallback.defaultPrevented).toBe(true);
		expect(onToggleGlobalSearch).toHaveBeenCalledTimes(2);

		// `/` with a mounted local searchbox focuses it instead of opening Global Search
		const localSearch = document.createElement("input");
		localSearch.setAttribute("role", "searchbox");
		document.body.appendChild(localSearch);
		dispatchKey(window, "/");
		expect(document.activeElement).toBe(localSearch);
		expect(onToggleGlobalSearch).toHaveBeenCalledTimes(2);
		localSearch.blur();
		localSearch.remove();

		// While another modal dialog is open (isGlobalSearchOpen: false), Ctrl+K is ignored
		const otherDialog = document.createElement("div");
		otherDialog.setAttribute("role", "dialog");
		const dialogInput = document.createElement("input");
		otherDialog.appendChild(dialogInput);
		document.body.appendChild(otherDialog);
		dialogInput.focus();

		dispatchKey(dialogInput, "k", { ctrlKey: true });
		expect(onToggleGlobalSearch).toHaveBeenCalledTimes(2);

		// When Global Search itself is open (isGlobalSearchOpen: true), Ctrl/Cmd+K toggles it closed even from inside its input
		rerender({ isGlobalSearchOpen: true });
		const closeEvent = dispatchKey(dialogInput, "k", { metaKey: true });
		expect(closeEvent.defaultPrevented).toBe(true);
		expect(onToggleGlobalSearch).toHaveBeenCalledTimes(3);
	});
});
