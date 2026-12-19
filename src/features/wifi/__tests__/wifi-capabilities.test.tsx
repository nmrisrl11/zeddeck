import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { TooltipProvider } from "@/components/ui/tooltip";
import { WifiAdvancedControls } from "@/features/wifi/advanced/wifi-advanced-controls";
import { WifiNetworksTab } from "@/features/wifi/networks/wifi-networks-tab";
import { WifiScannerPanel } from "@/features/wifi/scanner/wifi-scanner-panel";
import { DEFAULT_ZTE_LUA_CAPABILITIES } from "@/lib/router-capabilities";
import { useRouterStore } from "@/stores/router-store";
import type { DashboardState, RouterCapabilities, RouterInfo, WifiNetwork } from "@/types/router";

const SAMPLE_WIFI: WifiNetwork = {
	id: "IGD.LD1.WLAN1",
	pskId: "IGD.LD1.WLAN1.PSK1",
	alias: "SSID1",
	band: "2.4G",
	ssid: "HomeNet_24G",
	enabled: true,
	securityMode: "WPA2-PSK",
	password: "strongpassword123",
	hidden: false,
};

function makeRouterInfo(capOverrides: Partial<RouterCapabilities> = {}): RouterInfo {
	return {
		model: "F6600P",
		gatewayUrl: "https://192.168.1.1",
		firmwareVersion: "V9.0.10",
		hardwareVersion: "V9.0",
		serialNumber: "ZTEGC0002222",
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
			cpuUsagePercent: 12,
			memoryUsagePercent: 35,
			wifi24gCount: 1,
			wifi5gCount: 0,
			lanCount: 0,
			totalDevices: 1,
			lastSyncedAt: 1_700_000_000_000,
		},
		devices: [],
		wifi: [SAMPLE_WIFI],
		parentalControls: [],
	};
}

describe("Wi-Fi capability gating", () => {
	const originalRefreshWifiAdvanced = useRouterStore.getState().refreshWifiAdvanced;
	const originalRefreshWifiRf = useRouterStore.getState().refreshWifiRfConfigs;

	afterEach(() => {
		vi.restoreAllMocks();
		useRouterStore.setState({
			connection: { status: "idle" },
			dashboard: null,
			wifiAdvanced: null,
			wifiAdvancedLoading: false,
			wifiRfConfigs: [],
			wifiRfStatus: "idle",
			wifiRfError: null,
			nearbyNetworks: [],
			nearbyScanBand: null,
			isScanningNearby: false,
			nearbyScanError: null,
			refreshWifiAdvanced: originalRefreshWifiAdvanced,
			refreshWifiRfConfigs: originalRefreshWifiRf,
		});
	});

	it("renders Wi-Fi networks read-only with UnsupportedCapabilityAlert when wifiNetworks is false", () => {
		const info = makeRouterInfo({ wifiNetworks: false });
		useRouterStore.setState({
			connection: { status: "connected", info },
			dashboard: makeDashboard(info),
		});

		render(
			<TooltipProvider>
				<WifiNetworksTab />
			</TooltipProvider>,
		);

		expect(
			screen.getByText(
				/Wi-Fi Network Configuration is not supported on this router model or ISP firmware/i,
			),
		).toBeInTheDocument();
		expect(screen.getByLabelText("SSID Name")).toBeDisabled();
		expect(screen.getByRole("button", { name: /Save Changes/i })).toBeDisabled();
		expect(screen.getByText("Read-only on this firmware")).toBeInTheDocument();
	});

	it("gates Radio/Advanced and Manual RF independently without firing blocked fetches", () => {
		const refreshAdvancedSpy = vi.fn().mockResolvedValue(null);
		const refreshRfSpy = vi.fn().mockResolvedValue(undefined);
		const info = makeRouterInfo({
			wifiRadioAdvanced: false,
			wifiManualRf: false,
		});

		useRouterStore.setState({
			connection: { status: "connected", info },
			dashboard: makeDashboard(info),
			wifiRfStatus: "idle",
			refreshWifiAdvanced: refreshAdvancedSpy,
			refreshWifiRfConfigs: refreshRfSpy,
		});

		render(<WifiAdvancedControls />);

		expect(refreshAdvancedSpy).not.toHaveBeenCalled();
		expect(refreshRfSpy).not.toHaveBeenCalled();
		expect(
			screen.getByText(
				/Wi-Fi Radio & Advanced Settings is not supported on this router model or ISP firmware/i,
			),
		).toBeInTheDocument();
		expect(
			screen.getByText(
				/Manual RF Channel, Width & TX Power is not supported on this router model or ISP firmware/i,
			),
		).toBeInTheDocument();
		expect(screen.queryByRole("alert")).toBeNull();
	});

	it("gates Nearby Wi-Fi Scanner when wifiNearbyScan is false or returns unsupportedFeature", () => {
		const info = makeRouterInfo({ wifiNearbyScan: false });
		useRouterStore.setState({
			connection: { status: "connected", info },
			dashboard: makeDashboard(info),
		});

		const { rerender } = render(<WifiScannerPanel />);

		expect(screen.getByRole("button", { name: /Scan 2\.4 GHz/i })).toBeDisabled();
		expect(screen.getByRole("button", { name: /Scan 5 GHz/i })).toBeDisabled();
		expect(
			screen.getByText(
				/Nearby Wi-Fi Scanner is not supported on this router model or ISP firmware/i,
			),
		).toBeInTheDocument();
		expect(screen.queryByRole("alert")).toBeNull();

		const fullInfo = makeRouterInfo({ wifiNearbyScan: true });
		useRouterStore.setState({
			connection: { status: "connected", info: fullInfo },
			dashboard: makeDashboard(fullInfo),
			nearbyScanError: {
				code: "unsupportedFeature",
				message: "RF survey is unavailable on this ISP build.",
			},
		});

		rerender(<WifiScannerPanel />);
		expect(screen.getByRole("note")).toHaveTextContent(
			"RF survey is unavailable on this ISP build.",
		);
		expect(screen.queryByRole("alert")).toBeNull();
	});
});
