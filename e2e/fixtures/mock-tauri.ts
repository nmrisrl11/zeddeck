import type { Page } from "@playwright/test";
import { DEFAULT_ZTE_LUA_CAPABILITIES, type RouterCapabilityKey } from "@/lib/router-capabilities";
import type {
	AdminPasswordPayload,
	AppUpdateStatus,
	BandSteeringConfig,
	ConnectedDevice,
	ConnectRouterPayload,
	DashboardState,
	DdnsConfig,
	DdnsUpdatePayload,
	DhcpState,
	DhcpStaticLease,
	DhcpStaticLeasePayload,
	DiagnosticRequest,
	DiagnosticResult,
	DmzPayload,
	FirewallConfigPayload,
	NearbyWifiNetwork,
	NetworkTelemetry,
	NotificationStatus,
	ParentalControlPayload,
	ParentalControlRule,
	PonOpticalInfo,
	PortForwardingPayload,
	PortForwardingRule,
	RouterCapabilities,
	RouterDiagnosticRequest,
	RouterDiagnosticResult,
	RouterErrorCode,
	RouterInfo,
	RouterLogState,
	RouterSecurityState,
	SavedProfile,
	SavedProfilesStore,
	SavedRouterProfile,
	SaveRouterProfilePayload,
	UpnpConfigPayload,
	UrlFilterPolicyPayload,
	UrlFilterRule,
	UrlFilterRulePayload,
	UrlFilterState,
	WakeOnLanResult,
	WifiAdvancedSettings,
	WifiBand,
	WifiNetwork,
	WifiRadioRfConfig,
	WifiRadioRfPayload,
	WifiRadioSchedule,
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
	savedProfiles?: SavedProfilesStore;
	failConnectWith?: Extract<
		RouterErrorCode,
		"invalidCredentials" | "sessionLocked" | "unreachable" | "unsupportedRouter"
	>;
	failDashboardOnCalls?: number[];
	capabilities?: Partial<RouterCapabilities>;
	rebootUnsupported?: boolean;
	portForwardingUnsupported?: boolean;
	ponOpticalUnsupported?: boolean;
	dhcpUnsupported?: boolean;
	wifiRfUnsupported?: boolean;
	securityUnsupported?: boolean;
	urlFilterUnsupported?: boolean;
	routerDiagnosticUnsupported?: boolean;
	routerLogsUnsupported?: boolean;
	ddnsUnsupported?: boolean;
	info?: RouterInfo;
	devices?: ConnectedDevice[];
	wifi?: WifiNetwork[];
	parentalControls?: ParentalControlRule[];
	wlanMacFilter?: WlanMacFilterState;
	portForwardingRules?: PortForwardingRule[];
	ponOpticalInfo?: PonOpticalInfo;
	dhcpState?: DhcpState;
	wifiRfConfigs?: WifiRadioRfConfig[];
	securityState?: RouterSecurityState;
	urlFilterState?: UrlFilterState;
	routerLogs?: RouterLogState;
	ddnsConfig?: DdnsConfig;
	wifiAdvanced?: WifiAdvancedSettings;
	nearby24g?: NearbyWifiNetwork[];
	nearby5g?: NearbyWifiNetwork[];
	networkTelemetry?: NetworkTelemetry;
	autostartEnabled?: boolean;
	notificationStatus?: NotificationStatus;
	appUpdateStatus?: AppUpdateStatus;
}

interface MockRuntimeState {
	savedProfile: SavedProfile | null;
	savedProfiles: SavedProfilesStore;
	failConnectWith: MockTauriOptions["failConnectWith"] | null;
	failDashboardOnCalls: number[];
	rebootUnsupported: boolean;
	portForwardingUnsupported: boolean;
	ponOpticalUnsupported: boolean;
	dhcpUnsupported: boolean;
	wifiRfUnsupported: boolean;
	securityUnsupported: boolean;
	urlFilterUnsupported: boolean;
	routerDiagnosticUnsupported: boolean;
	routerLogsUnsupported: boolean;
	ddnsUnsupported: boolean;
	info: RouterInfo;
	devices: ConnectedDevice[];
	wifi: WifiNetwork[];
	parentalControls: ParentalControlRule[];
	wlanMacFilter: WlanMacFilterState;
	portForwardingRules: PortForwardingRule[];
	ponOpticalInfo: PonOpticalInfo;
	dhcpState: DhcpState;
	wifiRfConfigs: WifiRadioRfConfig[];
	securityState: RouterSecurityState;
	urlFilterState: UrlFilterState;
	routerLogs: RouterLogState;
	ddnsConfig: DdnsConfig;
	wifiAdvanced: WifiAdvancedSettings;
	nearby24g: NearbyWifiNetwork[];
	nearby5g: NearbyWifiNetwork[];
	networkTelemetry: NetworkTelemetry;
	minimizeToTray: boolean;
	trayStatus: string;
	autostartEnabled: boolean;
	notificationStatus: NotificationStatus;
	appUpdateStatus: AppUpdateStatus;
}

declare global {
	interface Window {
		__ZEDDECK_MOCK_INVOCATIONS__?: RecordedInvocation[];
	}
}

const DEFAULT_ROUTER_INFO: RouterInfo = {
	model: "ZTE F670L",
	gatewayUrl: "https://192.168.1.1",
	firmwareVersion: "V9.0.10P1N1",
	hardwareVersion: "V9.0",
	serialNumber: "ZTEGC0001234",
	capabilities: { ...DEFAULT_ZTE_LUA_CAPABILITIES },
};

const DEFAULT_DEVICES: ConnectedDevice[] = [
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
		currentMode: "802.11ac",
		channelWidth: "80MHz",
		snr: 38,
		noise: -92,
		mcs: 9,
		connectTime: "2h 15m",
		linkTimeSeconds: 8_100,
		rxBytes: 420_000_000,
		txBytes: 185_000_000,
		rxPackets: 310_000,
		txPackets: 140_000,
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
		currentMode: "802.11ac",
		channelWidth: "40MHz",
		snr: 30,
		noise: -92,
		mcs: 7,
		connectTime: "5h 40m",
		linkTimeSeconds: 20_400,
		rxBytes: 980_000_000,
		txBytes: 64_000_000,
		rxPackets: 720_000,
		txPackets: 58_000,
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
		currentMode: "802.11n",
		channelWidth: "20MHz",
		snr: 21,
		noise: -92,
		mcs: 5,
		connectTime: "1d 3h",
		linkTimeSeconds: 97_200,
		rxBytes: 42_000_000,
		txBytes: 11_000_000,
		rxPackets: 38_000,
		txPackets: 12_000,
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
		currentMode: null,
		channelWidth: null,
		snr: null,
		noise: null,
		mcs: null,
		connectTime: null,
		linkTimeSeconds: null,
		rxBytes: null,
		txBytes: null,
		rxPackets: null,
		txPackets: null,
	},
];

const DEFAULT_WIFI_NETWORKS: WifiNetwork[] = [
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
		vapIsolationEnabled: false,
		maxClients: 32,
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
		vapIsolationEnabled: false,
		maxClients: 32,
	},
];

const DEFAULT_PARENTAL_CONTROLS: ParentalControlRule[] = [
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

const DEFAULT_WLAN_MAC_FILTER: WlanMacFilterState = {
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

const DEFAULT_PORT_FORWARDING_RULES: PortForwardingRule[] = [
	{
		id: "IGD.FWPM1",
		name: "Home-Media",
		enabled: true,
		protocol: "tcp",
		internalClient: "192.168.1.40",
		externalPortStart: 8096,
		externalPortEnd: 8096,
		internalPortStart: 8096,
		internalPortEnd: 8096,
		remoteHostStart: "0.0.0.0",
		remoteHostEnd: "0.0.0.0",
		allInterface: true,
		interfaceId: null,
	},
	{
		id: "IGD.FWPM2",
		name: "Game-Server",
		enabled: true,
		protocol: "both",
		internalClient: "192.168.1.20",
		externalPortStart: 25565,
		externalPortEnd: 25575,
		internalPortStart: 25565,
		internalPortEnd: 25575,
		remoteHostStart: "0.0.0.0",
		remoteHostEnd: "0.0.0.0",
		allInterface: true,
		interfaceId: null,
	},
];

const DEFAULT_WIFI_ADVANCED: WifiAdvancedSettings = {
	radios: [
		{ id: "DEV.WIFI.RD1", band: "2.4G", enabled: true },
		{ id: "DEV.WIFI.RD2", band: "5G", enabled: true },
	],
	bandSteeringEnabled: false,
	ssidSyncEnabled: false,
	isolateAllSsid: false,
	wpsEnabled: false,
	radioSchedule: {
		enabled: false,
		startTime: "23:00",
		endTime: "06:00",
	},
	bandSteeringConfig: {
		enabled: false,
		loadBalanceEnabled: false,
		rssiLimit24g: -75,
		rssiLimit5g: -70,
	},
};

const DEFAULT_NEARBY_24G: NearbyWifiNetwork[] = [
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

const DEFAULT_NEARBY_5G: NearbyWifiNetwork[] = [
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

const DEFAULT_NETWORK_TELEMETRY: NetworkTelemetry = {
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

const DEFAULT_PON_OPTICAL_INFO: PonOpticalInfo = {
	rxPowerDbm: -21.42,
	txPowerDbm: 2.31,
	temperatureC: 44.8,
	voltageMv: 3260,
	biasCurrentMa: 13.8,
	losActive: false,
	onuId: 12,
	regStatusCode: 5,
	ponUptimeSeconds: 345_600,
};

const DEFAULT_DHCP_STATE: DhcpState = {
	pool: {
		enabled: true,
		routerIp: "192.168.1.1",
		subnetMask: "255.255.255.0",
		minAddress: "192.168.1.10",
		maxAddress: "192.168.1.254",
		leaseTimeSeconds: 86_400,
		dnsServer1: "198.51.100.53",
		dnsServer2: "203.0.113.53",
		dnsServerSource: "ISP",
	},
	staticLeases: [
		{
			id: "IGD.DHCPBIND1",
			name: "Home-NAS",
			macAddress: "02:00:00:00:00:31",
			ipAddress: "192.168.1.40",
		},
		{
			id: "IGD.DHCPBIND2",
			name: "Living-TV",
			macAddress: "02:00:00:00:00:12",
			ipAddress: "192.168.1.21",
		},
	],
};

const DEFAULT_WIFI_RF_CONFIGS: WifiRadioRfConfig[] = [
	{
		id: "DEV.WIFI.RD1",
		band: "2.4G",
		autoChannel: true,
		autoChannelSkipDfs: false,
		channel: "6",
		availableChannels: ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11"],
		bandwidth: "Auto",
		txPowerPercent: 100,
		standard: "b,g,n",
	},
	{
		id: "DEV.WIFI.RD2",
		band: "5G",
		autoChannel: true,
		autoChannelSkipDfs: true,
		channel: "36",
		availableChannels: ["36", "40", "44", "48", "149", "153", "157", "161"],
		bandwidth: "80MHz",
		txPowerPercent: 100,
		standard: "a,n,ac",
	},
];

const DEFAULT_SECURITY_STATE: RouterSecurityState = {
	dmz: {
		enabled: false,
		internalClient: "",
		wanInterface: "IGD.WANIF",
	},
	firewall: {
		enabled: true,
		level: "medium",
		dosEnabled: true,
		dosThreshold: 200,
	},
	upnp: {
		enabled: true,
		advertisementPeriodMinutes: 30,
		ttl: 4,
	},
};

const DEFAULT_URL_FILTER_STATE: UrlFilterState = {
	enabled: true,
	mode: "blacklist",
	rules: [
		{
			id: "IGD.FWURL1",
			name: "Ad-Tracker-Example",
			url: "ads.example.com",
		},
		{
			id: "IGD.FWURL2",
			name: "Social-Block",
			url: "social.example.org",
		},
	],
};

const DEFAULT_ROUTER_LOG_ENTRIES: string[] = [
	"2026-12-17 08:00:12 [INFO] system: ZedDeck synthetic syslog initialized (LAN 192.168.1.1)",
	"2026-12-17 08:14:05 [INFO] dhcpd: ACK 192.168.1.20 to 02:00:00:00:00:11 (studio-laptop)",
	"2026-12-17 08:42:33 [WARN] firewall: Dropped unsolicited WAN probe on port 23/tcp",
	"2026-12-17 09:05:19 [INFO] wlan5g: Client 02:00:00:00:00:12 associated (802.11ac 80MHz)",
];

const DEFAULT_ROUTER_LOGS: RouterLogState = {
	enabled: true,
	level: 6,
	entries: DEFAULT_ROUTER_LOG_ENTRIES,
	rawText: DEFAULT_ROUTER_LOG_ENTRIES.join("\n"),
};

const DEFAULT_DDNS_CONFIG: DdnsConfig = {
	enabled: false,
	provider: "No-IP",
	supportedProviders: ["DynDNS", "DtDNS", "No-IP", "easyDNS", "GNUDip.http"],
	username: "",
	domainName: "",
	status: "Disconnected",
	interfaceId: "IGD.WANIF",
	hasPassword: false,
};

const DEFAULT_NOTIFICATION_STATUS: NotificationStatus = {
	supported: true,
	permission: "granted",
};

const DEFAULT_APP_UPDATE_STATUS: AppUpdateStatus = {
	configured: true,
	updateAvailable: false,
	currentVersion: "1.0.0",
	latestVersion: "1.0.0",
	releaseNotes: null,
	pubDate: null,
	message: "You are running the latest version of ZedDeck.",
};

function buildInitialProfiles(options: MockTauriOptions): SavedProfilesStore {
	if (options.savedProfiles) {
		return {
			activeProfileId: options.savedProfiles.activeProfileId,
			profiles: options.savedProfiles.profiles.map((p) => ({ ...p })),
		};
	}
	if (options.savedProfile) {
		const id = "profile-default";
		return {
			activeProfileId: id,
			profiles: [
				{
					id,
					name: options.savedProfile.gatewayUrl.replace(/^https?:\/\//i, ""),
					gatewayUrl: options.savedProfile.gatewayUrl,
					username: options.savedProfile.username,
					hasSavedPassword: options.savedProfile.hasSavedPassword,
					lastConnectedAt: Math.floor(Date.now() / 1000) - 300,
					loginPath: options.savedProfile.loginPath ?? null,
					adapterId: options.savedProfile.adapterId ?? null,
				},
			],
		};
	}
	return { activeProfileId: null, profiles: [] };
}

function buildInitialState(options: MockTauriOptions = {}): MockRuntimeState {
	const savedProfiles = buildInitialProfiles(options);
	const activeProfile =
		(savedProfiles.activeProfileId
			? savedProfiles.profiles.find((p) => p.id === savedProfiles.activeProfileId)
			: undefined) ?? savedProfiles.profiles[0];

	const mergedCapabilities: RouterCapabilities = {
		...DEFAULT_ZTE_LUA_CAPABILITIES,
		...options.info?.capabilities,
		...options.capabilities,
	};

	return {
		savedProfile:
			options.savedProfile !== undefined
				? options.savedProfile
				: activeProfile
					? {
							gatewayUrl: activeProfile.gatewayUrl,
							username: activeProfile.username,
							hasSavedPassword: activeProfile.hasSavedPassword,
							loginPath: activeProfile.loginPath ?? null,
							adapterId: activeProfile.adapterId ?? null,
						}
					: null,
		savedProfiles,
		failConnectWith: options.failConnectWith ?? null,
		failDashboardOnCalls: options.failDashboardOnCalls ? [...options.failDashboardOnCalls] : [],
		rebootUnsupported: options.rebootUnsupported ?? false,
		portForwardingUnsupported: options.portForwardingUnsupported ?? false,
		ponOpticalUnsupported: options.ponOpticalUnsupported ?? false,
		dhcpUnsupported: options.dhcpUnsupported ?? false,
		wifiRfUnsupported: options.wifiRfUnsupported ?? false,
		securityUnsupported: options.securityUnsupported ?? false,
		urlFilterUnsupported: options.urlFilterUnsupported ?? false,
		routerDiagnosticUnsupported: options.routerDiagnosticUnsupported ?? false,
		routerLogsUnsupported: options.routerLogsUnsupported ?? false,
		ddnsUnsupported: options.ddnsUnsupported ?? false,
		info: {
			...(options.info ? { ...options.info } : { ...DEFAULT_ROUTER_INFO }),
			capabilities: mergedCapabilities,
		},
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
		portForwardingRules: (options.portForwardingRules ?? DEFAULT_PORT_FORWARDING_RULES).map(
			(r) => ({ ...r }),
		),
		ponOpticalInfo: options.ponOpticalInfo
			? { ...options.ponOpticalInfo }
			: { ...DEFAULT_PON_OPTICAL_INFO },
		dhcpState: options.dhcpState
			? {
					pool: { ...options.dhcpState.pool },
					staticLeases: options.dhcpState.staticLeases.map((l) => ({ ...l })),
				}
			: {
					pool: { ...DEFAULT_DHCP_STATE.pool },
					staticLeases: DEFAULT_DHCP_STATE.staticLeases.map((l) => ({ ...l })),
				},
		wifiRfConfigs: (options.wifiRfConfigs ?? DEFAULT_WIFI_RF_CONFIGS).map((r) => ({
			...r,
			availableChannels: [...r.availableChannels],
		})),
		securityState: options.securityState
			? {
					dmz: { ...options.securityState.dmz },
					firewall: { ...options.securityState.firewall },
					upnp: { ...options.securityState.upnp },
				}
			: {
					dmz: { ...DEFAULT_SECURITY_STATE.dmz },
					firewall: { ...DEFAULT_SECURITY_STATE.firewall },
					upnp: { ...DEFAULT_SECURITY_STATE.upnp },
				},
		urlFilterState: options.urlFilterState
			? {
					enabled: options.urlFilterState.enabled,
					mode: options.urlFilterState.mode,
					rules: options.urlFilterState.rules.map((r) => ({ ...r })),
				}
			: {
					enabled: DEFAULT_URL_FILTER_STATE.enabled,
					mode: DEFAULT_URL_FILTER_STATE.mode,
					rules: DEFAULT_URL_FILTER_STATE.rules.map((r) => ({ ...r })),
				},
		routerLogs: options.routerLogs
			? {
					enabled: options.routerLogs.enabled,
					level: options.routerLogs.level,
					entries: [...options.routerLogs.entries],
					rawText: options.routerLogs.rawText,
				}
			: {
					enabled: DEFAULT_ROUTER_LOGS.enabled,
					level: DEFAULT_ROUTER_LOGS.level,
					entries: [...DEFAULT_ROUTER_LOGS.entries],
					rawText: DEFAULT_ROUTER_LOGS.rawText,
				},
		ddnsConfig: options.ddnsConfig
			? {
					...options.ddnsConfig,
					supportedProviders: [...options.ddnsConfig.supportedProviders],
				}
			: {
					...DEFAULT_DDNS_CONFIG,
					supportedProviders: [...DEFAULT_DDNS_CONFIG.supportedProviders],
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
			radioSchedule:
				options.wifiAdvanced && "radioSchedule" in options.wifiAdvanced
					? (options.wifiAdvanced.radioSchedule ?? null)
					: DEFAULT_WIFI_ADVANCED.radioSchedule
						? { ...DEFAULT_WIFI_ADVANCED.radioSchedule }
						: null,
			bandSteeringConfig:
				options.wifiAdvanced && "bandSteeringConfig" in options.wifiAdvanced
					? (options.wifiAdvanced.bandSteeringConfig ?? null)
					: DEFAULT_WIFI_ADVANCED.bandSteeringConfig
						? { ...DEFAULT_WIFI_ADVANCED.bandSteeringConfig }
						: null,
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
		autostartEnabled: options.autostartEnabled ?? false,
		notificationStatus: options.notificationStatus
			? { ...options.notificationStatus }
			: { ...DEFAULT_NOTIFICATION_STATUS },
		appUpdateStatus: options.appUpdateStatus
			? { ...options.appUpdateStatus }
			: { ...DEFAULT_APP_UPDATE_STATUS },
	};
}

/**
 * Injects a stateful mock `window.__TAURI_INTERNALS__` bridge supporting all 62
 * ZedDeck IPC commands (including URL Filtering, Router Diagnostics, Syslog, DDNS,
 * DHCP pool & static leases, manual Wi-Fi RF controls, Firewall/Anti-DoS/DMZ/UPnP,
 * PON Optical telemetry, Port Forwarding, multi-profile, radio schedule, Band Steering
 * config, WoL, diagnostics, notifications, autostart, and updater) and records every
 * command invocation for assertions.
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
		let nextPortForwardingId = 100;
		let nextDhcpLeaseId = 100;
		let nextUrlRuleId = 100;
		let nextProfileId = 100;
		let dashboardFetchCount = 0;

		function clone<T>(value: T): T {
			return structuredClone(value);
		}

		function syncLegacySavedProfile(): void {
			const active =
				(state.savedProfiles.activeProfileId
					? state.savedProfiles.profiles.find((p) => p.id === state.savedProfiles.activeProfileId)
					: undefined) ?? state.savedProfiles.profiles[0];
			state.savedProfile = active
				? {
						gatewayUrl: active.gatewayUrl,
						username: active.username,
						hasSavedPassword: active.hasSavedPassword,
						loginPath: active.loginPath ?? null,
						adapterId: active.adapterId ?? null,
					}
				: null;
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

		function makeConnectError(
			code: "invalidCredentials" | "sessionLocked" | "unreachable" | "unsupportedRouter",
		): {
			code: RouterErrorCode;
			message: string;
		} {
			if (code === "invalidCredentials") {
				return { code, message: "Router rejected the supplied credentials." };
			}
			if (code === "sessionLocked") {
				return { code, message: "Another admin session is currently active." };
			}
			if (code === "unsupportedRouter") {
				return {
					code,
					message:
						"Unsupported router model or firmware: Local gateway did not match a supported GPON adapter.",
				};
			}
			return { code, message: "Unable to reach gateway on the local network." };
		}

		const capabilityCommandMap: Record<string, { key: RouterCapabilityKey; label: string }> = {
			get_pon_optical_info: { key: "ponOptical", label: "Fiber / PON optical telemetry" },
			get_dhcp_state: { key: "dhcpStaticLeases", label: "DHCP & static IP leases" },
			save_dhcp_static_lease: { key: "dhcpStaticLeases", label: "DHCP & static IP leases" },
			delete_dhcp_static_lease: { key: "dhcpStaticLeases", label: "DHCP & static IP leases" },
			update_wifi_network: { key: "wifiNetworks", label: "Wi-Fi network configuration" },
			get_wifi_advanced_settings: {
				key: "wifiRadioAdvanced",
				label: "Advanced Wi-Fi radio controls",
			},
			set_wifi_radio_enabled: { key: "wifiRadioAdvanced", label: "Advanced Wi-Fi radio controls" },
			set_wifi_radio_schedule: {
				key: "wifiRadioAdvanced",
				label: "Advanced Wi-Fi radio controls",
			},
			set_band_steering_enabled: {
				key: "wifiRadioAdvanced",
				label: "Advanced Wi-Fi radio controls",
			},
			update_band_steering_config: {
				key: "wifiRadioAdvanced",
				label: "Advanced Wi-Fi radio controls",
			},
			set_isolate_all_ssid: { key: "wifiRadioAdvanced", label: "Advanced Wi-Fi radio controls" },
			set_wps_enabled: { key: "wifiRadioAdvanced", label: "Advanced Wi-Fi radio controls" },
			trigger_channel_refresh: {
				key: "wifiRadioAdvanced",
				label: "Advanced Wi-Fi radio controls",
			},
			get_wifi_rf_configs: {
				key: "wifiManualRf",
				label: "Manual Wi-Fi RF channel & power controls",
			},
			update_wifi_rf_config: {
				key: "wifiManualRf",
				label: "Manual Wi-Fi RF channel & power controls",
			},
			scan_surrounding_wifi: { key: "wifiNearbyScan", label: "Nearby Wi-Fi spectrum scan" },
			get_wlan_mac_filter_state: { key: "wlanMacFilter", label: "WLAN MAC filtering" },
			set_wlan_mac_filter_policy: { key: "wlanMacFilter", label: "WLAN MAC filtering" },
			save_wlan_mac_filter_rule: { key: "wlanMacFilter", label: "WLAN MAC filtering" },
			delete_wlan_mac_filter_rule: { key: "wlanMacFilter", label: "WLAN MAC filtering" },
			save_parental_control: { key: "scheduledBlocking", label: "Scheduled internet blocking" },
			delete_parental_control: { key: "scheduledBlocking", label: "Scheduled internet blocking" },
			get_port_forwarding_rules: { key: "portForwarding", label: "Port Forwarding (NAT)" },
			save_port_forwarding_rule: { key: "portForwarding", label: "Port Forwarding (NAT)" },
			delete_port_forwarding_rule: { key: "portForwarding", label: "Port Forwarding (NAT)" },
			get_url_filter_state: { key: "urlFilter", label: "URL & website filtering" },
			set_url_filter_policy: { key: "urlFilter", label: "URL & website filtering" },
			save_url_filter_rule: { key: "urlFilter", label: "URL & website filtering" },
			delete_url_filter_rule: { key: "urlFilter", label: "URL & website filtering" },
			get_router_security_state: { key: "routerSecurity", label: "Firewall, DMZ & UPnP controls" },
			update_dmz_config: { key: "routerSecurity", label: "Firewall, DMZ & UPnP controls" },
			update_firewall_config: { key: "routerSecurity", label: "Firewall, DMZ & UPnP controls" },
			update_upnp_config: { key: "routerSecurity", label: "Firewall, DMZ & UPnP controls" },
			get_ddns_config: { key: "ddns", label: "Dynamic DNS (DDNS)" },
			update_ddns_config: { key: "ddns", label: "Dynamic DNS (DDNS)" },
			run_router_diagnostic: {
				key: "routerDiagnostics",
				label: "Router-side network diagnostics",
			},
			get_router_logs: { key: "routerLogs", label: "Router system logs" },
			change_admin_password: {
				key: "adminPasswordChange",
				label: "Router admin password change",
			},
			reboot_router: { key: "reboot", label: "Remote router reboot" },
		};

		async function invoke(cmd: string, args: Record<string, unknown> = {}): Promise<unknown> {
			invocations.push({ command: cmd, args: clone(args) });

			const capabilityReq = capabilityCommandMap[cmd];
			if (capabilityReq && state.info.capabilities && !state.info.capabilities[capabilityReq.key]) {
				throw {
					code: "unsupportedFeature",
					message: `Not supported on this router model or firmware: ${capabilityReq.label} is unavailable on ${state.info.model}.`,
				};
			}

			switch (cmd) {
				case "get_saved_profile":
					return state.savedProfile ? clone(state.savedProfile) : null;

				case "get_saved_profiles":
					return clone(state.savedProfiles);

				case "save_router_profile": {
					const payload = args.payload as SaveRouterProfilePayload;
					const existingIdx = payload.id
						? state.savedProfiles.profiles.findIndex((p) => p.id === payload.id)
						: state.savedProfiles.profiles.findIndex(
								(p) => p.gatewayUrl === payload.gatewayUrl && p.username === payload.username,
							);
					const id =
						existingIdx >= 0
							? state.savedProfiles.profiles[existingIdx].id
							: payload.id || `profile-${nextProfileId++}`;
					const previous = existingIdx >= 0 ? state.savedProfiles.profiles[existingIdx] : undefined;
					const saved: SavedRouterProfile = {
						id,
						name: payload.name.trim(),
						gatewayUrl: payload.gatewayUrl.trim(),
						username: payload.username.trim(),
						hasSavedPassword:
							payload.savePassword === false
								? false
								: Boolean(payload.password) || Boolean(previous?.hasSavedPassword),
						lastConnectedAt: previous?.lastConnectedAt ?? null,
						loginPath: payload.loginPath ?? null,
						adapterId: payload.adapterId ?? previous?.adapterId ?? null,
					};
					if (existingIdx >= 0) {
						state.savedProfiles.profiles[existingIdx] = saved;
					} else {
						state.savedProfiles.profiles.push(saved);
					}
					state.savedProfiles.activeProfileId = saved.id;
					syncLegacySavedProfile();
					return clone(saved);
				}

				case "delete_router_profile": {
					const profileId = String(args.profileId ?? "");
					state.savedProfiles.profiles = state.savedProfiles.profiles.filter(
						(p) => p.id !== profileId,
					);
					if (state.savedProfiles.activeProfileId === profileId) {
						state.savedProfiles.activeProfileId = state.savedProfiles.profiles[0]?.id ?? null;
					}
					syncLegacySavedProfile();
					return undefined;
				}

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
						const profileId = payload.profileId || `profile-${nextProfileId++}`;
						const profile: SavedRouterProfile = {
							id: profileId,
							name: payload.profileName?.trim() || payload.gateway.replace(/^https?:\/\//i, ""),
							gatewayUrl: payload.gateway,
							username: payload.username,
							hasSavedPassword: true,
							lastConnectedAt: Math.floor(Date.now() / 1000),
							loginPath: payload.loginPath ?? null,
							adapterId: payload.adapterId ?? state.info.capabilities?.adapterId ?? "zte_lua_v9",
						};
						const idx = state.savedProfiles.profiles.findIndex(
							(p) =>
								p.id === profileId ||
								(p.gatewayUrl === payload.gateway && p.username === payload.username),
						);
						if (idx >= 0) {
							state.savedProfiles.profiles[idx] = {
								...state.savedProfiles.profiles[idx],
								...profile,
								id: state.savedProfiles.profiles[idx].id,
							};
							state.savedProfiles.activeProfileId = state.savedProfiles.profiles[idx].id;
						} else {
							state.savedProfiles.profiles.push(profile);
							state.savedProfiles.activeProfileId = profile.id;
						}
						syncLegacySavedProfile();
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

				case "connect_saved_profile": {
					if (state.failConnectWith) {
						throw makeConnectError(state.failConnectWith);
					}
					const profileId = String(args.profileId ?? "");
					const profile = state.savedProfiles.profiles.find((p) => p.id === profileId);
					if (!profile) {
						throw { code: "keychainError", message: "Saved router profile not found." };
					}
					profile.lastConnectedAt = Math.floor(Date.now() / 1000);
					state.savedProfiles.activeProfileId = profile.id;
					syncLegacySavedProfile();
					state.info = {
						...state.info,
						gatewayUrl: profile.gatewayUrl,
					};
					return clone(state.info);
				}

				case "disconnect_router":
					return undefined;

				case "clear_saved_profile":
					if (state.savedProfiles.activeProfileId) {
						state.savedProfiles.profiles = state.savedProfiles.profiles.filter(
							(p) => p.id !== state.savedProfiles.activeProfileId,
						);
						state.savedProfiles.activeProfileId = state.savedProfiles.profiles[0]?.id ?? null;
					} else {
						state.savedProfiles.profiles = [];
					}
					syncLegacySavedProfile();
					return undefined;

				case "fetch_dashboard_state": {
					dashboardFetchCount += 1;
					if (state.failDashboardOnCalls.includes(dashboardFetchCount)) {
						throw makeConnectError("unreachable");
					}
					return buildDashboard();
				}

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
									...(payload.vapIsolationEnabled !== undefined
										? { vapIsolationEnabled: payload.vapIsolationEnabled }
										: {}),
									...(payload.maxClients !== undefined ? { maxClients: payload.maxClients } : {}),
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

				case "get_port_forwarding_rules": {
					if (state.portForwardingUnsupported) {
						throw {
							code: "unsupportedPrivilege",
							message: "Port Forwarding requires superadmin (adminpldt) access on PLDT ZTE F670L.",
						};
					}
					return clone(state.portForwardingRules);
				}

				case "save_port_forwarding_rule": {
					if (state.portForwardingUnsupported) {
						throw {
							code: "unsupportedPrivilege",
							message: "Port Forwarding requires superadmin (adminpldt) access on PLDT ZTE F670L.",
						};
					}
					const payload = args.payload as PortForwardingPayload;
					const remoteHostStart = payload.remoteHostStart?.trim() || "0.0.0.0";
					const remoteHostEnd = payload.remoteHostEnd?.trim() || "0.0.0.0";
					if (payload.id === null) {
						const created: PortForwardingRule = {
							id: `IGD.FWPM${nextPortForwardingId++}`,
							name: payload.name.trim(),
							enabled: payload.enabled,
							protocol: payload.protocol,
							internalClient: payload.internalClient.trim(),
							externalPortStart: payload.externalPortStart,
							externalPortEnd: payload.externalPortEnd,
							internalPortStart: payload.internalPortStart,
							internalPortEnd: payload.internalPortEnd,
							remoteHostStart,
							remoteHostEnd,
							allInterface: true,
							interfaceId: null,
						};
						state.portForwardingRules = [...state.portForwardingRules, created];
					} else {
						state.portForwardingRules = state.portForwardingRules.map((rule) =>
							rule.id === payload.id
								? {
										...rule,
										name: payload.name.trim(),
										enabled: payload.enabled,
										protocol: payload.protocol,
										internalClient: payload.internalClient.trim(),
										externalPortStart: payload.externalPortStart,
										externalPortEnd: payload.externalPortEnd,
										internalPortStart: payload.internalPortStart,
										internalPortEnd: payload.internalPortEnd,
										remoteHostStart,
										remoteHostEnd,
									}
								: rule,
						);
					}
					return undefined;
				}

				case "delete_port_forwarding_rule": {
					if (state.portForwardingUnsupported) {
						throw {
							code: "unsupportedPrivilege",
							message: "Port Forwarding requires superadmin (adminpldt) access on PLDT ZTE F670L.",
						};
					}
					const id = String(args.id ?? "");
					state.portForwardingRules = state.portForwardingRules.filter((rule) => rule.id !== id);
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

				case "set_wifi_radio_schedule": {
					const schedule = args.schedule as WifiRadioSchedule;
					state.wifiAdvanced = {
						...state.wifiAdvanced,
						radioSchedule: clone(schedule),
					};
					return undefined;
				}

				case "set_band_steering_enabled": {
					const enabled = Boolean(args.enabled);
					state.wifiAdvanced = {
						...state.wifiAdvanced,
						bandSteeringEnabled: enabled,
						bandSteeringConfig: state.wifiAdvanced.bandSteeringConfig
							? { ...state.wifiAdvanced.bandSteeringConfig, enabled }
							: {
									enabled,
									loadBalanceEnabled: false,
									rssiLimit24g: -75,
									rssiLimit5g: -70,
								},
					};
					return undefined;
				}

				case "update_band_steering_config": {
					const config = args.config as BandSteeringConfig;
					state.wifiAdvanced = {
						...state.wifiAdvanced,
						bandSteeringEnabled: config.enabled,
						bandSteeringConfig: clone(config),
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

				case "get_pon_optical_info": {
					if (state.ponOpticalUnsupported) {
						throw {
							code: "unsupportedPrivilege",
							message:
								"Fiber / PON optical telemetry requires superadmin (adminpldt) access on PLDT ZTE F670L.",
						};
					}
					return clone(state.ponOpticalInfo);
				}

				case "get_dhcp_state": {
					if (state.dhcpUnsupported) {
						throw {
							code: "unsupportedPrivilege",
							message:
								"DHCP pool & static leases require superadmin (adminpldt) access on PLDT ZTE F670L.",
						};
					}
					return clone(state.dhcpState);
				}

				case "save_dhcp_static_lease": {
					if (state.dhcpUnsupported) {
						throw {
							code: "unsupportedPrivilege",
							message:
								"DHCP static leases require superadmin (adminpldt) access on PLDT ZTE F670L.",
						};
					}
					const payload = args.payload as DhcpStaticLeasePayload;
					const normalizedMac = payload.macAddress.trim().toUpperCase();
					if (payload.id === null) {
						const created: DhcpStaticLease = {
							id: `IGD.DHCPBIND${nextDhcpLeaseId++}`,
							name: payload.name.trim(),
							macAddress: normalizedMac,
							ipAddress: payload.ipAddress.trim(),
						};
						state.dhcpState = {
							...state.dhcpState,
							staticLeases: [...state.dhcpState.staticLeases, created],
						};
					} else {
						state.dhcpState = {
							...state.dhcpState,
							staticLeases: state.dhcpState.staticLeases.map((lease) =>
								lease.id === payload.id
									? {
											...lease,
											name: payload.name.trim(),
											macAddress: normalizedMac,
											ipAddress: payload.ipAddress.trim(),
										}
									: lease,
							),
						};
					}
					return undefined;
				}

				case "delete_dhcp_static_lease": {
					if (state.dhcpUnsupported) {
						throw {
							code: "unsupportedPrivilege",
							message:
								"DHCP static leases require superadmin (adminpldt) access on PLDT ZTE F670L.",
						};
					}
					const id = String(args.id ?? "");
					state.dhcpState = {
						...state.dhcpState,
						staticLeases: state.dhcpState.staticLeases.filter((lease) => lease.id !== id),
					};
					return undefined;
				}

				case "get_wifi_rf_configs": {
					if (state.wifiRfUnsupported) {
						throw {
							code: "unsupportedPrivilege",
							message: "Manual Wi-Fi RF configuration requires elevated router privileges.",
						};
					}
					return clone(state.wifiRfConfigs);
				}

				case "update_wifi_rf_config": {
					if (state.wifiRfUnsupported) {
						throw {
							code: "unsupportedPrivilege",
							message: "Manual Wi-Fi RF configuration requires elevated router privileges.",
						};
					}
					const payload = args.payload as WifiRadioRfPayload;
					state.wifiRfConfigs = state.wifiRfConfigs.map((radio) =>
						radio.id === payload.id
							? {
									...radio,
									autoChannel: payload.autoChannel,
									autoChannelSkipDfs: payload.autoChannelSkipDfs,
									channel: payload.channel,
									bandwidth: payload.bandwidth,
									txPowerPercent: payload.txPowerPercent,
								}
							: radio,
					);
					return undefined;
				}

				case "get_router_security_state": {
					if (state.securityUnsupported) {
						throw {
							code: "unsupportedPrivilege",
							message:
								"Firewall, DMZ, and UPnP controls require superadmin (adminpldt) access on PLDT ZTE F670L.",
						};
					}
					return clone(state.securityState);
				}

				case "update_dmz_config": {
					if (state.securityUnsupported) {
						throw {
							code: "unsupportedPrivilege",
							message:
								"DMZ Host configuration requires superadmin (adminpldt) access on PLDT ZTE F670L.",
						};
					}
					const payload = args.payload as DmzPayload;
					state.securityState = {
						...state.securityState,
						dmz: {
							...state.securityState.dmz,
							enabled: payload.enabled,
							internalClient: payload.internalClient.trim(),
						},
					};
					return undefined;
				}

				case "update_firewall_config": {
					if (state.securityUnsupported) {
						throw {
							code: "unsupportedPrivilege",
							message:
								"Firewall & Anti-DoS configuration requires superadmin (adminpldt) access on PLDT ZTE F670L.",
						};
					}
					const payload = args.payload as FirewallConfigPayload;
					state.securityState = {
						...state.securityState,
						firewall: {
							enabled: payload.enabled,
							level: payload.level,
							dosEnabled: payload.dosEnabled,
							dosThreshold: payload.dosThreshold,
						},
					};
					return undefined;
				}

				case "update_upnp_config": {
					if (state.securityUnsupported) {
						throw {
							code: "unsupportedPrivilege",
							message:
								"UPnP IGD configuration requires superadmin (adminpldt) access on PLDT ZTE F670L.",
						};
					}
					const payload = args.payload as UpnpConfigPayload;
					state.securityState = {
						...state.securityState,
						upnp: {
							enabled: payload.enabled,
							advertisementPeriodMinutes: payload.advertisementPeriodMinutes,
							ttl: payload.ttl,
						},
					};
					return undefined;
				}

				case "get_url_filter_state": {
					if (state.urlFilterUnsupported) {
						throw {
							code: "unsupportedPrivilege",
							message: "URL Filtering requires superadmin (adminpldt) access on PLDT ZTE F670L.",
						};
					}
					return clone(state.urlFilterState);
				}

				case "set_url_filter_policy": {
					if (state.urlFilterUnsupported) {
						throw {
							code: "unsupportedPrivilege",
							message: "URL Filtering requires superadmin (adminpldt) access on PLDT ZTE F670L.",
						};
					}
					const payload = args.payload as UrlFilterPolicyPayload;
					state.urlFilterState = {
						...state.urlFilterState,
						enabled: payload.enabled,
						mode: payload.mode,
					};
					return undefined;
				}

				case "save_url_filter_rule": {
					if (state.urlFilterUnsupported) {
						throw {
							code: "unsupportedPrivilege",
							message: "URL Filtering requires superadmin (adminpldt) access on PLDT ZTE F670L.",
						};
					}
					const payload = args.payload as UrlFilterRulePayload;
					if (payload.id === null) {
						const created: UrlFilterRule = {
							id: `IGD.FWURL${nextUrlRuleId++}`,
							name: payload.name.trim(),
							url: payload.url.trim(),
						};
						state.urlFilterState = {
							...state.urlFilterState,
							rules: [...state.urlFilterState.rules, created],
						};
					} else {
						state.urlFilterState = {
							...state.urlFilterState,
							rules: state.urlFilterState.rules.map((rule) =>
								rule.id === payload.id
									? { ...rule, name: payload.name.trim(), url: payload.url.trim() }
									: rule,
							),
						};
					}
					return undefined;
				}

				case "delete_url_filter_rule": {
					if (state.urlFilterUnsupported) {
						throw {
							code: "unsupportedPrivilege",
							message: "URL Filtering requires superadmin (adminpldt) access on PLDT ZTE F670L.",
						};
					}
					const id = String(args.id ?? "");
					state.urlFilterState = {
						...state.urlFilterState,
						rules: state.urlFilterState.rules.filter((rule) => rule.id !== id),
					};
					return undefined;
				}

				case "run_router_diagnostic": {
					if (state.routerDiagnosticUnsupported) {
						throw {
							code: "unsupportedPrivilege",
							message:
								"Router-side network diagnostics require superadmin (adminpldt) access on PLDT ZTE F670L.",
						};
					}
					const request = args.request as RouterDiagnosticRequest;
					const target = request.target.trim();
					const result: RouterDiagnosticResult =
						request.kind === "traceroute"
							? {
									kind: "traceroute",
									target,
									completed: true,
									durationMs: 1240,
									output: `traceroute to ${target}, 15 hops max\n 1  198.51.100.1  2.1 ms\n 2  ${target}  11.4 ms`,
								}
							: {
									kind: "ping",
									target,
									completed: true,
									durationMs: 620,
									output: `PING ${target} (56 data bytes):\n64 bytes from ${target}: seq=0 ttl=57 time=7.9 ms\n4 packets transmitted, 4 packets received, 0% packet loss`,
								};
					return result;
				}

				case "get_router_logs": {
					if (state.routerLogsUnsupported) {
						throw {
							code: "unsupportedPrivilege",
							message:
								"Router system logs require superadmin (adminpldt) access on PLDT ZTE F670L.",
						};
					}
					return clone(state.routerLogs);
				}

				case "get_ddns_config": {
					if (state.ddnsUnsupported) {
						throw {
							code: "unsupportedPrivilege",
							message:
								"Dynamic DNS (DDNS) requires superadmin (adminpldt) access on PLDT ZTE F670L.",
						};
					}
					return clone(state.ddnsConfig);
				}

				case "update_ddns_config": {
					if (state.ddnsUnsupported) {
						throw {
							code: "unsupportedPrivilege",
							message:
								"Dynamic DNS (DDNS) requires superadmin (adminpldt) access on PLDT ZTE F670L.",
						};
					}
					const payload = args.payload as DdnsUpdatePayload;
					const hasNewPassword =
						typeof payload.password === "string" && payload.password.length > 0;
					state.ddnsConfig = {
						...state.ddnsConfig,
						enabled: payload.enabled,
						provider: payload.provider.trim() || state.ddnsConfig.provider,
						username: payload.username.trim(),
						domainName: payload.domainName.trim(),
						status: payload.enabled ? "Connected" : "Disconnected",
						hasPassword: hasNewPassword ? true : state.ddnsConfig.hasPassword,
					};
					return undefined;
				}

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

				case "get_native_notification_status":
					return clone(state.notificationStatus);

				case "send_native_notification":
					return true;

				case "get_autostart_enabled":
					return state.autostartEnabled;

				case "set_autostart_enabled":
					state.autostartEnabled = Boolean(args.enabled);
					return state.autostartEnabled;

				case "check_for_app_update":
					return clone(state.appUpdateStatus);

				case "install_app_update":
					return undefined;

				case "send_wake_on_lan": {
					const macAddress = String(args.macAddress ?? "").toUpperCase();
					const broadcastAddress = String(args.broadcastIp ?? "255.255.255.255");
					const result: WakeOnLanResult = {
						macAddress,
						broadcastAddress,
						sentAt: Date.now(),
					};
					return result;
				}

				case "run_local_diagnostic": {
					const request = args.request as DiagnosticRequest;
					const result: DiagnosticResult = {
						kind: request.kind,
						target: request.target,
						success: true,
						summary: `${request.kind} succeeded for ${request.target}`,
						output: `Mock diagnostic output for ${request.kind} -> ${request.target}\nAverage latency: 1.8 ms`,
						latencyMs: 1.8,
						ranAt: Date.now(),
					};
					return result;
				}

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

async function getInvocations(page: Page): Promise<RecordedInvocation[]> {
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
	options: {
		gateway?: string;
		username?: string;
		password?: string;
		save?: boolean;
		loginPath?: string;
	} = {},
): Promise<void> {
	if (options.gateway !== undefined) {
		await page.getByLabel("Gateway URL").fill(options.gateway);
	}
	if (options.username !== undefined) {
		await page.getByLabel("Username").fill(options.username);
	}
	await page.getByLabel("Password", { exact: true }).fill(options.password ?? "RouterPass123!");
	if (options.loginPath !== undefined) {
		const advancedBtn = page.getByRole("button", { name: /^Advanced/ });
		if ((await advancedBtn.getAttribute("aria-expanded")) !== "true") {
			await advancedBtn.click();
		}
		await page.getByLabel(/Login Portal Path/).fill(options.loginPath);
	}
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
