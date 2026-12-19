import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { WlanMacFilterPanel } from "@/features/parental/mac-filter/wlan-mac-filter-panel";
import { PortForwardingPanel } from "@/features/parental/port-forwarding/port-forwarding-panel";
import { ScheduledBlockingPanel } from "@/features/parental/scheduled-blocking/scheduled-blocking-panel";
import { SecurityUpnpPanel } from "@/features/parental/security-upnp/security-upnp-panel";
import { UrlFilterPanel } from "@/features/parental/url-filter/url-filter-panel";
import { DEFAULT_ZTE_LUA_CAPABILITIES } from "@/lib/router-capabilities";
import { useRouterStore } from "@/stores/router-store";
import type { DashboardState, RouterCapabilities, RouterInfo } from "@/types/router";

function makeRouterInfo(
	overrides: Partial<RouterInfo> = {},
	capOverrides: Partial<RouterCapabilities> = {},
): RouterInfo {
	return {
		model: "F6600P",
		gatewayUrl: "https://192.168.1.1",
		firmwareVersion: "V9.0.10",
		hardwareVersion: "V9.0",
		serialNumber: "ZTEGC0003333",
		capabilities: {
			...DEFAULT_ZTE_LUA_CAPABILITIES,
			...capOverrides,
		},
		...overrides,
	};
}

function makeDashboard(info: RouterInfo): DashboardState {
	return {
		info,
		status: {
			connected: true,
			uptimeSeconds: 1_200,
			cpuUsagePercent: 14,
			memoryUsagePercent: 32,
			wifi24gCount: 0,
			wifi5gCount: 0,
			lanCount: 0,
			totalDevices: 0,
			lastSyncedAt: 1_700_000_000_000,
		},
		devices: [],
		wifi: [],
		parentalControls: [],
	};
}

describe("Access Control capability gating & ISP-agnostic privilege notices", () => {
	const originalRefreshPf = useRouterStore.getState().refreshPortForwardingRules;
	const originalRefreshUrl = useRouterStore.getState().refreshUrlFilterState;
	const originalRefreshSec = useRouterStore.getState().refreshSecurityState;
	const originalRefreshDdns = useRouterStore.getState().refreshDdnsConfig;

	afterEach(() => {
		vi.restoreAllMocks();
		useRouterStore.setState({
			connection: { status: "idle" },
			dashboard: null,
			wlanMacFilter: null,
			portForwardingRules: [],
			portForwardingStatus: "idle",
			portForwardingError: null,
			urlFilterState: null,
			urlFilterStatus: "idle",
			urlFilterError: null,
			securityState: null,
			securityStatus: "idle",
			securityError: null,
			ddnsConfig: null,
			ddnsStatus: "idle",
			ddnsError: null,
			refreshPortForwardingRules: originalRefreshPf,
			refreshUrlFilterState: originalRefreshUrl,
			refreshSecurityState: originalRefreshSec,
			refreshDdnsConfig: originalRefreshDdns,
		});
	});

	it("renders UnsupportedCapabilityAlert for MAC Filter, Schedules, Port Forwarding, and URL Filter when capabilities are false", () => {
		const refreshPfSpy = vi.fn().mockResolvedValue(undefined);
		const refreshUrlSpy = vi.fn().mockResolvedValue(undefined);
		const info = makeRouterInfo(
			{},
			{
				wlanMacFilter: false,
				scheduledBlocking: false,
				portForwarding: false,
				urlFilter: false,
			},
		);

		useRouterStore.setState({
			connection: { status: "connected", info },
			dashboard: makeDashboard(info),
			refreshPortForwardingRules: refreshPfSpy,
			refreshUrlFilterState: refreshUrlSpy,
		});

		const { unmount } = render(<WlanMacFilterPanel />);
		expect(
			screen.getByText(
				/Wi-Fi MAC Filtering is not supported on this router model or ISP firmware/i,
			),
		).toBeInTheDocument();
		unmount();

		const sched = render(<ScheduledBlockingPanel />);
		expect(
			screen.getByText(
				/Scheduled Internet Blocking is not supported on this router model or ISP firmware/i,
			),
		).toBeInTheDocument();
		expect(screen.getByRole("button", { name: /Add Schedule/i })).toBeDisabled();
		sched.unmount();

		const pf = render(<PortForwardingPanel />);
		expect(refreshPfSpy).not.toHaveBeenCalled();
		expect(
			screen.getByText(/Port Forwarding is not supported on this router model or ISP firmware/i),
		).toBeInTheDocument();
		expect(screen.getByRole("button", { name: /Add Rule/i })).toBeDisabled();
		pf.unmount();

		const url = render(<UrlFilterPanel />);
		expect(refreshUrlSpy).not.toHaveBeenCalled();
		expect(
			screen.getByText(/URL Filtering is not supported on this router model or ISP firmware/i),
		).toBeInTheDocument();
		expect(screen.getByRole("button", { name: /Add Rule/i })).toBeDisabled();
		url.unmount();
	});

	it("gates Security and DDNS independently in SecurityUpnpPanel without firing unsupported fetches", () => {
		const refreshSecSpy = vi.fn().mockResolvedValue(undefined);
		const refreshDdnsSpy = vi.fn().mockResolvedValue(undefined);
		const info = makeRouterInfo({}, { routerSecurity: false, ddns: false });

		useRouterStore.setState({
			connection: { status: "connected", info },
			dashboard: makeDashboard(info),
			refreshSecurityState: refreshSecSpy,
			refreshDdnsConfig: refreshDdnsSpy,
		});

		render(<SecurityUpnpPanel />);

		expect(refreshSecSpy).not.toHaveBeenCalled();
		expect(refreshDdnsSpy).not.toHaveBeenCalled();
		expect(
			screen.getByText(
				/Security, UPnP & Dynamic DNS is not supported on this router model or ISP firmware/i,
			),
		).toBeInTheDocument();
		expect(screen.queryByRole("alert")).toBeNull();
	});

	it("uses ISP-agnostic superadmin copy on non-F670L models for unsupportedPrivilege", () => {
		const info = makeRouterInfo({ model: "F6600P" }, { portForwarding: true });
		useRouterStore.setState({
			connection: { status: "connected", info },
			dashboard: makeDashboard(info),
			portForwardingStatus: "unsupported",
		});

		render(<PortForwardingPanel />);

		expect(
			screen.getByRole("heading", { name: /Superadmin account required/i }),
		).toBeInTheDocument();
		expect(screen.getByText(/a superadmin router account/i)).toBeInTheDocument();
		expect(screen.queryByText(/adminpldt/i)).toBeNull();
	});
});
