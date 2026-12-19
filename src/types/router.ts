/**
 * Normalized router domain types and structured IPC error contracts.
 *
 * Mirrors `src-tauri/src/models.rs` and `src-tauri/src/error.rs` using
 * camelCase JSON serialization across the Tauri v2 IPC boundary.
 */

/**
 * Capability flags reported by the active router adapter/firmware.
 *
 * Mirrors `src-tauri/src/models.rs::RouterCapabilities`.
 */
export interface RouterCapabilities {
	adapterId: string;
	adapterLabel: string;
	ponOptical: boolean;
	dhcpStaticLeases: boolean;
	wifiNetworks: boolean;
	wifiRadioAdvanced: boolean;
	wifiManualRf: boolean;
	wifiNearbyScan: boolean;
	wlanMacFilter: boolean;
	scheduledBlocking: boolean;
	portForwarding: boolean;
	urlFilter: boolean;
	routerSecurity: boolean;
	ddns: boolean;
	routerDiagnostics: boolean;
	routerLogs: boolean;
	adminPasswordChange: boolean;
	reboot: boolean;
}

export interface RouterInfo {
	model: string;
	gatewayUrl: string;
	firmwareVersion: string | null;
	hardwareVersion: string | null;
	serialNumber: string | null;
	capabilities?: RouterCapabilities;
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
	currentMode?: string | null;
	channelWidth?: string | null;
	snr?: number | null;
	noise?: number | null;
	mcs?: number | null;
	connectTime?: string | null;
	linkTimeSeconds?: number | null;
	rxBytes?: number | null;
	txBytes?: number | null;
	rxPackets?: number | null;
	txPackets?: number | null;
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
	vapIsolationEnabled?: boolean | null;
	maxClients?: number | null;
}

export interface WifiUpdatePayload {
	id: string;
	ssid: string;
	password: string;
	enabled: boolean;
	hidden: boolean;
	vapIsolationEnabled?: boolean | null;
	maxClients?: number | null;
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

/**
 * Enforcement mode for per-SSID WLAN MAC filtering.
 */
export type WlanMacFilterMode = "disabled" | "ban" | "allow";

/**
 * Per-SSID WLAN MAC filter policy.
 */
export interface WlanMacFilterPolicy {
	ssidId: string;
	alias: string;
	band: WifiBand;
	mode: WlanMacFilterMode;
}

/**
 * Individual WLAN MAC filter entry configured on the router.
 */
export interface WlanMacFilterRule {
	id: string;
	name: string;
	ssidId: string;
	ssidAlias: string;
	macAddress: string;
}

/**
 * Combined per-SSID WLAN MAC filter policies and rules.
 */
export interface WlanMacFilterState {
	policies: WlanMacFilterPolicy[];
	rules: WlanMacFilterRule[];
}

/**
 * Payload to create (`id: null`) or update (`id: "<instId>"`) a WLAN MAC filter rule.
 */
export interface WlanMacFilterRulePayload {
	id: string | null;
	name: string;
	ssidId: string;
	macAddress: string;
}

/**
 * Transport protocol matched by a router NAT port forwarding rule.
 */
export type PortForwardingProtocol = "tcp" | "udp" | "both";

/**
 * Normalized router NAT port forwarding rule.
 */
export interface PortForwardingRule {
	id: string;
	name: string;
	enabled: boolean;
	protocol: PortForwardingProtocol;
	internalClient: string;
	externalPortStart: number;
	externalPortEnd: number;
	internalPortStart: number;
	internalPortEnd: number;
	remoteHostStart: string;
	remoteHostEnd: string;
	allInterface: boolean;
	interfaceId: string | null;
}

/**
 * Payload to create (`id: null`) or update (`id: "<instId>"`) a port forwarding rule.
 */
export interface PortForwardingPayload {
	id: string | null;
	name: string;
	enabled: boolean;
	protocol: PortForwardingProtocol;
	internalClient: string;
	externalPortStart: number;
	externalPortEnd: number;
	internalPortStart: number;
	internalPortEnd: number;
	remoteHostStart?: string | null;
	remoteHostEnd?: string | null;
}

/**
 * Physical Wi-Fi radio power state (`2.4G` / `5G`).
 */
export interface WifiRadioState {
	id: string;
	band: WifiBand;
	enabled: boolean;
}

/**
 * Wi-Fi radio sleep / timer schedule (`HH:MM` 24-hour clock; overnight allowed).
 */
export interface WifiRadioSchedule {
	enabled: boolean;
	startTime: string;
	endTime: string;
}

/**
 * Wi-Fi Band Steering tuning configuration (`-95..=-30` dBm RSSI thresholds).
 */
export interface BandSteeringConfig {
	enabled: boolean;
	loadBalanceEnabled: boolean;
	rssiLimit24g: number;
	rssiLimit5g: number;
}

/**
 * Aggregated Wi-Fi radio power and advanced toggle settings.
 */
export interface WifiAdvancedSettings {
	radios: WifiRadioState[];
	bandSteeringEnabled: boolean | null;
	ssidSyncEnabled: boolean | null;
	isolateAllSsid: boolean | null;
	wpsEnabled: boolean | null;
	radioSchedule?: WifiRadioSchedule | null;
	bandSteeringConfig?: BandSteeringConfig | null;
}

/**
 * Neighboring Wi-Fi access point discovered by the router's RF survey.
 */
export interface NearbyWifiNetwork {
	ssid: string;
	bssid: string;
	band: WifiBand;
	channel: number | null;
	rssi: number | null;
	securityMode: string;
}

/**
 * Active or configured WAN internet uplink status.
 */
export interface WanConnectionStatus {
	id: string;
	name: string;
	status: string;
	ipAddress: string | null;
	ipv6Address: string | null;
	gateway: string | null;
	dnsServers: string[];
	uptimeSeconds: number | null;
	connectionType: string;
}

/**
 * Physical Ethernet LAN port link status and traffic counters (`LAN1`–`LAN4`).
 */
export interface LanPortStatus {
	id: string;
	name: string;
	linked: boolean;
	speedMbps: number | null;
	duplex: string | null;
	rxBytes: number;
	txBytes: number;
	rxPackets: number;
	txPackets: number;
}

/**
 * Combined WAN uplink and physical LAN Ethernet port telemetry.
 */
export interface NetworkTelemetry {
	wanConnections: WanConnectionStatus[];
	lanPorts: LanPortStatus[];
}

/**
 * Read-only GPON / Fiber optical transceiver telemetry reported by the ONT.
 */
export interface PonOpticalInfo {
	rxPowerDbm: number | null;
	txPowerDbm: number | null;
	temperatureC: number | null;
	voltageMv: number | null;
	biasCurrentMa: number | null;
	losActive: boolean;
	onuId: number | null;
	regStatusCode: number | null;
	ponUptimeSeconds: number | null;
}

/**
 * Read-only LAN DHCP pool & DNS summary reported by the router.
 */
export interface DhcpPoolConfig {
	enabled: boolean;
	routerIp: string;
	subnetMask: string;
	minAddress: string;
	maxAddress: string;
	leaseTimeSeconds: number;
	dnsServer1: string;
	dnsServer2: string;
	dnsServerSource: string;
}

/**
 * Static DHCP MAC-to-IPv4 reservation rule.
 */
export interface DhcpStaticLease {
	id: string;
	name: string;
	macAddress: string;
	ipAddress: string;
}

/**
 * Payload to create (`id: null`) or update (`id: "<instId>"`) a DHCP static lease.
 */
export interface DhcpStaticLeasePayload {
	id: string | null;
	name: string;
	macAddress: string;
	ipAddress: string;
}

/**
 * Combined LAN DHCP pool config and static IPv4 reservations.
 */
export interface DhcpState {
	pool: DhcpPoolConfig;
	staticLeases: DhcpStaticLease[];
}

/**
 * Per-band Wi-Fi RF channel, channel width, and transmit power configuration.
 */
export interface WifiRadioRfConfig {
	id: string;
	band: WifiBand;
	autoChannel: boolean;
	autoChannelSkipDfs: boolean;
	channel: string;
	availableChannels: string[];
	bandwidth: string;
	txPowerPercent: number;
	standard: string;
}

/**
 * Payload to update a Wi-Fi band's RF channel, channel width, and transmit power.
 */
export interface WifiRadioRfPayload {
	id: string;
	autoChannel: boolean;
	autoChannelSkipDfs: boolean;
	channel: string;
	bandwidth: string;
	txPowerPercent: number;
}

/**
 * Router firewall protection level preset.
 */
export type FirewallLevel = "low" | "medium" | "high";

/**
 * Router DMZ host configuration.
 */
export interface DmzConfig {
	enabled: boolean;
	internalClient: string;
	wanInterface: string;
}

/**
 * Payload to update DMZ host forwarding settings.
 */
export interface DmzPayload {
	enabled: boolean;
	internalClient: string;
}

/**
 * Router SPI Firewall and Anti-DoS protection configuration.
 */
export interface FirewallConfig {
	enabled: boolean;
	level: FirewallLevel;
	dosEnabled: boolean;
	dosThreshold: number;
}

/**
 * Payload to update router SPI Firewall and Anti-DoS settings.
 */
export interface FirewallConfigPayload {
	enabled: boolean;
	level: FirewallLevel;
	dosEnabled: boolean;
	dosThreshold: number;
}

/**
 * Router UPnP IGD configuration.
 */
export interface UpnpConfig {
	enabled: boolean;
	advertisementPeriodMinutes: number;
	ttl: number;
}

/**
 * Payload to update UPnP IGD settings.
 */
export interface UpnpConfigPayload {
	enabled: boolean;
	advertisementPeriodMinutes: number;
	ttl: number;
}

/**
 * Aggregated router security and UPnP IGD settings.
 */
export interface RouterSecurityState {
	dmz: DmzConfig;
	firewall: FirewallConfig;
	upnp: UpnpConfig;
}

/**
 * URL filter enforcement mode configured on the router.
 */
export type UrlFilterMode = "blacklist" | "whitelist";

/**
 * Individual router URL filter rule.
 */
export interface UrlFilterRule {
	id: string;
	name: string;
	url: string;
}

/**
 * Combined URL filter global policy and rule list.
 */
export interface UrlFilterState {
	enabled: boolean;
	mode: UrlFilterMode;
	rules: UrlFilterRule[];
}

/**
 * Payload to toggle URL filtering or switch blacklist/whitelist mode.
 */
export interface UrlFilterPolicyPayload {
	enabled: boolean;
	mode: UrlFilterMode;
}

/**
 * Payload to create (`id: null`) or update (`id: "<instId>"`) a URL filter rule.
 */
export interface UrlFilterRulePayload {
	id: string | null;
	name: string;
	url: string;
}

/**
 * Diagnostic probe type executed directly on the router.
 */
export type RouterDiagnosticKind = "ping" | "traceroute";

/**
 * Request payload for router-side Ping or Traceroute diagnostics.
 */
export interface RouterDiagnosticRequest {
	kind: RouterDiagnosticKind;
	target: string;
	interfaceId?: string | null;
}

/**
 * Result returned from a router-side diagnostic probe.
 */
export interface RouterDiagnosticResult {
	kind: RouterDiagnosticKind;
	target: string;
	output: string;
	completed: boolean;
	durationMs: number;
}

/**
 * Bounded router syslog configuration and recent log entries.
 */
export interface RouterLogState {
	enabled: boolean;
	level: number;
	entries: string[];
	rawText: string;
}

/**
 * Read-only Dynamic DNS status and settings (never exposes plaintext password).
 */
export interface DdnsConfig {
	enabled: boolean;
	provider: string;
	supportedProviders: string[];
	username: string;
	domainName: string;
	status: string;
	interfaceId: string;
	hasPassword: boolean;
}

/**
 * Payload to update Dynamic DNS settings on the router.
 */
export interface DdnsUpdatePayload {
	enabled: boolean;
	provider: string;
	username: string;
	password?: string | null;
	domainName: string;
}

/**
 * Payload for updating the active router admin account password.
 */
export interface AdminPasswordPayload {
	currentPassword: string;
	newPassword: string;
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
	loginPath?: string | null;
	adapterId?: string | null;
}

export interface SavedRouterProfile {
	id: string;
	name: string;
	gatewayUrl: string;
	username: string;
	hasSavedPassword: boolean;
	lastConnectedAt: number | null;
	loginPath?: string | null;
	adapterId?: string | null;
}

export interface SavedProfilesStore {
	activeProfileId: string | null;
	profiles: SavedRouterProfile[];
}

export interface SaveRouterProfilePayload {
	id?: string;
	name: string;
	gatewayUrl: string;
	username: string;
	password?: string;
	savePassword?: boolean;
	loginPath?: string | null;
	adapterId?: string | null;
}

export type ProjectLinkTarget = "github" | "support";

export interface ConnectRouterPayload {
	gateway: string;
	username: string;
	password: string;
	save: boolean;
	profileId?: string;
	profileName?: string;
	loginPath?: string | null;
	adapterId?: string | null;
}

export interface NotificationStatus {
	supported: boolean;
	permission: string;
}

export interface AppUpdateStatus {
	configured: boolean;
	updateAvailable: boolean;
	currentVersion: string;
	latestVersion: string | null;
	releaseNotes: string | null;
	pubDate: string | null;
	message: string;
}

export interface WakeOnLanResult {
	macAddress: string;
	broadcastAddress: string;
	sentAt: number;
}

export type DiagnosticKind = "ping" | "dnsLookup" | "traceroute" | "gatewayLatency";

export interface DiagnosticRequest {
	kind: DiagnosticKind;
	target: string;
	count?: number;
}

export interface DiagnosticResult {
	kind: DiagnosticKind;
	target: string;
	success: boolean;
	summary: string;
	output: string;
	latencyMs: number | null;
	ranAt: number;
}

export const ROUTER_ERROR_CODES = [
	"invalidGateway",
	"unreachable",
	"invalidCredentials",
	"sessionLocked",
	"sessionExpired",
	"unsupportedPrivilege",
	"unsupportedRouter",
	"unsupportedFeature",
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
