import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
	SuperadminAccountPhrase,
	UnsupportedCapabilityAlert,
} from "@/components/unsupported-capability-alert";
import { TooltipProvider } from "@/components/ui/tooltip";
import { OverviewView } from "@/features/overview/overview-view";
import { PonOpticalCard } from "@/features/overview/pon-optical-card";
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
		serialNumber: "ZTEGC0009999",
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
			uptimeSeconds: 3_600,
			cpuUsagePercent: 18,
			memoryUsagePercent: 42,
			wifi24gCount: 1,
			wifi5gCount: 2,
			lanCount: 1,
			totalDevices: 4,
			lastSyncedAt: 1_700_000_000_000,
		},
		devices: [],
		wifi: [],
		parentalControls: [],
	};
}

describe("UnsupportedCapabilityAlert and Overview capability gating", () => {
	const originalRefreshPon = useRouterStore.getState().refreshPonOpticalInfo;

	afterEach(() => {
		vi.restoreAllMocks();
		useRouterStore.setState({
			connection: { status: "idle" },
			dashboard: null,
			ponOpticalInfo: null,
			ponOpticalStatus: "idle",
			ponOpticalError: null,
			refreshPonOpticalInfo: originalRefreshPon,
		});
	});

	it("renders UnsupportedCapabilityAlert with passive note role, adapter label, and custom copy", () => {
		const { rerender } = render(
			<UnsupportedCapabilityAlert
				feature="Fiber / PON Optical Signal"
				adapterLabel="ZTE Lua/XML (V9+)"
			/>,
		);

		const note = screen.getByRole("note");
		expect(note).toHaveTextContent(
			"Fiber / PON Optical Signal is not supported on this router model or ISP firmware.",
		);
		expect(note).toHaveTextContent("ZTE Lua/XML (V9+)");
		expect(screen.queryByRole("alert")).toBeNull();

		rerender(
			<UnsupportedCapabilityAlert
				feature="Router Reboot"
				description="Remote reboot is disabled by this ISP."
			/>,
		);
		expect(screen.getByRole("note")).toHaveTextContent("Remote reboot is disabled by this ISP.");
	});

	it("renders ISP-agnostic superadmin copy for non-F670L models and preserves F670L hint", () => {
		const { rerender } = render(<SuperadminAccountPhrase routerInfo={makeRouterInfo()} />);
		expect(screen.getByText(/a superadmin router account/i)).toBeInTheDocument();
		expect(screen.queryByText(/adminpldt/i)).toBeNull();

		rerender(<SuperadminAccountPhrase routerInfo={makeRouterInfo({ model: "ZTE F670L" })} />);
		expect(screen.getByText(/adminpldt/i)).toBeInTheDocument();
	});

	it("gates PON Optical and Router Power in OverviewView and skips refreshPonOpticalInfo when ponOptical is false", () => {
		const refreshPonSpy = vi.fn().mockResolvedValue(undefined);
		const info = makeRouterInfo(
			{ model: "F670L (ISP-Locked)" },
			{ ponOptical: false, reboot: false },
		);

		useRouterStore.setState({
			connection: { status: "connected", info },
			dashboard: makeDashboard(info),
			ponOpticalStatus: "idle",
			refreshPonOpticalInfo: refreshPonSpy,
		});

		render(
			<TooltipProvider>
				<OverviewView />
			</TooltipProvider>,
		);

		expect(refreshPonSpy).not.toHaveBeenCalled();
		expect(
			screen.getByText(
				/Fiber \/ PON Optical Signal is not supported on this router model or ISP firmware/i,
			),
		).toBeInTheDocument();
		expect(
			screen.getByText(/Router Reboot is not supported on this router model or ISP firmware/i),
		).toBeInTheDocument();
		expect(screen.queryByRole("button", { name: /Reboot Router/i })).toBeNull();
		expect(screen.queryByRole("alert")).toBeNull();
	});

	it("renders ISP-agnostic superadmin notice in PonOpticalCard for non-F670L routers", () => {
		render(
			<TooltipProvider>
				<PonOpticalCard
					info={null}
					status="unsupported"
					isRefreshing={false}
					error={null}
					onRefresh={vi.fn()}
					capabilitySupported={true}
					routerInfo={makeRouterInfo({ model: "F6600P" })}
				/>
			</TooltipProvider>,
		);

		expect(screen.getByText(/a superadmin router account/i)).toBeInTheDocument();
		expect(screen.queryByText(/adminpldt/i)).toBeNull();
	});
});
