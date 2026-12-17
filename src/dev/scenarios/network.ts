import type { PonOpticalStatus, PortForwardingStatus } from "@/stores/router-store";
import type {
	DdnsConfig,
	DhcpState,
	NearbyWifiNetwork,
	ParentalControlRule,
	PonOpticalInfo,
	PortForwardingRule,
	RouterSecurityState,
	UrlFilterState,
	WifiAdvancedSettings,
	WifiNetwork,
	WifiRadioRfConfig,
	WlanMacFilterState,
} from "@/types/router";

export type PonOpticalPresetId = "optimal" | "marginal" | "los" | "unsupported";

export const DEFAULT_SIM_PON_OPTICAL: Readonly<PonOpticalInfo> = {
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

export function buildPonOpticalPreset(preset: PonOpticalPresetId): {
	ponOpticalInfo: PonOpticalInfo | null;
	ponOpticalStatus: PonOpticalStatus;
} {
	switch (preset) {
		case "marginal":
			return {
				ponOpticalInfo: {
					...DEFAULT_SIM_PON_OPTICAL,
					rxPowerDbm: -26.4,
					temperatureC: 58.6,
				},
				ponOpticalStatus: "ready",
			};
		case "los":
			return {
				ponOpticalInfo: {
					...DEFAULT_SIM_PON_OPTICAL,
					rxPowerDbm: -40.0,
					txPowerDbm: null,
					losActive: true,
					regStatusCode: 2,
					ponUptimeSeconds: 0,
				},
				ponOpticalStatus: "ready",
			};
		case "unsupported":
			return { ponOpticalInfo: null, ponOpticalStatus: "unsupported" };
		default:
			return { ponOpticalInfo: { ...DEFAULT_SIM_PON_OPTICAL }, ponOpticalStatus: "ready" };
	}
}

export type WifiPresetId =
	| "default"
	| "radiosOff"
	| "sleepScheduleOn"
	| "guestIsolation"
	| "apIsolationUnsupported"
	| "wpsEnabled";
export type AccessControlPresetId =
	| "default"
	| "whitelistLockout"
	| "mixedParental"
	| "portForwardingUnsupported";

const DEFAULT_SIM_WIFI: readonly WifiNetwork[] = [
	{
		id: "DEV.WIFI.AP1",
		pskId: "DEV.WIFI.AP1.PSK1",
		alias: "SSID1",
		band: "2.4G",
		ssid: "ExampleNet",
		enabled: true,
		securityMode: "WPA2-PSK-AES",
		password: "ExamplePass24!",
		hidden: false,
		vapIsolationEnabled: false,
		maxClients: 32,
	},
	{
		id: "DEV.WIFI.AP5",
		pskId: "DEV.WIFI.AP5.PSK1",
		alias: "SSID5",
		band: "5G",
		ssid: "ExampleNet_5G",
		enabled: true,
		securityMode: "WPA2-PSK-AES",
		password: "ExamplePass5G!",
		hidden: false,
		vapIsolationEnabled: false,
		maxClients: 32,
	},
];

const DEFAULT_SIM_WIFI_ADVANCED: WifiAdvancedSettings = {
	radios: [
		{ id: "DEV.WIFI.RD1", band: "2.4G", enabled: true },
		{ id: "DEV.WIFI.RD2", band: "5G", enabled: true },
	],
	bandSteeringEnabled: true,
	ssidSyncEnabled: false,
	isolateAllSsid: false,
	wpsEnabled: false,
	radioSchedule: { enabled: false, startTime: "23:00", endTime: "06:00" },
	bandSteeringConfig: {
		enabled: true,
		loadBalanceEnabled: true,
		rssiLimit24g: -75,
		rssiLimit5g: -70,
	},
};

const DEFAULT_SIM_PARENTAL: readonly ParentalControlRule[] = [
	{
		id: "IGD.PC.RULE1",
		name: "Bedtime-Tablet",
		macAddress: "02:00:00:00:08:81",
		enabled: true,
		daysMask: 127,
		startTime: "22:00",
		endTime: "23:59",
		action: "block_internet",
	},
];

const DEFAULT_SIM_MAC_FILTER: WlanMacFilterState = {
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
			macAddress: "02:00:00:00:09:91",
		},
	],
};

export const DEFAULT_SIM_PORT_FORWARDING: readonly PortForwardingRule[] = [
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
		internalClient: "192.168.1.50",
		externalPortStart: 25565,
		externalPortEnd: 25575,
		internalPortStart: 25565,
		internalPortEnd: 25575,
		remoteHostStart: "0.0.0.0",
		remoteHostEnd: "0.0.0.0",
		allInterface: true,
		interfaceId: null,
	},
	{
		id: "IGD.FWPM3",
		name: "WireGuard-VPN",
		enabled: false,
		protocol: "udp",
		internalClient: "192.168.1.20",
		externalPortStart: 51820,
		externalPortEnd: 51820,
		internalPortStart: 51820,
		internalPortEnd: 51820,
		remoteHostStart: "0.0.0.0",
		remoteHostEnd: "0.0.0.0",
		allInterface: true,
		interfaceId: null,
	},
];

export const DEFAULT_SIM_DHCP_STATE: Readonly<DhcpState> = {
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

export const DEFAULT_SIM_WIFI_RF_CONFIGS: readonly WifiRadioRfConfig[] = [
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

export const DEFAULT_SIM_SECURITY_STATE: Readonly<RouterSecurityState> = {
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

export const DEFAULT_SIM_URL_FILTER_STATE: Readonly<UrlFilterState> = {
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

export const DEFAULT_SIM_DDNS_CONFIG: Readonly<DdnsConfig> = {
	enabled: false,
	provider: "No-IP",
	supportedProviders: ["DynDNS", "DtDNS", "No-IP", "easyDNS", "GNUDip.http"],
	username: "",
	domainName: "",
	status: "Disconnected",
	interfaceId: "IGD.WANIF",
	hasPassword: false,
};

export const SIM_NEARBY_24G: readonly NearbyWifiNetwork[] = [
	{
		ssid: "CafeGuest-Example",
		bssid: "02:00:00:00:AA:01",
		band: "2.4G",
		channel: 11,
		rssi: -82,
		securityMode: "WPA2-PSK",
	},
	{
		ssid: "NeighborStrong-Example",
		bssid: "02:00:00:00:AA:02",
		band: "2.4G",
		channel: 6,
		rssi: -49,
		securityMode: "WPA2-PSK-AES",
	},
	{
		ssid: "UpstairsMesh-Example",
		bssid: "02:00:00:00:AA:03",
		band: "2.4G",
		channel: 1,
		rssi: -68,
		securityMode: "WPA3-SAE",
	},
];

export const SIM_NEARBY_5G: readonly NearbyWifiNetwork[] = [
	{
		ssid: "Studio5G-Example",
		bssid: "02:00:00:00:BB:01",
		band: "5G",
		channel: 149,
		rssi: -74,
		securityMode: "WPA2-PSK",
	},
	{
		ssid: "Fiber5G-Example",
		bssid: "02:00:00:00:BB:02",
		band: "5G",
		channel: 36,
		rssi: -55,
		securityMode: "WPA2-PSK-AES",
	},
];

export function buildWifiPreset(preset: WifiPresetId): {
	wifi: WifiNetwork[];
	wifiAdvanced: WifiAdvancedSettings;
} {
	const wifi = DEFAULT_SIM_WIFI.map((net) => ({ ...net }));
	const wifiAdvanced: WifiAdvancedSettings = {
		...DEFAULT_SIM_WIFI_ADVANCED,
		radios: DEFAULT_SIM_WIFI_ADVANCED.radios.map((r) => ({ ...r })),
		radioSchedule: DEFAULT_SIM_WIFI_ADVANCED.radioSchedule
			? { ...DEFAULT_SIM_WIFI_ADVANCED.radioSchedule }
			: null,
		bandSteeringConfig: DEFAULT_SIM_WIFI_ADVANCED.bandSteeringConfig
			? { ...DEFAULT_SIM_WIFI_ADVANCED.bandSteeringConfig }
			: null,
	};

	switch (preset) {
		case "radiosOff":
			wifiAdvanced.radios = wifiAdvanced.radios.map((r) => ({ ...r, enabled: false }));
			return { wifi: wifi.map((w) => ({ ...w, enabled: false })), wifiAdvanced };
		case "sleepScheduleOn":
			wifiAdvanced.radioSchedule = { enabled: true, startTime: "23:00", endTime: "06:00" };
			return { wifi, wifiAdvanced };
		case "guestIsolation":
			wifiAdvanced.isolateAllSsid = true;
			return {
				wifi: wifi.map((w) => ({ ...w, vapIsolationEnabled: true, maxClients: 16 })),
				wifiAdvanced,
			};
		case "apIsolationUnsupported":
			wifiAdvanced.isolateAllSsid = null;
			return {
				wifi: wifi.map((w) => ({ ...w, vapIsolationEnabled: null })),
				wifiAdvanced,
			};
		case "wpsEnabled":
			wifiAdvanced.wpsEnabled = true;
			return { wifi, wifiAdvanced };
		default:
			return { wifi, wifiAdvanced };
	}
}

export function buildAccessControlPreset(preset: AccessControlPresetId): {
	wlanMacFilter: WlanMacFilterState;
	parentalControls: ParentalControlRule[];
	portForwardingRules: PortForwardingRule[];
	portForwardingStatus: PortForwardingStatus;
} {
	if (preset === "whitelistLockout") {
		return {
			wlanMacFilter: {
				policies: [
					{ ssidId: "DEV.WIFI.AP1", alias: "SSID1", band: "2.4G", mode: "allow" },
					{ ssidId: "DEV.WIFI.AP5", alias: "SSID5", band: "5G", mode: "allow" },
				],
				rules: [],
			},
			parentalControls: DEFAULT_SIM_PARENTAL.map((r) => ({ ...r })),
			portForwardingRules: DEFAULT_SIM_PORT_FORWARDING.map((r) => ({ ...r })),
			portForwardingStatus: "ready",
		};
	}

	if (preset === "mixedParental") {
		return {
			wlanMacFilter: {
				policies: DEFAULT_SIM_MAC_FILTER.policies.map((p) => ({ ...p })),
				rules: DEFAULT_SIM_MAC_FILTER.rules.map((r) => ({ ...r })),
			},
			parentalControls: [
				...DEFAULT_SIM_PARENTAL.map((r) => ({ ...r })),
				{
					id: "IGD.PC.RULE2",
					name: "School-Console",
					macAddress: "02:00:00:00:08:82",
					enabled: true,
					daysMask: 62,
					startTime: "08:00",
					endTime: "16:30",
					action: "block_internet",
				},
				{
					id: "IGD.PC.RULE3",
					name: "Weekend-Gaming",
					macAddress: "02:00:00:00:08:83",
					enabled: false,
					daysMask: 65,
					startTime: "23:00",
					endTime: "07:00",
					action: "url_blacklist",
				},
			],
			portForwardingRules: DEFAULT_SIM_PORT_FORWARDING.map((r) => ({ ...r })),
			portForwardingStatus: "ready",
		};
	}

	if (preset === "portForwardingUnsupported") {
		return {
			wlanMacFilter: {
				policies: DEFAULT_SIM_MAC_FILTER.policies.map((p) => ({ ...p })),
				rules: DEFAULT_SIM_MAC_FILTER.rules.map((r) => ({ ...r })),
			},
			parentalControls: DEFAULT_SIM_PARENTAL.map((r) => ({ ...r })),
			portForwardingRules: [],
			portForwardingStatus: "unsupported",
		};
	}

	return {
		wlanMacFilter: {
			policies: DEFAULT_SIM_MAC_FILTER.policies.map((p) => ({ ...p })),
			rules: DEFAULT_SIM_MAC_FILTER.rules.map((r) => ({ ...r })),
		},
		parentalControls: DEFAULT_SIM_PARENTAL.map((r) => ({ ...r })),
		portForwardingRules: DEFAULT_SIM_PORT_FORWARDING.map((r) => ({ ...r })),
		portForwardingStatus: "ready",
	};
}
