/**
 * Normalized router domain types and structured IPC error contracts.
 *
 * Mirrors `src-tauri/src/models.rs` and `src-tauri/src/error.rs` using
 * camelCase JSON serialization across the Tauri v2 IPC boundary.
 */

export interface RouterInfo {
	model: string;
	gatewayUrl: string;
	firmwareVersion: string | null;
	hardwareVersion: string | null;
	serialNumber: string | null;
}

export interface RouterStatus {
	connected: boolean;
	uptimeSeconds: number | null;
	cpuUsagePercent: number | null;
	memoryUsagePercent: number | null;
	wifi24gCount: number;
	wifi5gCount: number;
	lanCount: number;
	totalDevices: number;
	lastSyncedAt: number;
}

export type DeviceInterface = "wifi_24g" | "wifi_5g" | "lan";

export interface ConnectedDevice {
	id: string;
	hostname: string;
	ipAddress: string;
	ipv6Address: string | null;
	macAddress: string;
	interface: DeviceInterface;
	ssidIndex: number | null;
	ssidName: string | null;
	lanPort: string | null;
	active: boolean;
	signalStrength: number | null;
	txRateMbps: number | null;
	rxRateMbps: number | null;
}

export type WifiBand = "2.4G" | "5G";

export interface WifiNetwork {
	id: string;
	pskId: string | null;
	alias: string | null;
	band: WifiBand;
	ssid: string;
	enabled: boolean;
	securityMode: string;
	password: string | null;
	hidden: boolean;
}

export interface WifiUpdatePayload {
	id: string;
	ssid: string;
	password: string;
	enabled: boolean;
	hidden: boolean;
}

export type ParentalControlAction = "block_internet" | "url_blacklist" | "url_whitelist";

/**
 * Normalized MAC-based parental control / internet access rule.
 *
 * `daysMask` is a 7-bit day-of-week bitmask:
 * `Sun=64, Mon=32, Tue=16, Wed=8, Thu=4, Fri=2, Sat=1` (`127` = Everyday).
 */
export interface ParentalControlRule {
	id: string;
	name: string;
	macAddress: string;
	enabled: boolean;
	daysMask: number;
	startTime: string;
	endTime: string;
	action: ParentalControlAction;
}

/**
 * Payload sent to create (`id: null`) or update (`id: "<instId>"`) a parental control rule.
 */
export interface ParentalControlPayload {
	id: string | null;
	name: string;
	macAddress: string;
	enabled: boolean;
	daysMask: number;
	startTime: string;
	endTime: string;
}

export interface DashboardState {
	info: RouterInfo;
	status: RouterStatus;
	devices: ConnectedDevice[];
	wifi: WifiNetwork[];
	parentalControls: ParentalControlRule[];
}

export interface SavedProfile {
	gatewayUrl: string;
	username: string;
	hasSavedPassword: boolean;
}

export interface ConnectRouterPayload {
	gateway: string;
	username: string;
	password: string;
	save: boolean;
}

export const ROUTER_ERROR_CODES = [
	"invalidGateway",
	"unreachable",
	"invalidCredentials",
	"sessionLocked",
	"sessionExpired",
	"unsupportedPrivilege",
	"validationError",
	"parseError",
	"keychainError",
	"httpError",
] as const;

export type RouterErrorCode = (typeof ROUTER_ERROR_CODES)[number];

export interface RouterErrorPayload {
	code: RouterErrorCode;
	message: string;
}

export type ConnectionState =
	| { status: "idle" }
	| { status: "connecting" }
	| { status: "connected"; info: RouterInfo }
	| { status: "error"; error: RouterErrorPayload };
