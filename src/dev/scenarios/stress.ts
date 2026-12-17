import type {
	ConnectedDevice,
	DdnsConfig,
	DhcpState,
	PortForwardingRule,
	RouterLogState,
	UrlFilterState,
} from "@/types/router";

/** Break-UI stress dataset for overflow, empty names, full IPv6, weak RSSI, and non-Latin labels. */
export const WORST_CASE_DEVICES: readonly ConnectedDevice[] = [
	{
		id: "stress-1",
		hostname: "ultra-long-unbreakable-workstation-hostname-for-overflow-stress-testing-01.example",
		ipAddress: "192.168.1.199",
		ipv6Address: "2001:0db8:85a3:0000:0000:8a2e:0370:7334",
		macAddress: "02:00:00:00:EE:01",
		interface: "wifi_5g",
		ssidIndex: 5,
		ssidName: "SuperLongExampleNetworkSSID_5GHz",
		lanPort: null,
		active: true,
		signalStrength: -86,
		txRateMbps: 6,
		rxRateMbps: null,
		currentMode: "802.11ac",
		channelWidth: "20MHz",
		snr: 8,
		noise: -94,
		mcs: 0,
		connectTime: "14d 23h 59m",
		linkTimeSeconds: 1_295_940,
		rxBytes: 9_876_543_210,
		txBytes: 4_321_098_765,
	},
	{
		id: "stress-2",
		hostname: "",
		ipAddress: "192.168.1.200",
		ipv6Address: "2001:0db8:0000:0000:ffff:ffff:ffff:ffff",
		macAddress: "02:00:00:00:EE:02",
		interface: "wifi_24g",
		ssidIndex: 1,
		ssidName: "ExampleNet",
		lanPort: null,
		active: true,
		signalStrength: -88,
		txRateMbps: null,
		rxRateMbps: null,
	},
	{
		id: "stress-3",
		hostname: "Unknown Device",
		ipAddress: "192.168.1.201",
		ipv6Address: null,
		macAddress: "02:00:00:00:EE:03",
		interface: "lan",
		ssidIndex: null,
		ssidName: null,
		lanPort: "LAN4",
		active: false,
		signalStrength: null,
		txRateMbps: null,
		rxRateMbps: null,
	},
	{
		id: "stress-4",
		hostname: "x",
		ipAddress: "192.168.1.202",
		ipv6Address: "2001:db8:abcd:0012::1",
		macAddress: "02:00:00:00:EE:04",
		interface: "wifi_5g",
		ssidIndex: 5,
		ssidName: "ExampleNet_5G",
		lanPort: null,
		active: true,
		signalStrength: -84,
		txRateMbps: 14,
		rxRateMbps: 12,
	},
];

export const WORST_CASE_DEVICE_LABELS: Readonly<Record<string, string>> = {
	"02:00:00:00:EE:01": "🚀 研究室ノートPC (StressTest)",
	"02:00:00:00:EE:02": "📡 الجهاز الرئيسي テスト",
	"02:00:00:00:EE:04": "🧪 極長テストデバイス名-日本語",
};

export const WORST_CASE_DHCP_STATE: Readonly<DhcpState> = {
	pool: {
		enabled: true,
		routerIp: "192.168.100.254",
		subnetMask: "255.255.255.0",
		minAddress: "192.168.100.100",
		maxAddress: "192.168.100.253",
		leaseTimeSeconds: 604_800,
		dnsServer1: "198.51.100.153",
		dnsServer2: "203.0.113.253",
		dnsServerSource: "ISP-Manual-Override",
	},
	staticLeases: [
		{
			id: "IGD.DHCPBIND.WC1",
			name: "UnbreakableDhcpReservationName32",
			macAddress: "02:00:00:00:EE:01",
			ipAddress: "192.168.100.199",
		},
		{
			id: "IGD.DHCPBIND.WC2",
			name: "🖥️ 研究室NASサーバー-01",
			macAddress: "02:00:00:00:EE:02",
			ipAddress: "192.168.100.200",
		},
		{
			id: "IGD.DHCPBIND.WC3",
			name: "x",
			macAddress: "02:00:00:00:EE:03",
			ipAddress: "192.168.100.201",
		},
	],
};

export const WORST_CASE_PORT_FORWARDING: readonly PortForwardingRule[] = [
	{
		id: "IGD.FWPM.WC1",
		name: "UnbreakablePortForwardingAliasNameForLayoutOverflowStressTest64!",
		enabled: true,
		protocol: "both",
		internalClient: "192.168.100.199",
		externalPortStart: 10000,
		externalPortEnd: 65535,
		internalPortStart: 10000,
		internalPortEnd: 65535,
		remoteHostStart: "198.51.100.10",
		remoteHostEnd: "198.51.100.250",
		allInterface: false,
		interfaceId: "IGD.WD1.WCD1.WCPPP1",
	},
	{
		id: "IGD.FWPM.WC2",
		name: "🌐 研究室リバースプロキシ-HTTPS",
		enabled: true,
		protocol: "tcp",
		internalClient: "192.168.100.200",
		externalPortStart: 443,
		externalPortEnd: 443,
		internalPortStart: 8443,
		internalPortEnd: 8443,
		remoteHostStart: "0.0.0.0",
		remoteHostEnd: "0.0.0.0",
		allInterface: true,
		interfaceId: null,
	},
];

export const WORST_CASE_URL_FILTER: Readonly<UrlFilterState> = {
	enabled: true,
	mode: "blacklist",
	rules: [
		{
			id: "IGD.FWURL.WC1",
			name: "UnbreakableUrlFilterRuleName32!!",
			url: "sub1.sub2.ultra-long-unbreakable-domain-segment-for-overflow-stress-testing-01.example.org/very/deep/path/segment?token=synthetic",
		},
		{
			id: "IGD.FWURL.WC2",
			name: "🚫 ソーシャルブロックルール",
			url: "cdn-media-assets-0123456789abcdef.social-platform.example.net",
		},
	],
};

export const WORST_CASE_DDNS_CONFIG: Readonly<DdnsConfig> = {
	enabled: true,
	provider: "GNUDip.http",
	supportedProviders: ["DynDNS", "DtDNS", "No-IP", "easyDNS", "GNUDip.http"],
	username: "superadmin-homelab-ddns-account-identifier-0123456789abcdef",
	domainName: "ultra-long-unbreakable-homelab-gateway-subdomain-01.ddns.example.net",
	status: "Authentication Failed",
	interfaceId: "IGD.WANIF",
	hasPassword: true,
};

const WORST_CASE_LOG_ENTRIES: readonly string[] = [
	"2026-12-17 22:01:00 [ERROR] firewall: Dropped malformed inbound TCP SYN flood packet from 198.51.100.244:54321 -> 192.168.100.199:443 (rule=UnbreakablePortForwardingAliasNameForLayoutOverflowStressTest64! proto=6 len=1500 flags=0x0002)",
	"2026-12-17 22:01:04 [WARN] ddns: Update failed for ultra-long-unbreakable-homelab-gateway-subdomain-01.ddns.example.net via GNUDip.http (HTTP 401 authentication_failed retry_in=300s)",
	"2026-12-17 22:01:09 [INFO] dhcpd: Static lease bound 02:00:00:00:EE:01 -> 192.168.100.199 (ultra-long-unbreakable-workstation-hostname-for-overflow-stress-testing-01.example ipv6=2001:0db8:85a3:0000:0000:8a2e:0370:7334)",
	"2026-12-17 22:01:15 [ERROR] wlan5g: Radar DFS channel switch triggered on DEV.WIFI.RD2 (ch=52 -> ch=149, bw=80MHz, clients_reassociating=26)",
];

export const WORST_CASE_ROUTER_LOGS: Readonly<RouterLogState> = {
	enabled: true,
	level: 7,
	entries: [...WORST_CASE_LOG_ENTRIES],
	rawText: WORST_CASE_LOG_ENTRIES.join("\n"),
};
