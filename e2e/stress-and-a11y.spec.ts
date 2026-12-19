import { expect, type Page, test } from "@playwright/test";
import type {
	ConnectedDevice,
	DdnsConfig,
	DhcpState,
	NearbyWifiNetwork,
	NetworkTelemetry,
	ParentalControlRule,
	PortForwardingRule,
	RouterLogState,
	UrlFilterState,
	WifiNetwork,
	WlanMacFilterState,
} from "@/types/router";

import { connectViaManualForm, installMockTauri } from "./fixtures/mock-tauri";

const WORST_CASE_SSID_5G = "🚀Home_5G_家庭网络_Pro";
const WORST_CASE_SSID_24G = "⚡Café_2.4G_ĐặngThị";

function buildWorstCaseDevices(): ConnectedDevice[] {
	const special: ConnectedDevice[] = [
		{
			id: "wc-1",
			hostname: "android-dhcpcd-8f3c9a2b4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a",
			ipAddress: "192.168.100.101",
			ipv6Address: "2001:db8:85a3::8a2e:370:7334",
			macAddress: "02:AA:BB:CC:DD:01",
			interface: "wifi_5g",
			ssidIndex: 5,
			ssidName: WORST_CASE_SSID_5G,
			lanPort: null,
			active: true,
			signalStrength: -49,
			txRateMbps: 866,
			rxRateMbps: 780,
		},
		{
			id: "wc-2",
			hostname: "Aleksandra-Wiśniewska-Kowalczyk-MacBook-Pro-16",
			ipAddress: "192.168.100.102",
			ipv6Address: null,
			macAddress: "02:AA:BB:CC:DD:02",
			interface: "wifi_24g",
			ssidIndex: 1,
			ssidName: WORST_CASE_SSID_24G,
			lanPort: null,
			active: true,
			signalStrength: -73,
			txRateMbps: 144,
			rxRateMbps: 130,
		},
		{
			id: "wc-3",
			hostname: "J",
			ipAddress: "192.168.100.103",
			ipv6Address: null,
			macAddress: "02:AA:BB:CC:DD:03",
			interface: "lan",
			ssidIndex: null,
			ssidName: null,
			lanPort: "LAN1",
			active: true,
			signalStrength: null,
			txRateMbps: 1000,
			rxRateMbps: 1000,
		},
		{
			id: "wc-4",
			hostname: "",
			ipAddress: "192.168.100.104",
			ipv6Address: null,
			macAddress: "02:AA:BB:CC:DD:04",
			interface: "wifi_5g",
			ssidIndex: 5,
			ssidName: WORST_CASE_SSID_5G,
			lanPort: null,
			active: true,
			signalStrength: -84,
			txRateMbps: 200,
			rxRateMbps: 180,
		},
	];

	for (let i = 5; i <= 55; i += 1) {
		const hex = i.toString(16).toUpperCase().padStart(2, "0");
		const iface: ConnectedDevice["interface"] =
			i % 3 === 0 ? "lan" : i % 2 === 0 ? "wifi_5g" : "wifi_24g";
		special.push({
			id: `wc-${i}`,
			hostname: `client-node-${i}`,
			ipAddress: `192.168.100.${100 + i}`,
			ipv6Address: null,
			macAddress: `02:AA:BB:CC:DD:${hex}`,
			interface: iface,
			ssidIndex: iface === "wifi_5g" ? 5 : iface === "wifi_24g" ? 1 : null,
			ssidName:
				iface === "wifi_5g"
					? WORST_CASE_SSID_5G
					: iface === "wifi_24g"
						? WORST_CASE_SSID_24G
						: null,
			lanPort: iface === "lan" ? `LAN${(i % 4) + 1}` : null,
			active: true,
			signalStrength: iface === "lan" ? null : -52 - (i % 30),
			txRateMbps: 300,
			rxRateMbps: 300,
		});
	}

	return special;
}

const WORST_CASE_WIFI: WifiNetwork[] = [
	{
		id: "DEV.WIFI.AP1",
		pskId: "DEV.WIFI.AP1.PSK1",
		alias: "SSID1_PRIMARY_24GHZ",
		band: "2.4G",
		ssid: WORST_CASE_SSID_24G,
		enabled: true,
		securityMode: "WPA2-WPA3-PSK-AES-CCMP-Mixed",
		password: "LongPassphraseWithSymbols!2026#SuperSecureKeyValue1234567890",
		hidden: false,
	},
	{
		id: "DEV.WIFI.AP5",
		pskId: "DEV.WIFI.AP5.PSK1",
		alias: "SSID5_PRIMARY_5GHZ",
		band: "5G",
		ssid: WORST_CASE_SSID_5G,
		enabled: true,
		securityMode: "WPA3-SAE-Transition-AES",
		password: "FiveGPassphrase!2026#Secure",
		hidden: true,
	},
];

const WORST_CASE_WLAN_MAC: WlanMacFilterState = {
	policies: [
		{ ssidId: "DEV.WIFI.AP1", alias: "SSID1_PRIMARY_24GHZ", band: "2.4G", mode: "ban" },
		{ ssidId: "DEV.WIFI.AP5", alias: "SSID5_PRIMARY_5GHZ", band: "5G", mode: "ban" },
	],
	rules: Array.from({ length: 24 }, (_, idx) => {
		const hex = (idx + 1).toString(16).toUpperCase().padStart(2, "0");
		return {
			id: `ACL-${idx + 1}`,
			name:
				idx === 0
					? "UnbreakableRuleNameWith32Bytes!!"
					: idx === 1
						? "👩🏽‍💻 Đặng Thị Ngọc Hân"
						: `Guest-Device-Rule-${idx + 1}`,
			ssidId: idx % 2 === 0 ? "DEV.WIFI.AP1" : "DEV.WIFI.AP5",
			ssidAlias: idx % 2 === 0 ? "SSID1_PRIMARY_24GHZ" : "SSID5_PRIMARY_5GHZ",
			macAddress: `02:BB:CC:DD:EE:${hex}`,
		};
	}),
};

const WORST_CASE_PARENTAL: ParentalControlRule[] = Array.from({ length: 12 }, (_, idx) => {
	const hex = (idx + 1).toString(16).toUpperCase().padStart(2, "0");
	return {
		id: `PC-${idx + 1}`,
		name: idx === 0 ? "KonstantinOberhauserWettstein01" : `Schedule-Rule-${idx + 1}`,
		macAddress: `02:CC:DD:EE:FF:${hex}`,
		enabled: idx % 3 !== 0,
		daysMask: idx % 2 === 0 ? 127 : 62,
		startTime: idx % 2 === 0 ? "00:00" : "21:30",
		endTime: idx % 2 === 0 ? "23:59" : "23:45",
		action: idx === 1 ? "url_blacklist" : "block_internet",
	};
});

const WORST_CASE_NEARBY_24G: NearbyWifiNetwork[] = [
	{
		ssid: WORST_CASE_SSID_24G,
		bssid: "02:00:00:AA:BB:01",
		band: "2.4G",
		channel: 6,
		rssi: -46,
		securityMode: "WPA2-WPA3-Enterprise-CCMP-TKIP-Mixed",
	},
	{
		ssid: "",
		bssid: "02:00:00:AA:BB:02",
		band: "2.4G",
		channel: 11,
		rssi: -84,
		securityMode: "Open",
	},
];

const WORST_CASE_TELEMETRY: NetworkTelemetry = {
	wanConnections: [
		{
			id: "WAN-1",
			name: "1_INTERNET_TR069_VOIP_R_VID_1030_FIBER_UPLINK",
			status: "Connected",
			ipAddress: "198.51.100.244",
			ipv6Address: "2001:0db8:85a3:0000:0000:8a2e:0370:7334",
			gateway: "198.51.100.1",
			dnsServers: ["198.51.100.53", "203.0.113.53", "198.51.100.54"],
			uptimeSeconds: 4_622_400,
			connectionType: "PPPoE-DualStack-IPv6",
		},
	],
	lanPorts: [
		{
			id: "LAN1",
			name: "LAN1",
			linked: true,
			speedMbps: 2500,
			duplex: "Full",
			rxBytes: 8_421_504_512_000,
			txBytes: 3_112_845_312_000,
			rxPackets: 999_999_999,
			txPackets: 444_444_444,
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
	],
};

const WORST_CASE_DHCP_STATE: DhcpState = {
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
			id: "DHCP-WC1",
			name: "UnbreakableDhcpReservationName32",
			macAddress: "02:AA:BB:CC:DD:01",
			ipAddress: "192.168.100.101",
		},
		{
			id: "DHCP-WC2",
			name: "🖥️ 研究室NASサーバー-01",
			macAddress: "02:AA:BB:CC:DD:02",
			ipAddress: "192.168.100.102",
		},
	],
};

const WORST_CASE_PORT_FORWARDING: PortForwardingRule[] = [
	{
		id: "PF-WC1",
		name: "UnbreakablePortForwardingAliasNameForLayoutOverflowStressTest64!",
		enabled: true,
		protocol: "both",
		internalClient: "192.168.100.101",
		externalPortStart: 10000,
		externalPortEnd: 65535,
		internalPortStart: 10000,
		internalPortEnd: 65535,
		remoteHostStart: "198.51.100.10",
		remoteHostEnd: "198.51.100.250",
		allInterface: false,
		interfaceId: "WAN-1",
	},
	{
		id: "PF-WC2",
		name: "🌐 研究室リバースプロキシ-HTTPS",
		enabled: true,
		protocol: "tcp",
		internalClient: "192.168.100.102",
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

const WORST_CASE_URL_FILTER: UrlFilterState = {
	enabled: true,
	mode: "blacklist",
	rules: [
		{
			id: "URL-WC1",
			name: "UnbreakableUrlFilterRuleName32!!",
			url: "sub1.sub2.ultra-long-unbreakable-domain-segment-for-overflow-stress-testing-01.example.org/very/deep/path/segment?token=synthetic",
		},
		{
			id: "URL-WC2",
			name: "🚫 ソーシャルブロックルール",
			url: "cdn-media-assets-0123456789abcdef.social-platform.example.net",
		},
	],
};

const WORST_CASE_DDNS: DdnsConfig = {
	enabled: true,
	provider: "GNUDip.http",
	supportedProviders: ["DynDNS", "DtDNS", "No-IP", "easyDNS", "GNUDip.http"],
	username: "superadmin-homelab-ddns-account-identifier-0123456789abcdef",
	domainName: "ultra-long-unbreakable-homelab-gateway-subdomain-01.ddns.example.net",
	status: "Authentication Failed",
	interfaceId: "IGD.WANIF",
	hasPassword: true,
};

const WORST_CASE_LOGS_LINES = [
	"2026-12-17 22:01:00 [ERROR] firewall: Dropped malformed inbound TCP SYN flood packet from 198.51.100.244:54321 -> 192.168.100.101:443 (rule=UnbreakablePortForwardingAliasNameForLayoutOverflowStressTest64! proto=6 len=1500 flags=0x0002)",
	"2026-12-17 22:01:04 [WARN] ddns: Update failed for ultra-long-unbreakable-homelab-gateway-subdomain-01.ddns.example.net via GNUDip.http (HTTP 401 authentication_failed retry_in=300s)",
	"2026-12-17 22:01:09 [INFO] dhcpd: Static lease bound 02:AA:BB:CC:DD:01 -> 192.168.100.101 (android-dhcpcd-8f3c9a2b4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a ipv6=2001:0db8:85a3:0000:0000:8a2e:0370:7334)",
];

const WORST_CASE_LOGS: RouterLogState = {
	enabled: true,
	level: 7,
	entries: WORST_CASE_LOGS_LINES,
	rawText: WORST_CASE_LOGS_LINES.join("\n"),
};

async function assertLayoutAndA11yInvariants(page: Page, screenLabel: string): Promise<void> {
	const result = await page.evaluate(() => {
		const viewportOverflow =
			document.documentElement.scrollWidth > window.innerWidth + 1 ||
			document.body.scrollWidth > window.innerWidth + 1;

		const header = document.querySelector("header");
		const headerOverflow = header ? header.scrollWidth > header.clientWidth + 1 : false;

		const sidebar = document.querySelector("aside");
		const sidebarOverflow = sidebar ? sidebar.scrollWidth > sidebar.clientWidth + 1 : false;

		const scrollViewport = document.querySelector<HTMLElement>(
			'[data-slot="scroll-area-viewport"]',
		);
		const mainEl = document.querySelector<HTMLElement>("main");
		const mainOverflow =
			scrollViewport && mainEl
				? mainEl.getBoundingClientRect().width > scrollViewport.clientWidth + 1
				: false;

		const visibleHeadings = Array.from(document.querySelectorAll("h1, h2, h3, h4, h5, h6"))
			.filter((el) => {
				const style = window.getComputedStyle(el);
				return (
					style.display !== "none" &&
					style.visibility !== "hidden" &&
					el.getBoundingClientRect().height > 0
				);
			})
			.map((el) => Number(el.tagName.slice(1)));

		let skippedHeading: string | null = null;
		for (let i = 1; i < visibleHeadings.length; i += 1) {
			if (visibleHeadings[i] > visibleHeadings[i - 1] + 1) {
				skippedHeading = `h${visibleHeadings[i - 1]} -> h${visibleHeadings[i]}`;
				break;
			}
		}

		const unlabeledButtons = Array.from(document.querySelectorAll("button"))
			.filter((btn) => {
				const rect = btn.getBoundingClientRect();
				return rect.width > 0 && rect.height > 0;
			})
			.filter((btn) => {
				const ariaLabel = btn.getAttribute("aria-label")?.trim();
				const ariaLabelledBy = btn.getAttribute("aria-labelledby")?.trim();
				const text = btn.textContent?.trim();
				const associatedLabel = btn.id
					? document.querySelector(`label[for="${CSS.escape(btn.id)}"]`)?.textContent?.trim()
					: undefined;
				return !ariaLabel && !ariaLabelledBy && !text && !associatedLabel;
			})
			.map((btn) => btn.outerHTML.slice(0, 120));

		const bodyText = document.body.innerText;
		const hasBadLiteral = /\bNaN\b|\bundefined\b/.test(bodyText);

		const footerEl = document.querySelector<HTMLElement>("footer");
		const footerPinned = footerEl
			? Math.abs(footerEl.getBoundingClientRect().bottom - window.innerHeight) <= 2
			: true;

		// Bounding-box tablist single-row containment & non-overlap guard
		const tablistViolations: string[] = [];
		const visibleTablists = Array.from(
			document.querySelectorAll<HTMLElement>('[role="tablist"]'),
		).filter((el) => {
			const rect = el.getBoundingClientRect();
			return rect.width > 0 && rect.height > 0;
		});

		for (const tablist of visibleTablists) {
			const listRect = tablist.getBoundingClientRect();
			const tabs = Array.from(tablist.querySelectorAll<HTMLElement>('[role="tab"]')).filter(
				(tab) => {
					const r = tab.getBoundingClientRect();
					return r.width > 0 && r.height > 0;
				},
			);
			if (tabs.length > 0) {
				const firstTop = tabs[0].getBoundingClientRect().top;
				for (const tab of tabs) {
					const r = tab.getBoundingClientRect();
					const label = tab.textContent?.trim() || "(tab)";
					if (
						r.left < listRect.left - 2 ||
						r.right > listRect.right + 2 ||
						r.top < listRect.top - 2 ||
						r.bottom > listRect.bottom + 2
					) {
						tablistViolations.push(
							`Tab "${label}" spilled outside tablist (${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.right)},${Math.round(r.bottom)} vs list ${Math.round(listRect.left)},${Math.round(listRect.top)},${Math.round(listRect.right)},${Math.round(listRect.bottom)})`,
						);
					}
					if (Math.abs(r.top - firstTop) > 4) {
						tablistViolations.push(
							`Tab "${label}" wrapped onto second row (top=${Math.round(r.top)} vs firstTop=${Math.round(firstTop)})`,
						);
					}
				}
			}

			const tabsRoot = tablist.closest('[data-slot="tabs"]');
			const panels = Array.from(
				(tabsRoot ?? document).querySelectorAll<HTMLElement>('[role="tabpanel"]'),
			).filter((p) => {
				const r = p.getBoundingClientRect();
				const style = window.getComputedStyle(p);
				return style.display !== "none" && r.width > 0 && r.height > 0;
			});
			for (const panel of panels) {
				const pRect = panel.getBoundingClientRect();
				if (listRect.bottom > pRect.top + 2) {
					tablistViolations.push(
						`Tablist bottom (${Math.round(listRect.bottom)}) overlapped tabpanel top (${Math.round(pRect.top)})`,
					);
				}
			}
		}

		const rootScrollbarWidth = window.getComputedStyle(document.documentElement).scrollbarWidth;

		return {
			viewportOverflow,
			scrollWidth: document.documentElement.scrollWidth,
			innerWidth: window.innerWidth,
			headerOverflow,
			sidebarOverflow,
			mainOverflow,
			footerPinned,
			h1Count: visibleHeadings.filter((level) => level === 1).length,
			skippedHeading,
			unlabeledButtons,
			hasBadLiteral,
			tablistViolations,
			rootScrollbarWidth,
		};
	});

	expect(
		result.viewportOverflow,
		`${screenLabel}: horizontal overflow (${result.scrollWidth}px > ${result.innerWidth}px)`,
	).toBe(false);
	expect(result.headerOverflow, `${screenLabel}: top header overflowed`).toBe(false);
	expect(result.sidebarOverflow, `${screenLabel}: sidebar overflowed horizontally`).toBe(false);
	expect(result.mainOverflow, `${screenLabel}: main container exceeded ScrollArea viewport`).toBe(
		false,
	);
	expect(result.footerPinned, `${screenLabel}: persistent footer was not pinned to bottom`).toBe(
		true,
	);
	expect(result.h1Count, `${screenLabel}: expected exactly one visible h1`).toBe(1);
	expect(result.skippedHeading, `${screenLabel}: skipped heading level`).toBeNull();
	expect(result.unlabeledButtons, `${screenLabel}: unlabeled buttons`).toEqual([]);
	expect(result.hasBadLiteral, `${screenLabel}: rendered literal NaN/undefined`).toBe(false);
	expect(
		result.tablistViolations,
		`${screenLabel}: tablist containment / overlap violation`,
	).toEqual([]);
	expect(
		result.rootScrollbarWidth,
		`${screenLabel}: Chromium root scrollbarWidth must remain "auto" so arrow-free ::-webkit-scrollbar rules apply`,
	).toBe("auto");
}

test.describe("Worst-case UI stress testing & accessibility", () => {
	test("holds layout, truncation, headings, and keyboard nav at minimum 900x620 viewport under worst-case data", async ({
		page,
	}) => {
		await page.setViewportSize({ width: 900, height: 620 });
		await installMockTauri(page, {
			info: {
				model: "ZTE ZXHN F670L-FiberHome-Long-Model-Revision",
				gatewayUrl: "https://192.168.100.254:8443",
				firmwareVersion: "V9.0.10P1N1-PLDT-CUSTOM-BUILD-2026",
				hardwareVersion: "V9.0-REV-C-EXTENDED",
				serialNumber: "ZTEGC998877665544332211",
			},
			devices: buildWorstCaseDevices(),
			wifi: WORST_CASE_WIFI,
			parentalControls: WORST_CASE_PARENTAL,
			wlanMacFilter: WORST_CASE_WLAN_MAC,
			nearby24g: WORST_CASE_NEARBY_24G,
			networkTelemetry: WORST_CASE_TELEMETRY,
		});
		await page.goto("/");

		// Connect screen
		await assertLayoutAndA11yInvariants(page, "Connect");
		await connectViaManualForm(page, { gateway: "https://192.168.100.254:8443" });
		await expect(page.getByRole("status").filter({ hasText: "Connected" })).toBeVisible();

		// Overview screen
		await assertLayoutAndA11yInvariants(page, "Overview");
		await expect(
			page.getByRole("region", { name: "Connected client counts" }).getByRole("button", {
				name: /Total Connected/,
			}),
		).toContainText("55");

		const nav = page.getByRole("navigation", { name: "Primary navigation" });

		// Devices screen + inline nickname keyboard navigation
		await nav.getByRole("button", { name: /Devices/ }).click();
		await expect(page.getByText("Showing 55 devices")).toBeVisible();
		await assertLayoutAndA11yInvariants(page, "Devices");

		const editBtn = page.getByRole("button", {
			name: "Edit nickname for android-dhcpcd-8f3c9a2b4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a",
		});
		await editBtn.click();
		const nicknameInput = page.getByRole("textbox", {
			name: "Nickname for android-dhcpcd-8f3c9a2b4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a",
		});
		await expect(nicknameInput).toBeFocused();
		await nicknameInput.fill("👩🏽‍💻 Đặng Thị Ngọc Hân — Pro");
		await nicknameInput.press("Enter");
		await expect(page.getByText("👩🏽‍💻 Đặng Thị Ngọc Hân — Pro")).toBeVisible();
		await expect(
			page.getByRole("button", {
				name: "Edit nickname for 👩🏽‍💻 Đặng Thị Ngọc Hân — Pro",
			}),
		).toBeFocused();

		// Test Escape cancels editing and restores focus
		await page
			.getByRole("button", { name: "Edit nickname for 👩🏽‍💻 Đặng Thị Ngọc Hân — Pro" })
			.click();
		await nicknameInput.fill("ShouldNotSave");
		await nicknameInput.press("Escape");
		await expect(page.getByText("ShouldNotSave")).toBeHidden();
		await expect(
			page.getByRole("button", {
				name: "Edit nickname for 👩🏽‍💻 Đặng Thị Ngọc Hân — Pro",
			}),
		).toBeFocused();

		// Wi-Fi screen (all 3 tabs + QR dialog fit at 900x620)
		await nav.getByRole("button", { name: /Wi-Fi/ }).click();
		await assertLayoutAndA11yInvariants(page, "Wi-Fi Networks");

		await page
			.getByRole("button", { name: `Show Wi-Fi QR code for ${WORST_CASE_SSID_5G}` })
			.click();
		const qrDialog = page.getByRole("dialog");
		await expect(qrDialog).toBeVisible();
		const qrBox = await qrDialog.boundingBox();
		expect(qrBox).not.toBeNull();
		expect(qrBox!.height).toBeLessThanOrEqual(620);
		await page.keyboard.press("Escape");
		await expect(qrDialog).toBeHidden();

		await page.getByRole("tab", { name: /Radio & Advanced/ }).click();
		await expect(page.getByRole("heading", { level: 2, name: "Master Radio Power" })).toBeVisible();
		await assertLayoutAndA11yInvariants(page, "Wi-Fi Radio & Advanced");

		await page.getByRole("tab", { name: /Nearby Scan/ }).click();
		await page.getByRole("button", { name: "Scan 2.4 GHz" }).click();
		await expect(page.locator("tbody tr")).toHaveCount(2);
		await assertLayoutAndA11yInvariants(page, "Wi-Fi Nearby Scan");

		// Access Control screen (both tabs + arrow-key radiogroup nav + dialog fit)
		await nav.getByRole("button", { name: /Access Control/ }).click();
		await expect(page.getByText("Showing 24 rules")).toBeVisible();
		await assertLayoutAndA11yInvariants(page, "Access Control — Wi-Fi MAC Filter");

		const ssid1Radios = page.getByRole("radiogroup", {
			name: "MAC filter mode for SSID1_PRIMARY_24GHZ",
		});
		const banRadio = ssid1Radios.getByRole("radio", { name: "Black List" });
		await banRadio.focus();
		await banRadio.press("ArrowLeft");
		await expect(ssid1Radios.getByRole("radio", { name: "No Filter" })).toHaveAttribute(
			"aria-checked",
			"true",
		);

		await page.getByRole("tab", { name: /Schedules/ }).click();
		await expect(page.getByText("12 rules configured")).toBeVisible();
		await assertLayoutAndA11yInvariants(page, "Access Control — Schedules");

		await page.getByRole("button", { name: "Add Schedule" }).click();
		const schedDialog = page.getByRole("dialog");
		await expect(schedDialog).toBeVisible();
		const schedBox = await schedDialog.boundingBox();
		expect(schedBox).not.toBeNull();
		expect(schedBox!.height).toBeLessThanOrEqual(620);
		await page.keyboard.press("Escape");
		await expect(schedDialog).toBeHidden();

		// System screen
		await nav.getByRole("button", { name: /System/ }).click();
		await assertLayoutAndA11yInvariants(page, "System");
	});

	test("renders clean empty states and missing optional telemetry across all screens at 900x620", async ({
		page,
	}) => {
		await page.setViewportSize({ width: 900, height: 620 });
		await installMockTauri(page, {
			info: {
				model: "ZTE F670L",
				gatewayUrl: "https://192.168.1.1",
				firmwareVersion: null,
				hardwareVersion: null,
				serialNumber: null,
			},
			devices: [],
			wifi: [],
			parentalControls: [],
			wlanMacFilter: { policies: [], rules: [] },
			wifiAdvanced: {
				radios: [],
				bandSteeringEnabled: null,
				ssidSyncEnabled: null,
				isolateAllSsid: null,
				wpsEnabled: null,
			},
			nearby24g: [],
			nearby5g: [],
			networkTelemetry: { wanConnections: [], lanPorts: [] },
		});
		await page.goto("/");

		await connectViaManualForm(page);
		await expect(page.getByRole("status").filter({ hasText: "Connected" })).toBeVisible();

		await expect(page.getByText("No active Wi-Fi SSIDs detected.")).toBeVisible();
		await expect(page.getByText("No WAN uplink interfaces reported by router.")).toBeVisible();
		await expect(page.getByText("No Ethernet port telemetry reported by router.")).toBeVisible();
		await assertLayoutAndA11yInvariants(page, "Empty Overview");

		const nav = page.getByRole("navigation", { name: "Primary navigation" });

		await nav.getByRole("button", { name: /Devices/ }).click();
		await expect(page.getByRole("heading", { name: "No connected devices" })).toBeVisible();
		await assertLayoutAndA11yInvariants(page, "Empty Devices");

		await nav.getByRole("button", { name: /Wi-Fi/ }).click();
		await expect(page.getByRole("heading", { name: "No Wi-Fi networks detected" })).toBeVisible();
		await assertLayoutAndA11yInvariants(page, "Empty Wi-Fi Networks");

		await page.getByRole("tab", { name: /Radio & Advanced/ }).click();
		await expect(
			page.getByText("Master radio switches are not exposed by this router firmware."),
		).toBeVisible();
		await assertLayoutAndA11yInvariants(page, "Empty Wi-Fi Radio & Advanced");

		await page.getByRole("tab", { name: /Nearby Scan/ }).click();
		await expect(page.getByRole("heading", { name: "No RF survey run yet" })).toBeVisible();
		await assertLayoutAndA11yInvariants(page, "Empty Wi-Fi Nearby Scan");

		await nav.getByRole("button", { name: /Access Control/ }).click();
		await expect(page.getByRole("heading", { name: "No Wi-Fi MAC filter rules" })).toBeVisible();
		await assertLayoutAndA11yInvariants(page, "Empty Access Control MAC");

		await page.getByRole("tab", { name: /Schedules/ }).click();
		await expect(page.getByRole("heading", { name: "No access control rules" })).toBeVisible();
		await assertLayoutAndA11yInvariants(page, "Empty Access Control Scheduled");

		await nav.getByRole("button", { name: /System/ }).click();
		await assertLayoutAndA11yInvariants(page, "Empty System");
	});

	test("holds layout, pinned footer, and accessibility invariants in Light mode at 900x620 across all views", async ({
		page,
	}) => {
		await page.setViewportSize({ width: 900, height: 620 });
		await installMockTauri(page);
		await page.goto("/");

		await page.getByRole("group", { name: "Theme" }).getByRole("button", { name: "Light" }).click();
		await expect(page.locator("html")).toHaveClass(/\blight\b/);
		await assertLayoutAndA11yInvariants(page, "Light Connect");

		await connectViaManualForm(page);
		await expect(page.getByRole("status").filter({ hasText: "Connected" })).toBeVisible();
		await assertLayoutAndA11yInvariants(page, "Light Overview");

		const nav = page.getByRole("navigation", { name: "Primary navigation" });

		await nav.getByRole("button", { name: /Devices/ }).click();
		await assertLayoutAndA11yInvariants(page, "Light Devices");

		await nav.getByRole("button", { name: /Wi-Fi/ }).click();
		await assertLayoutAndA11yInvariants(page, "Light Wi-Fi");

		await nav.getByRole("button", { name: /Access Control/ }).click();
		await assertLayoutAndA11yInvariants(page, "Light Access Control");

		await nav.getByRole("button", { name: /System/ }).click();
		await assertLayoutAndA11yInvariants(page, "Light System");
	});

	test("enforces single-row tablist containment, non-overlap, and zero overflow across EVERY view and sub-tab at 900x620 and 1100x740 in Dark & Light modes under worst-case Group 2 data", async ({
		page,
	}) => {
		test.setTimeout(60_000);
		await installMockTauri(page, {
			devices: buildWorstCaseDevices(),
			wifi: WORST_CASE_WIFI,
			parentalControls: WORST_CASE_PARENTAL,
			wlanMacFilter: WORST_CASE_WLAN_MAC,
			portForwardingRules: WORST_CASE_PORT_FORWARDING,
			dhcpState: WORST_CASE_DHCP_STATE,
			urlFilterState: WORST_CASE_URL_FILTER,
			ddnsConfig: WORST_CASE_DDNS,
			routerLogs: WORST_CASE_LOGS,
			nearby24g: WORST_CASE_NEARBY_24G,
			networkTelemetry: WORST_CASE_TELEMETRY,
		});
		await page.setViewportSize({ width: 900, height: 620 });
		await page.goto("/");
		await connectViaManualForm(page, { username: "adminpldt" });
		await expect(page.getByRole("status").filter({ hasText: "Connected" })).toBeVisible();

		const nav = page.getByRole("navigation", { name: "Primary navigation" });
		const matrix: readonly {
			readonly width: number;
			readonly height: number;
			readonly theme: "Dark" | "Light";
		}[] = [
			{ width: 900, height: 620, theme: "Dark" },
			{ width: 900, height: 620, theme: "Light" },
			{ width: 1100, height: 740, theme: "Dark" },
			{ width: 1100, height: 740, theme: "Light" },
		];

		for (const combo of matrix) {
			const tag = `${combo.width}x${combo.height} ${combo.theme}`;
			await page.setViewportSize({ width: combo.width, height: combo.height });
			await page
				.getByRole("group", { name: "Theme" })
				.getByRole("button", { name: combo.theme })
				.click();

			// 1. Overview
			await nav.getByRole("button", { name: /Overview/ }).click();
			await assertLayoutAndA11yInvariants(page, `${tag} Overview`);

			// 2. Devices (2 tabs)
			await nav.getByRole("button", { name: /Devices/ }).click();
			await page.getByRole("tab", { name: /Connected Devices/ }).click();
			await assertLayoutAndA11yInvariants(page, `${tag} Devices / Connected`);
			await page.getByRole("tab", { name: /DHCP & Static Leases/ }).click();
			await expect(page.getByText("UnbreakableDhcpReservationName32")).toBeVisible();
			await assertLayoutAndA11yInvariants(page, `${tag} Devices / DHCP`);

			// 3. Wi-Fi (3 tabs)
			await nav.getByRole("button", { name: /Wi-Fi/ }).click();
			await page.getByRole("tab", { name: /Networks/ }).click();
			await assertLayoutAndA11yInvariants(page, `${tag} Wi-Fi / Networks`);
			await page.getByRole("tab", { name: /Radio & Advanced/ }).click();
			await assertLayoutAndA11yInvariants(page, `${tag} Wi-Fi / Radio & Advanced`);
			await page.getByRole("tab", { name: /Nearby Scan/ }).click();
			await assertLayoutAndA11yInvariants(page, `${tag} Wi-Fi / Nearby Scan`);

			// 4. Access Control (all 5 tabs — guards Image 2 single-row containment bug!)
			await nav.getByRole("button", { name: /Access Control/ }).click();
			for (const tabPattern of [
				/MAC Filter/,
				/Schedules/,
				/Port Forwarding/,
				/URL Filter/,
				/Security/,
			]) {
				await page.getByRole("tab", { name: tabPattern }).click();
				await assertLayoutAndA11yInvariants(page, `${tag} Access Control / ${tabPattern.source}`);
			}

			// 5. System (all 4 tabs, including Router probe mode & worst-case Syslog)
			await nav.getByRole("button", { name: /System/ }).click();
			await page.getByRole("tab", { name: /General/ }).click();
			await assertLayoutAndA11yInvariants(page, `${tag} System / General`);
			await page.getByRole("tab", { name: /Diagnostics/ }).click();
			await assertLayoutAndA11yInvariants(page, `${tag} System / Diagnostics (PC)`);
			await page
				.getByRole("group", { name: "Probe source" })
				.getByRole("button", { name: /^Router \(ZTE F670L\)$/ })
				.click();
			await assertLayoutAndA11yInvariants(page, `${tag} System / Diagnostics (Router)`);
			await page.getByRole("tab", { name: /Logs/ }).click();
			await expect(page.getByText(/UnbreakablePortForwardingAliasName/)).toBeVisible();
			await assertLayoutAndA11yInvariants(page, `${tag} System / Logs`);
			await page.getByRole("tab", { name: /Updates & Backup/ }).click();
			await assertLayoutAndA11yInvariants(page, `${tag} System / Updates & Backup`);
		}
	});

	test("holds zero horizontal overflow and pinned footer across 1280x800 and 1440x900 desktop viewports", async ({
		page,
	}) => {
		await installMockTauri(page, {
			devices: buildWorstCaseDevices(),
			wifi: WORST_CASE_WIFI,
			parentalControls: WORST_CASE_PARENTAL,
			wlanMacFilter: WORST_CASE_WLAN_MAC,
			portForwardingRules: WORST_CASE_PORT_FORWARDING,
			dhcpState: WORST_CASE_DHCP_STATE,
			urlFilterState: WORST_CASE_URL_FILTER,
			ddnsConfig: WORST_CASE_DDNS,
			routerLogs: WORST_CASE_LOGS,
			networkTelemetry: WORST_CASE_TELEMETRY,
		});

		await page.setViewportSize({ width: 1280, height: 800 });
		await page.goto("/");
		await assertLayoutAndA11yInvariants(page, "1280x800 Connect");

		await connectViaManualForm(page, { username: "adminpldt" });
		await expect(page.getByRole("status").filter({ hasText: "Connected" })).toBeVisible();

		const nav = page.getByRole("navigation", { name: "Primary navigation" });
		for (const viewport of [
			{ width: 1280, height: 800 },
			{ width: 1440, height: 900 },
		]) {
			const tag = `${viewport.width}x${viewport.height}`;
			await page.setViewportSize(viewport);
			await nav.getByRole("button", { name: /Overview/ }).click();
			await assertLayoutAndA11yInvariants(page, `${tag} Overview`);
			await nav.getByRole("button", { name: /Devices/ }).click();
			await assertLayoutAndA11yInvariants(page, `${tag} Devices`);
			await nav.getByRole("button", { name: /Wi-Fi/ }).click();
			await assertLayoutAndA11yInvariants(page, `${tag} Wi-Fi`);
			await nav.getByRole("button", { name: /Access Control/ }).click();
			await assertLayoutAndA11yInvariants(page, `${tag} Access Control`);
			await nav.getByRole("button", { name: /System/ }).click();
			await assertLayoutAndA11yInvariants(page, `${tag} System`);
		}
	});
});
