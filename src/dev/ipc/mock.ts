import { useSyncExternalStore } from "react";

import {
	canAssignProperty,
	canDeleteProperty,
	createSyntheticTauriInternals,
	installTauriFetchBridge,
	uninstallTauriFetchBridge,
	type FetchBridgeHandle,
	type TauriInternalsLike,
	type TauriInternalsWithRuntime,
	type TauriInvokeFn,
} from "@/dev/ipc/fetch-bridge";
import { dispatchDevIpcCommand, MUTATING_IPC_COMMANDS } from "@/dev/ipc/handlers";
import type { DevPrivilegeMode } from "@/dev/ipc/network-handlers";
import type { DevRouterPresetId } from "@/dev/scenarios/session";

export type { DevPrivilegeMode, DevRouterPresetId };
export type MockLatencyMs = 0 | 400 | 1500;
export type DevIpcInterceptMode = "none" | "internals" | "fetch";

export interface DevIpcMockSnapshot {
	readonly active: boolean;
	readonly mode: DevIpcInterceptMode;
	readonly latencyMs: MockLatencyMs;
	readonly privilegeMode: DevPrivilegeMode;
	readonly routerPreset: DevRouterPresetId;
	readonly simulateUnsupportedRouter: boolean;
	readonly forceNextMutationError: boolean;
	readonly passthroughNativeNotification: boolean;
	readonly hasRealTauri: boolean;
}

interface SavedOriginals {
	mode: Exclude<DevIpcInterceptMode, "none">;
	hadIsTauri: boolean;
	modifiedIsTauri: boolean;
	isTauri: boolean | undefined;
	hadInternals: boolean;
	internals: TauriInternalsLike | undefined;
	realInvoke: TauriInvokeFn | null;
	fetchBridge: FetchBridgeHandle | null;
}

const listeners = new Set<() => void>();
let savedOriginals: SavedOriginals | null = null;
let mockCallbackSeq = 1;
let mockSessionEpoch = 0;
let nativeNotificationBypassCount = 0;
const mockCallbacks = new Map<number, (response: unknown) => void>();

function detectInitialRealTauri(): boolean {
	if (typeof window === "undefined") return false;
	return Boolean(window.isTauri) || typeof window.__TAURI_INTERNALS__?.invoke === "function";
}

function shouldPassthroughToRealTauri(cmd: string): boolean {
	if (cmd.startsWith("plugin:")) return true;
	return (
		cmd === "send_native_notification" &&
		(snapshot.passthroughNativeNotification || nativeNotificationBypassCount > 0)
	);
}

let snapshot: DevIpcMockSnapshot = {
	active: false,
	mode: "none",
	latencyMs: 0,
	privilegeMode: "adminpldt",
	routerPreset: "pldtF670l",
	simulateUnsupportedRouter: false,
	forceNextMutationError: false,
	passthroughNativeNotification: false,
	hasRealTauri: detectInitialRealTauri(),
};

function emitChange(): void {
	for (const listener of listeners) {
		listener();
	}
}

function updateSnapshot(patch: Partial<DevIpcMockSnapshot>): void {
	snapshot = { ...snapshot, ...patch };
	emitChange();
}

function sleep(ms: number): Promise<void> {
	return new Promise((resolve) => {
		window.setTimeout(resolve, ms);
	});
}

async function mockInvoke(cmd: string, args: Record<string, unknown> = {}): Promise<unknown> {
	if (
		savedOriginals?.mode === "internals" &&
		savedOriginals.realInvoke &&
		shouldPassthroughToRealTauri(cmd)
	) {
		return savedOriginals.realInvoke(cmd, args);
	}

	const invokeEpoch = mockSessionEpoch;

	if (snapshot.latencyMs > 0) {
		await sleep(snapshot.latencyMs);
	}

	if (!snapshot.active || invokeEpoch !== mockSessionEpoch) {
		throw {
			code: "sessionExpired",
			message: `Simulated IPC command "${cmd}" aborted because the Demo session ended.`,
		};
	}

	if (snapshot.forceNextMutationError && MUTATING_IPC_COMMANDS.has(cmd)) {
		updateSnapshot({ forceNextMutationError: false });
		throw {
			code: "httpError",
			message: `Simulated error on "${cmd}" (Force Next Mutation Error).`,
		};
	}

	return dispatchDevIpcCommand(cmd, args, {
		privilegeMode: snapshot.privilegeMode,
		routerPreset: snapshot.routerPreset,
		simulateUnsupportedRouter: snapshot.simulateUnsupportedRouter,
	});
}

export function getDevIpcMockSnapshot(): DevIpcMockSnapshot {
	return snapshot;
}

export function installDevIpcMock(): void {
	if (typeof window === "undefined" || snapshot.active) return;

	mockSessionEpoch += 1;
	const hadIsTauri = "isTauri" in window;
	const hadInternals = "__TAURI_INTERNALS__" in window && window.__TAURI_INTERNALS__ !== undefined;
	const existingInternals = window.__TAURI_INTERNALS__ as TauriInternalsWithRuntime | undefined;
	const realInvoke =
		typeof existingInternals?.invoke === "function"
			? existingInternals.invoke.bind(existingInternals)
			: null;

	if (existingInternals && !canAssignProperty(window, "__TAURI_INTERNALS__")) {
		const fetchBridge = installTauriFetchBridge(existingInternals, {
			shouldPassthrough: shouldPassthroughToRealTauri,
			mockInvoke,
		});
		savedOriginals = {
			mode: "fetch",
			hadIsTauri,
			modifiedIsTauri: false,
			isTauri: window.isTauri,
			hadInternals: true,
			internals: existingInternals,
			realInvoke,
			fetchBridge,
		};
		updateSnapshot({ active: true, mode: "fetch", hasRealTauri: realInvoke !== null });
		return;
	}

	let modifiedIsTauri = false;
	const prevIsTauri = hadIsTauri ? window.isTauri : undefined;
	if (window.isTauri !== true && canAssignProperty(window, "isTauri")) {
		window.isTauri = true;
		modifiedIsTauri = true;
	}

	savedOriginals = {
		mode: "internals",
		hadIsTauri,
		modifiedIsTauri,
		isTauri: prevIsTauri,
		hadInternals,
		internals: existingInternals,
		realInvoke,
		fetchBridge: null,
	};

	window.__TAURI_INTERNALS__ = existingInternals
		? { ...existingInternals, invoke: mockInvoke }
		: createSyntheticTauriInternals(mockInvoke, mockCallbacks, () => mockCallbackSeq++);

	updateSnapshot({ active: true, mode: "internals", hasRealTauri: realInvoke !== null });
}

export function uninstallDevIpcMock(): void {
	if (typeof window === "undefined" || !snapshot.active) return;

	mockSessionEpoch += 1;
	if (savedOriginals) {
		if (savedOriginals.mode === "fetch" && savedOriginals.fetchBridge) {
			uninstallTauriFetchBridge(savedOriginals.fetchBridge);
		} else {
			if (savedOriginals.modifiedIsTauri) {
				if (savedOriginals.hadIsTauri && canAssignProperty(window, "isTauri")) {
					window.isTauri = savedOriginals.isTauri;
				} else if (!savedOriginals.hadIsTauri && canDeleteProperty(window, "isTauri")) {
					delete window.isTauri;
				}
			}

			if (savedOriginals.hadInternals && canAssignProperty(window, "__TAURI_INTERNALS__")) {
				window.__TAURI_INTERNALS__ = savedOriginals.internals;
			} else if (!savedOriginals.hadInternals && canDeleteProperty(window, "__TAURI_INTERNALS__")) {
				delete window.__TAURI_INTERNALS__;
			}
		}
	}

	mockCallbacks.clear();
	savedOriginals = null;
	updateSnapshot({
		active: false,
		mode: "none",
		privilegeMode: "adminpldt",
		routerPreset: "pldtF670l",
		simulateUnsupportedRouter: false,
		forceNextMutationError: false,
		passthroughNativeNotification: false,
		hasRealTauri: detectInitialRealTauri(),
	});
}

export function setDevMockLatency(latencyMs: MockLatencyMs): void {
	updateSnapshot({ latencyMs });
}

export function setDevPrivilegeMode(privilegeMode: DevPrivilegeMode): void {
	updateSnapshot({ privilegeMode });
}

export function setDevRouterPreset(routerPreset: DevRouterPresetId): void {
	updateSnapshot({ routerPreset });
}

export function setDevSimulateUnsupportedRouter(enabled: boolean): void {
	updateSnapshot({ simulateUnsupportedRouter: enabled });
}

export function setDevForceNextMutationError(enabled: boolean): void {
	updateSnapshot({ forceNextMutationError: enabled });
}

export function setDevPassthroughNativeNotification(enabled: boolean): void {
	updateSnapshot({ passthroughNativeNotification: enabled && snapshot.hasRealTauri });
}

export async function invokeRealNativeNotification(
	title: string,
	body: string,
): Promise<boolean | null> {
	const realInvoke =
		savedOriginals?.realInvoke ??
		(typeof window !== "undefined" && typeof window.__TAURI_INTERNALS__?.invoke === "function"
			? window.__TAURI_INTERNALS__.invoke.bind(window.__TAURI_INTERNALS__)
			: null);
	if (!realInvoke) return null;

	nativeNotificationBypassCount += 1;
	try {
		const res = await realInvoke("send_native_notification", { title, body });
		return Boolean(res);
	} finally {
		nativeNotificationBypassCount = Math.max(0, nativeNotificationBypassCount - 1);
	}
}

function subscribe(listener: () => void): () => void {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

export function useDevIpcMock(): DevIpcMockSnapshot {
	return useSyncExternalStore(subscribe, getDevIpcMockSnapshot, getDevIpcMockSnapshot);
}
