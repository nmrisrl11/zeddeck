import { invoke } from "@tauri-apps/api/core";

import {
	ROUTER_ERROR_CODES,
	type ConnectRouterPayload,
	type DashboardState,
	type ParentalControlPayload,
	type ParentalControlRule,
	type RouterErrorCode,
	type RouterErrorPayload,
	type RouterInfo,
	type SavedProfile,
	type WifiUpdatePayload,
} from "@/types/router";

const ROUTER_ERROR_CODE_SET: ReadonlySet<string> = new Set(ROUTER_ERROR_CODES);
const FALLBACK_ERROR_MESSAGE = "Unexpected error while communicating with the router.";

function isRouterErrorCode(value: unknown): value is RouterErrorCode {
	return typeof value === "string" && ROUTER_ERROR_CODE_SET.has(value);
}

function isRouterErrorPayload(value: unknown): value is RouterErrorPayload {
	if (typeof value !== "object" || value === null) {
		return false;
	}
	const record = value as Record<string, unknown>;
	return isRouterErrorCode(record.code) && typeof record.message === "string";
}

/**
 * Typed error raised by all Tauri router IPC commands.
 */
export class RouterApiError extends Error {
	readonly code: RouterErrorCode;

	constructor(code: RouterErrorCode, message: string) {
		super(message);
		this.name = "RouterApiError";
		this.code = code;
		Object.setPrototypeOf(this, new.target.prototype);
	}

	toPayload(): RouterErrorPayload {
		return {
			code: this.code,
			message: this.message,
		};
	}
}

/**
 * Normalizes any rejected Tauri IPC value into a structured `RouterApiError`.
 */
export function parseRouterError(err: unknown): RouterApiError {
	if (err instanceof RouterApiError) {
		return err;
	}

	if (isRouterErrorPayload(err)) {
		return new RouterApiError(err.code, err.message);
	}

	if (typeof err === "string") {
		try {
			const parsed: unknown = JSON.parse(err);
			if (isRouterErrorPayload(parsed)) {
				return new RouterApiError(parsed.code, parsed.message);
			}
		} catch {
			// Not JSON; fall through and treat as plain error text.
		}
		return new RouterApiError("httpError", err.trim() || FALLBACK_ERROR_MESSAGE);
	}

	if (err instanceof Error) {
		return new RouterApiError("httpError", err.message.trim() || FALLBACK_ERROR_MESSAGE);
	}

	return new RouterApiError("httpError", FALLBACK_ERROR_MESSAGE);
}

/**
 * Shared IPC wrapper that invokes a Rust Tauri command and normalizes errors.
 */
async function invokeRouter<T>(command: string, args?: Record<string, unknown>): Promise<T> {
	try {
		return await invoke<T>(command, args);
	} catch (err: unknown) {
		throw parseRouterError(err);
	}
}

export function connectRouter(payload: ConnectRouterPayload): Promise<RouterInfo> {
	return invokeRouter<RouterInfo>("connect_router", { payload });
}

export function connectSavedRouter(): Promise<RouterInfo> {
	return invokeRouter<RouterInfo>("connect_saved_router");
}

export function disconnectRouter(): Promise<void> {
	return invokeRouter<void>("disconnect_router");
}

export function getSavedProfile(): Promise<SavedProfile | null> {
	return invokeRouter<SavedProfile | null>("get_saved_profile");
}

export function clearSavedProfile(): Promise<void> {
	return invokeRouter<void>("clear_saved_profile");
}

export function fetchDashboardState(): Promise<DashboardState> {
	return invokeRouter<DashboardState>("fetch_dashboard_state");
}

export function getParentalControls(): Promise<ParentalControlRule[]> {
	return invokeRouter<ParentalControlRule[]>("get_parental_controls");
}

export function saveParentalControl(payload: ParentalControlPayload): Promise<void> {
	return invokeRouter<void>("save_parental_control", { payload });
}

export function deleteParentalControl(id: string): Promise<void> {
	return invokeRouter<void>("delete_parental_control", { id });
}

export function updateWifiNetwork(payload: WifiUpdatePayload): Promise<void> {
	return invokeRouter<void>("update_wifi_network", { payload });
}

export function rebootRouter(): Promise<void> {
	return invokeRouter<void>("reboot_router");
}
