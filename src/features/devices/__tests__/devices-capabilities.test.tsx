import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { TooltipProvider } from "@/components/ui/tooltip";
import { DevicesView } from "@/features/devices/devices-view";
import { DhcpPanel } from "@/features/devices/dhcp/dhcp-panel";
import { QuickBlockDialog } from "@/features/parental/quick-block/quick-block-dialog";
import { DEFAULT_ZTE_LUA_CAPABILITIES } from "@/lib/router-capabilities";
import { useRouterStore } from "@/stores/router-store";
import type {
	ConnectedDevice,
	DashboardState,
	RouterCapabilities,
	RouterInfo,
} from "@/types/router";

const SAMPLE_DEVICE: ConnectedDevice = {
	id: "dev-1",
	hostname: "workstation",
	ipAddress: "192.168.1.25",
	ipv6Address: null,
	macAddress: "AA:BB:CC:DD:EE:01",
	interface: "wifi_5g",
	ssidIndex: 5,
	ssidName: "HomeWiFi_5G",
	lanPort: null,
	active: true,
	signalStrength: -55,
	txRateMbps: 866,
	rxRateMbps: 780,
};

function makeRouterInfo(capOverrides: Partial<RouterCapabilities> = {}): RouterInfo {
	return {
		model: "F6600P",
		gatewayUrl: "https://192.168.1.1",
		firmwareVersion: "V9.0.10",
		hardwareVersion: "V9.0",
		serialNumber: "ZTEGC0001111",
		capabilities: {
			...DEFAULT_ZTE_LUA_CAPABILITIES,
			...capOverrides,
		},
	};
}

function makeDashboard(info: RouterInfo): DashboardState {
	return {
		info,
		status: {
			connected: true,
			uptimeSeconds: 1_200,
			cpuUsagePercent: 10,
			memoryUsagePercent: 30,
			wifi24gCount: 0,
			wifi5gCount: 1,
			lanCount: 0,
			totalDevices: 1,
			lastSyncedAt: 1_700_000_000_000,
		},
		devices: [SAMPLE_DEVICE],
		wifi: [],
		parentalControls: [],
	};
}

describe("Devices, DHCP, and Quick Block capability gating", () => {
	const originalRefreshDhcp = useRouterStore.getState().refreshDhcpState;

	afterEach(() => {
		vi.restoreAllMocks();
		useRouterStore.setState({
			connection: { status: "idle" },
			dashboard: null,
			devicesTab: "connected",
			dhcpState: null,
			dhcpStatus: "idle",
			dhcpError: null,
			inspectedDeviceMac: null,
			refreshDhcpState: originalRefreshDhcp,
		});
	});

	it("skips DHCP fetch, hides Reserve IP and Block buttons when capabilities are disabled", () => {
		const refreshDhcpSpy = vi.fn().mockResolvedValue(undefined);
		const info = makeRouterInfo({
			dhcpStaticLeases: false,
			wlanMacFilter: false,
			scheduledBlocking: false,
		});

		useRouterStore.setState({
			connection: { status: "connected", info },
			dashboard: makeDashboard(info),
			devicesTab: "connected",
			dhcpStatus: "idle",
			refreshDhcpState: refreshDhcpSpy,
		});

		render(
			<TooltipProvider>
				<DevicesView />
			</TooltipProvider>,
		);

		expect(refreshDhcpSpy).not.toHaveBeenCalled();
		expect(screen.queryByRole("button", { name: /^Block workstation/i })).toBeNull();

		fireEvent.click(screen.getByRole("button", { name: /Inspect workstation/i }));
		expect(screen.queryByRole("button", { name: /Reserve IP/i })).toBeNull();
		expect(screen.queryByRole("button", { name: /^Block$/i })).toBeNull();
	});

	it("renders UnsupportedCapabilityAlert in DhcpPanel when dhcpStaticLeases is false or returns unsupportedFeature", () => {
		const refreshDhcpSpy = vi.fn().mockResolvedValue(undefined);
		const info = makeRouterInfo({ dhcpStaticLeases: false });

		useRouterStore.setState({
			connection: { status: "connected", info },
			dashboard: makeDashboard(info),
			dhcpStatus: "idle",
			refreshDhcpState: refreshDhcpSpy,
		});

		const { rerender } = render(<DhcpPanel />);

		expect(refreshDhcpSpy).not.toHaveBeenCalled();
		expect(
			screen.getByText(
				/DHCP & Static Leases is not supported on this router model or ISP firmware/i,
			),
		).toBeInTheDocument();
		expect(screen.getByRole("button", { name: /Add Reservation/i })).toBeDisabled();
		expect(screen.queryByRole("alert")).toBeNull();

		// Runtime unsupportedFeature error also renders calm note instead of destructive alert
		const fullInfo = makeRouterInfo({ dhcpStaticLeases: true });
		useRouterStore.setState({
			connection: { status: "connected", info: fullInfo },
			dashboard: makeDashboard(fullInfo),
			dhcpStatus: "error",
			dhcpError: { code: "unsupportedFeature", message: "DHCP endpoint disabled by ISP." },
		});

		rerender(<DhcpPanel />);
		expect(screen.getByRole("note")).toHaveTextContent("DHCP endpoint disabled by ISP.");
		expect(screen.queryByRole("alert")).toBeNull();
	});

	it("gates QuickBlockDialog options independently by wlanMacFilter and scheduledBlocking", () => {
		render(
			<QuickBlockDialog
				target={{
					device: SAMPLE_DEVICE,
					nickname: "Workstation",
					existingParentalRule: undefined,
					existingWlanRules: [],
					activeWlanBanRules: [],
					mode: "block",
				}}
				wlanPolicies={[{ ssidId: "IGD.LD1.WLAN1", alias: "HomeWiFi", band: "5G", mode: "ban" }]}
				wifiNetworks={[]}
				canUseWlanMacFilter={false}
				canUseScheduledBlocking={true}
				adapterLabel="ZTE Lua/XML (V9+)"
				onOpenChange={vi.fn()}
				onSaveParentalRule={vi.fn().mockResolvedValue(null)}
				onSaveWlanRule={vi.fn().mockResolvedValue(null)}
				onDeleteWlanRule={vi.fn().mockResolvedValue(null)}
				onSetWlanPolicy={vi.fn().mockResolvedValue(null)}
			/>,
		);

		const radios = screen.getAllByRole("radio");
		expect(radios[0]).toBeDisabled();
		expect(radios[1]).toBeEnabled();
		expect(radios[1]).toHaveAttribute("aria-checked", "true");
	});
});
