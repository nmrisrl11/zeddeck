import type { Page } from "@playwright/test";
import type {
	AdminPasswordPayload,
	ConnectedDevice,
	ConnectRouterPayload,
	DashboardState,
	NearbyWifiNetwork,
	NetworkTelemetry,
	ParentalControlPayload,
	ParentalControlRule,
	RouterErrorCode,
	RouterInfo,
	SavedProfile,
	WifiAdvancedSettings,
	WifiBand,
	WifiNetwork,
	WifiUpdatePayload,
	WlanMacFilterMode,
	WlanMacFilterRule,
	WlanMacFilterRulePayload,
	WlanMacFilterState,
} from "@/types/router";

export interface RecordedInvocation {
	command: string;
	args: Record<string, unknown>;
}

export interface MockTauriOptions {
	savedProfile?: SavedProfile | null;
	failConnectWith?: Extract<
		RouterErrorCode,
		"invalidCredentials" | "sessionLocked" | "unreachable"
	>;
	rebootUnsupported?: boolean;
	info?: RouterInfo;
	devices?: ConnectedDevice[];
	wifi?: WifiNetwork[];
	parentalControls?: ParentalControlRule[];
	wlanMacFilter?: WlanMacFilterState;
	wifiAdvanced?: WifiAdvancedSettings;
	nearby24g?: NearbyWifiNetwork[];
	nearby5g?: NearbyWifiNetwork[];
	networkTelemetry?: NetworkTelemetry;
}

interface MockRuntimeState {
	savedProfile: SavedProfile | null;
	failConnectWith: MockTauriOptions["failConnectWith"] | null;
	rebootUnsupported: boolean;
	info: RouterInfo;
	devices: ConnectedDevice[];
	wifi: WifiNetwork[];
	parentalControls: ParentalControlRule[];
	wlanMacFilter: WlanMacFilterState;
	wifiAdvanced: WifiAdvancedSettings;
	nearby24g: NearbyWifiNetwork[];
	nearby5g: NearbyWifiNetwork[];
	networkTelemetry: NetworkTelemetry;
	minimizeToTray: boolean;
	trayStatus: string;
}

declare global {
	interface Window {
		isTauri?: boolean;
		__TAURI_INTERNALS__?: {
			invoke: (cmd: string, args?: Record<string, unknown>) => Promise<unknown>;
			transformCallback: (callback?: (response: unknown) => void, once?: boolean) => number;
			unregisterCallback: (id: number) => void;
			convertFileSrc: (filePath: string, protocol?: string) => string;
			metadata: {
				currentWindow: { label: string };
				currentWebview: { label: string; windowLabel: string };
			};
		};
		__ZEDDECK_MOCK_INVOCATIONS__?: RecordedInvocation[];
	}
}

export const DEFAULT_ROUTER_INFO: RouterInfo = {
	model: "ZTE F670L",
	gatewayUrl: "https://192.168.1.1",
	firmwareVersion: "V9.0.10P1N1",
	hardwareVersion: "V9.0",
	serialNumber: "ZTEGC0001234",
};

export const DEFAULT_DEVICES: ConnectedDevice[] = [
	{
		id: "dev-1",
		hostname: "studio-laptop",
		ipAddress: "192.168.1.20",
		ipv6Address: "fe80::200:ff:fe00:11",
		macAddress: "02:00:00:00:00:11",
		interface: "wifi_5g",
		ssidIndex: 5,
		ssidName: "HomeWiFi_5G",
		lanPort: null,
		active: true,
		signalStrength: -54,
		txRateMbps: 866,
		rxRateMbps: 780,
	},
	{
		id: "dev-2",
		hostname: "living-tv",
		ipAddress: "192.168.1.21",
		ipv6Address: null,
		macAddress: "02:00:00:00:00:12",
		interface: "wifi_5g",
		ssidIndex: 5,
		ssidName: "HomeWiFi_5G",
		lanPort: null,
		active: true,
		signalStrength: -62,
		txRateMbps: 433,
		rxRateMbps: 390,
	},
	{
		id: "dev-3",
		hostname: "kitchen-speaker",
		ipAddress: "192.168.1.30",
		ipv6Address: null,
		macAddress: "02:00:00:00:00:21",
		interface: "wifi_24g",
		ssidIndex: 1,
		ssidName: "HomeWiFi",
		lanPort: null,
		active: true,
		signalStrength: -71,
		txRateMbps: 72,
		rxRateMbps: 65,
	},
	{
		id: "dev-4",
		hostname: "desk-workstation",
		ipAddress: "192.168.1.40",
		ipv6Address: null,
		macAddress: "02:00:00:00:00:31",
		interface: "lan",
		ssidIndex: null,
		ssidName: null,
		lanPort: "LAN1",
		active: true,
		signalStrength: null,
		txRateMbps: 1000,
		rxRateMbps: 1000,
	},
];

export const DEFAULT_WIFI_NETWORKS: WifiNetwork[] = [
	{
		id: "DEV.WIFI.AP1",
		pskId: "DEV.WIFI.AP1.PSK1",
		alias: "SSID1",
		band: "2.4G",
		ssid: "HomeWiFi",
		enabled: true,
		securityMode: "WPA2-PSK-AES",
		password: "SyntheticPass24",
		hidden: false,
	},
	{
		id: "DEV.WIFI.AP5",
		pskId: "DEV.WIFI.AP5.PSK1",
		alias: "SSID5",
		band: "5G",
		ssid: "HomeWiFi_5G",
		enabled: true,
		securityMode: "WPA2-PSK-AES",
		password: "SyntheticPass5G",
		hidden: false,
	},
];

export const DEFAULT_PARENTAL_CONTROLS: ParentalControlRule[] = [
	{
		id: "IGD.PC.RULE1",
		name: "Bedtime-Tablet",
		macAddress: "02:00:00:00:00:88",
		enabled: true,
		daysMask: 127,
		startTime: "22:00",
		endTime: "23:59",
		action: "block_internet",
	},
];

export const DEFAULT_WLAN_MAC_FILTER: WlanMacFilterState = {
	policies: [
		{ ssidId: "DEV.WIFI.AP1", alias: "SSID1", band: "2.4G", mode: "ban" },
		{ ssidId: "DEV.WIFI.AP5", alias: "SSID5", band: "5G", mode: "ban" },
		{ ssidId: "DEV.WIFI.AP2", alias: "SSID2", band: "2.4G", mode: "disabled" },
	],
	rules: [
		{
			id: "IGD.LD1.WLAN1.ACL1",
			name: "Guest-Phone",
			ssidId: "DEV.WIFI.AP1",
			ssidAlias: "SSID1",
			macAddress: "02:00:00:00:00:99",
		},
	],
};

export const DEFAULT_WIFI_ADVANCED: WifiAdvancedSettings = {
	radios: [
		{ id: "DEV.WIFI.RD1", band: "2.4G", enabled: true },
		{ id: "DEV.WIFI.RD2", band: "5G", enabled: true },
	],
	bandSteeringEnabled: false,
	ssidSyncEnabled: false,
	isolateAllSsid: false,
	wpsEnabled: false,
};

export const DEFAULT_NEARBY_24G: NearbyWifiNetwork[] = [
	{
		ssid: "CafeGuest",
		bssid: "02:00:00:00:AA:01",
		band: "2.4G",
		channel: 11,
		rssi: -82,
		securityMode: "WPA2-PSK",
	},
	{
		ssid: "NeighborStrong",
		bssid: "02:00:00:00:AA:02",
		band: "2.4G",
		channel: 6,
		rssi: -48,
		securityMode: "WPA2-PSK-AES",
	},
	{
		ssid: "UpstairsMesh",
		bssid: "02:00:00:00:AA:03",
		band: "2.4G",
		channel: 1,
		rssi: -69,
		securityMode: "WPA3-SAE",
	},
];

export const DEFAULT_NEARBY_5G: NearbyWifiNetwork[] = [
	{
		ssid: "Office5G",
		bssid: "02:00:00:00:BB:01",
		band: "5G",
		channel: 149,
		rssi: -76,
		securityMode: "WPA2-PSK",
	},
	{
		ssid: "Fiber5G",
		bssid: "02:00:00:00:BB:02",
		band: "5G",
		channel: 36,
		rssi: -55,
		securityMode: "WPA2-PSK-AES",
	},
];

export const DEFAULT_NETWORK_TELEMETRY: NetworkTelemetry = {
	wanConnections: [
		{
			id: "IGD.WD1.WCD1.WCPPP1",
			name: "1_INTERNET_R_VID_1030",
			status: "Connected",
			ipAddress: "198.51.100.42",
			ipv6Address: "2001:db8::42",
			gateway: "198.51.100.1",
			dnsServers: ["198.51.100.53", "203.0.113.53"],
			uptimeSeconds: 93_780,
			connectionType: "PPPoE",
		},
	],
	lanPorts: [
		{
			id: "LAN1",
			name: "LAN1",
			linked: true,
			speedMbps: 1000,
			duplex: "Full",
			rxBytes: 1_572_864_000,
			txBytes: 524_288_000,
			rxPackets: 1_200_000,
			txPackets: 450_000,
		},
		{
			id: "LAN2",
			name: "LAN2",
			linked: false,
			speedMbps: null,
			duplex: null,
			rxBytes: 0,
			txBytes: 0,
			rxPackets: 0,
			txPackets: 0,
		},
		{
			id: "LAN3",
			name: "LAN3",
			linked: true,
			speedMbps: 100,
			duplex: "Full",
			rxBytes: 42_000_000,
			txBytes: 12_000_000,
			rxPackets: 35_000,
			txPackets: 11_000,
		},
		{
			id: "LAN4",
			name: "LAN4",
			linked: false,
			speedMbps: null,
			duplex: null,
			rxBytes: 0,
			txBytes: 0,
			rxPackets: 0,
			txPackets: 0,
		},
	],
};

function buildInitialState(options: MockTauriOptions = {}): MockRuntimeState {
	return {
		savedProfile: options.savedProfile ?? null,
		failConnectWith: options.failConnectWith ?? null,
		rebootUnsupported: options.rebootUnsupported ?? false,
		info: options.info ? { ...options.info } : { ...DEFAULT_ROUTER_INFO },
		devices: (options.devices ?? DEFAULT_DEVICES).map((d) => ({ ...d })),
		wifi: (options.wifi ?? DEFAULT_WIFI_NETWORKS).map((w) => ({ ...w })),
		parentalControls: (options.parentalControls ?? DEFAULT_PARENTAL_CONTROLS).map((r) => ({
			...r,
		})),
		wlanMacFilter: {
			policies: (options.wlanMacFilter?.policies ?? DEFAULT_WLAN_MAC_FILTER.policies).map((p) => ({
				...p,
			})),
			rules: (options.wlanMacFilter?.rules ?? DEFAULT_WLAN_MAC_FILTER.rules).map((r) => ({
				...r,
			})),
		},
		wifiAdvanced: {
			radios: (options.wifiAdvanced?.radios ?? DEFAULT_WIFI_ADVANCED.radios).map((r) => ({
				...r,
			})),
			bandSteeringEnabled:
				options.wifiAdvanced && "bandSteeringEnabled" in options.wifiAdvanced
					? options.wifiAdvanced.bandSteeringEnabled
					: DEFAULT_WIFI_ADVANCED.bandSteeringEnabled,
			ssidSyncEnabled:
				options.wifiAdvanced && "ssidSyncEnabled" in options.wifiAdvanced
					? options.wifiAdvanced.ssidSyncEnabled
					: DEFAULT_WIFI_ADVANCED.ssidSyncEnabled,
			isolateAllSsid:
				options.wifiAdvanced && "isolateAllSsid" in options.wifiAdvanced
					? options.wifiAdvanced.isolateAllSsid
					: DEFAULT_WIFI_ADVANCED.isolateAllSsid,
			wpsEnabled:
				options.wifiAdvanced && "wpsEnabled" in options.wifiAdvanced
					? options.wifiAdvanced.wpsEnabled
					: DEFAULT_WIFI_ADVANCED.wpsEnabled,
		},
		nearby24g: (options.nearby24g ?? DEFAULT_NEARBY_24G).map((n) => ({ ...n })),
		nearby5g: (options.nearby5g ?? DEFAULT_NEARBY_5G).map((n) => ({ ...n })),
		networkTelemetry: {
			wanConnections: (
				options.networkTelemetry?.wanConnections ?? DEFAULT_NETWORK_TELEMETRY.wanConnections
			).map((w) => ({ ...w, dnsServers: [...w.dnsServers] })),
			lanPorts: (options.networkTelemetry?.lanPorts ?? DEFAULT_NETWORK_TELEMETRY.lanPorts).map(
				(p) => ({ ...p }),
			),
		},
		minimizeToTray: false,
		trayStatus: "ZedDeck — Disconnected",
	};
}

/**
 * Injects a stateful mock `window.__TAURI_INTERNALS__` bridge supporting all 27
 * ZedDeck IPC commands and records every command invocation for assertions.
 */
export async function installMockTauri(page: Page, options: MockTauriOptions = {}): Promise<void> {
	await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
	const initialState = buildInitialState(options);

	await page.addInitScript((seed: MockRuntimeState) => {
		const state: MockRuntimeState = structuredClone(seed);
		const invocations: RecordedInvocation[] = [];
		const callbacks = new Map<number, (response: unknown) => void>();
		let nextCallbackId = 1;
		let nextParentalId = 100;
		let nextWlanRuleId = 100;

		function clone<T>(value: T): T {
			return structuredClone(value);
		}

		function buildDashboard(): DashboardState {
			let wifi24gCount = 0;
			let wifi5gCount = 0;
			let lanCount = 0;
			for (const device of state.devices) {
				if (device.interface === "wifi_24g") wifi24gCount += 1;
				else if (device.interface === "wifi_5g") wifi5gCount += 1;
				else if (device.interface === "lan") lanCount += 1;
			}
			return {
				info: clone(state.info),
				status: {
					connected: true,
					uptimeSeconds: 184_260,
					cpuUsagePercent: 18,
					memoryUsagePercent: 46,
					wifi24gCount,
					wifi5gCount,
					lanCount,
					totalDevices: state.devices.length,
					lastSyncedAt: Math.floor(Date.now() / 1000),
				},
				devices: clone(state.devices),
				wifi: clone(state.wifi),
				parentalControls: clone(state.parentalControls),
			};
		}

		function makeConnectError(code: "invalidCredentials" | "sessionLocked" | "unreachable"): {
			code: RouterErrorCode;
			message: string;
		} {
			if (code === "invalidCredentials") {
				return { code, message: "Router rejected the supplied credentials." };
			}
			if (code === "sessionLocked") {
				return { code, message: "Another admin session is currently active." };
			}
			return { code, message: "Unable to reach gateway on the local network." };
		}

		async function invoke(cmd: string, args: Record<string, unknown> = {}): Promise<unknown> {
			invocations.push({ command: cmd, args: clone(args) });

			switch (cmd) {
				case "get_saved_profile":
					return state.savedProfile ? clone(state.savedProfile) : null;

				case "connect_router": {
					const payload = args.payload as ConnectRouterPayload;
					if (state.failConnectWith) {
						throw makeConnectError(state.failConnectWith);
					}
					state.info = {
						...state.info,
						gatewayUrl: payload.gateway,
					};
					if (payload.save) {
						state.savedProfile = {
							gatewayUrl: payload.gateway,
							username: payload.username,
							hasSavedPassword: true,
						};
					}
					return clone(state.info);
				}

				case "connect_saved_router": {
					if (state.failConnectWith) {
						throw makeConnectError(state.failConnectWith);
					}
					if (!state.savedProfile) {
						throw { code: "keychainError", message: "No saved router profile found." };
					}
					state.info = {
						...state.info,
						gatewayUrl: state.savedProfile.gatewayUrl,
					};
					return clone(state.info);
				}

				case "disconnect_router":
					return undefined;

				case "clear_saved_profile":
					state.savedProfile = null;
					return undefined;

				case "fetch_dashboard_state":
					return buildDashboard();

				case "update_wifi_network": {
					const payload = args.payload as WifiUpdatePayload;
					state.wifi = state.wifi.map((network) =>
						network.id === payload.id
							? {
									...network,
									ssid: payload.ssid,
									password: payload.password,
									enabled: payload.enabled,
									hidden: payload.hidden,
								}
							: network,
					);
					return undefined;
				}

				case "reboot_router": {
					if (state.rebootUnsupported) {
						throw {
							code: "unsupportedPrivilege",
							message: "Standard router account does not permit remote reboot.",
						};
					}
					return undefined;
				}

				case "get_parental_controls":
					return clone(state.parentalControls);

				case "save_parental_control": {
					const payload = args.payload as ParentalControlPayload;
					if (payload.id === null) {
						const created: ParentalControlRule = {
							id: `IGD.PC.RULE${nextParentalId++}`,
							name: payload.name,
							macAddress: payload.macAddress.toUpperCase(),
							enabled: payload.enabled,
							daysMask: payload.daysMask,
							startTime: payload.startTime,
							endTime: payload.endTime,
							action: "block_internet",
						};
						state.parentalControls = [...state.parentalControls, created];
					} else {
						state.parentalControls = state.parentalControls.map((rule) =>
							rule.id === payload.id
								? {
										...rule,
										name: payload.name,
										macAddress: payload.macAddress.toUpperCase(),
										enabled: payload.enabled,
										daysMask: payload.daysMask,
										startTime: payload.startTime,
										endTime: payload.endTime,
									}
								: rule,
						);
					}
					return undefined;
				}

				case "delete_parental_control": {
					const id = String(args.id ?? "");
					state.parentalControls = state.parentalControls.filter((rule) => rule.id !== id);
					return undefined;
				}

				case "get_wlan_mac_filter_state":
					return clone(state.wlanMacFilter);

				case "set_wlan_mac_filter_policy": {
					const ssidId = String(args.ssidId ?? "");
					const mode = args.mode as WlanMacFilterMode;
					state.wlanMacFilter = {
						...state.wlanMacFilter,
						policies: state.wlanMacFilter.policies.map((policy) =>
							policy.ssidId === ssidId ? { ...policy, mode } : policy,
						),
					};
					return undefined;
				}

				case "save_wlan_mac_filter_rule": {
					const payload = args.payload as WlanMacFilterRulePayload;
					const policy = state.wlanMacFilter.policies.find((p) => p.ssidId === payload.ssidId);
					const ssidAlias = policy?.alias ?? payload.ssidId;
					if (payload.id === null) {
						const created: WlanMacFilterRule = {
							id: `IGD.LD1.WLAN.ACL${nextWlanRuleId++}`,
							name: payload.name,
							ssidId: payload.ssidId,
							ssidAlias,
							macAddress: payload.macAddress.toUpperCase(),
						};
						state.wlanMacFilter = {
							...state.wlanMacFilter,
							rules: [...state.wlanMacFilter.rules, created],
						};
					} else {
						state.wlanMacFilter = {
							...state.wlanMacFilter,
							rules: state.wlanMacFilter.rules.map((rule) =>
								rule.id === payload.id
									? {
											...rule,
											name: payload.name,
											ssidId: payload.ssidId,
											ssidAlias,
											macAddress: payload.macAddress.toUpperCase(),
										}
									: rule,
							),
						};
					}
					return undefined;
				}

				case "delete_wlan_mac_filter_rule": {
					const id = String(args.id ?? "");
					state.wlanMacFilter = {
						...state.wlanMacFilter,
						rules: state.wlanMacFilter.rules.filter((rule) => rule.id !== id),
					};
					return undefined;
				}

				case "get_wifi_advanced_settings":
					return clone(state.wifiAdvanced);

				case "set_wifi_radio_enabled": {
					const radioId = String(args.radioId ?? "");
					const enabled = Boolean(args.enabled);
					state.wifiAdvanced = {
						...state.wifiAdvanced,
						radios: state.wifiAdvanced.radios.map((radio) =>
							radio.id === radioId ? { ...radio, enabled } : radio,
						),
					};
					return undefined;
				}

				case "set_band_steering_enabled": {
					state.wifiAdvanced = {
						...state.wifiAdvanced,
						bandSteeringEnabled: Boolean(args.enabled),
					};
					return undefined;
				}

				case "set_isolate_all_ssid": {
					state.wifiAdvanced = {
						...state.wifiAdvanced,
						isolateAllSsid: Boolean(args.enabled),
					};
					return undefined;
				}

				case "set_wps_enabled": {
					state.wifiAdvanced = {
						...state.wifiAdvanced,
						wpsEnabled: Boolean(args.enabled),
					};
					return undefined;
				}

				case "trigger_channel_refresh":
					return undefined;

				case "scan_surrounding_wifi": {
					const band = args.band as WifiBand;
					return clone(band === "5G" ? state.nearby5g : state.nearby24g);
				}

				case "get_network_telemetry":
					return clone(state.networkTelemetry);

				case "change_admin_password": {
					const payload = args.payload as AdminPasswordPayload;
					if (!payload.currentPassword || !payload.newPassword) {
						throw { code: "validationError", message: "Password fields cannot be empty." };
					}
					return undefined;
				}

				case "set_minimize_to_tray":
					state.minimizeToTray = Boolean(args.enabled);
					return undefined;

				case "update_tray_status":
					state.trayStatus = String(args.label ?? "");
					return undefined;

				case "open_project_link":
					return undefined;

				default:
					throw { code: "httpError", message: `Unhandled mock Tauri command: ${cmd}` };
			}
		}

		window.isTauri = true;
		window.__ZEDDECK_MOCK_INVOCATIONS__ = invocations;
		window.__TAURI_INTERNALS__ = {
			invoke,
			transformCallback(callback?: (response: unknown) => void, _once = false): number {
				const id = nextCallbackId++;
				if (callback) {
					callbacks.set(id, callback);
				}
				return id;
			},
			unregisterCallback(id: number): void {
				callbacks.delete(id);
			},
			convertFileSrc(filePath: string, protocol = "asset"): string {
				return `${protocol}://localhost/${encodeURIComponent(filePath)}`;
			},
			metadata: {
				currentWindow: { label: "main" },
				currentWebview: { label: "main", windowLabel: "main" },
			},
		};
	}, initialState);
}

export async function getInvocations(page: Page): Promise<RecordedInvocation[]> {
	return page.evaluate(() => window.__ZEDDECK_MOCK_INVOCATIONS__ ?? []);
}

export async function getInvocationsByCommand(
	page: Page,
	command: string,
): Promise<RecordedInvocation[]> {
	const all = await getInvocations(page);
	return all.filter((entry) => entry.command === command);
}

export async function connectViaManualForm(
	page: Page,
	options: { gateway?: string; username?: string; password?: string; save?: boolean } = {},
): Promise<void> {
	if (options.gateway !== undefined) {
		await page.getByLabel("Gateway URL").fill(options.gateway);
	}
	if (options.username !== undefined) {
		await page.getByLabel("Username").fill(options.username);
	}
	await page.getByLabel("Password", { exact: true }).fill(options.password ?? "RouterPass123!");
	if (options.save) {
		await page.getByRole("checkbox").check();
	}
	await page.getByRole("button", { name: /^Sign in to Router$/ }).click();
}

export async function connectViaSavedProfile(page: Page): Promise<void> {
	await page
		.getByRole("region", { name: "Saved router profile" })
		.getByRole("button", { name: /Quick Connect/ })
		.click();
}
