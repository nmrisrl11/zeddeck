import type { RouterCapabilities, RouterInfo } from "@/types/router";

/**
 * Default full capability matrix for ZTE Lua/XML (V9+) routers.
 *
 * Mirrors `src-tauri/src/models.rs::RouterCapabilities::zte_lua_v9_full()`.
 */
export const DEFAULT_ZTE_LUA_CAPABILITIES: RouterCapabilities = Object.freeze({
	adapterId: "zte_lua_v9",
	adapterLabel: "ZTE Lua/XML (V9+)",
	ponOptical: true,
	dhcpStaticLeases: true,
	wifiNetworks: true,
	wifiRadioAdvanced: true,
	wifiManualRf: true,
	wifiNearbyScan: true,
	wlanMacFilter: true,
	scheduledBlocking: true,
	portForwarding: true,
	urlFilter: true,
	routerSecurity: true,
	ddns: true,
	routerDiagnostics: true,
	routerLogs: true,
	adminPasswordChange: true,
	reboot: true,
});

/**
 * Boolean capability flag keys on `RouterCapabilities`.
 */
export type RouterCapabilityKey = Exclude<keyof RouterCapabilities, "adapterId" | "adapterLabel">;

/**
 * Resolves the effective capability flags for a connected router, falling back
 * to `DEFAULT_ZTE_LUA_CAPABILITIES` when `info` or `info.capabilities` is absent.
 */
export function resolveRouterCapabilities(info: RouterInfo | null | undefined): RouterCapabilities {
	return info?.capabilities ?? DEFAULT_ZTE_LUA_CAPABILITIES;
}

/**
 * Returns `true` when the active router adapter/firmware supports `key`.
 */
export function hasRouterCapability(
	info: RouterInfo | null | undefined,
	key: RouterCapabilityKey,
): boolean {
	return resolveRouterCapabilities(info)[key];
}

/**
 * Returns a clean, ISP-agnostic display label for the connected router model,
 * falling back to `"Router"` when model metadata is absent or blank.
 */
export function getRouterModelLabel(info: RouterInfo | null | undefined): string {
	const trimmed = info?.model.trim();
	return trimmed && trimmed.length > 0 ? trimmed : "Router";
}
