import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { TooltipProvider } from "@/components/ui/tooltip";
import { DiagnosticsCard } from "@/features/system/diagnostics/diagnostics-card";
import { AdminPasswordCard } from "@/features/system/general/admin-password-card";
import { PowerActionsCard } from "@/features/system/general/power-actions-card";
import { RouterHardwareCard } from "@/features/system/general/router-hardware-card";
import { SessionCredentialsCard } from "@/features/system/general/session-credentials-card";
import { RouterLogsPanel } from "@/features/system/logs/router-logs-panel";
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
		serialNumber: "ZTEGC0004444",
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
			uptimeSeconds: 7_200,
			cpuUsagePercent: 20,
			memoryUsagePercent: 40,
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

describe("System capability gating, adapter metadata, and profile loginPath", () => {
	const originalRefreshLogs = useRouterStore.getState().refreshRouterLogs;
	const originalSaveProfile = useRouterStore.getState().saveRouterProfile;

	afterEach(() => {
		vi.restoreAllMocks();
		useRouterStore.setState({
			connection: { status: "idle" },
			dashboard: null,
			savedProfiles: { activeProfileId: null, profiles: [] },
			savedProfilesLoaded: true,
			routerLogs: null,
			routerLogsStatus: "idle",
			routerLogsError: null,
			routerDiagnosticError: null,
			routerDiagnosticUnsupported: false,
			refreshRouterLogs: originalRefreshLogs,
			saveRouterProfile: originalSaveProfile,
		});
	});

	it("displays detected adapter label and ISP-agnostic model label in RouterHardwareCard", () => {
		const info = makeRouterInfo({ model: "F6600P" }, { adapterLabel: "ZTE Lua/XML (V9+)" });

		render(
			<TooltipProvider>
				<RouterHardwareCard info={info} status={null} />
			</TooltipProvider>,
		);

		expect(screen.getByText("Adapter")).toBeInTheDocument();
		expect(screen.getByText("ZTE Lua/XML (V9+)")).toBeInTheDocument();
		expect(screen.getByText("F6600P")).toBeInTheDocument();
	});

	it("shows loginPath badge on saved profiles and validates/submits normalized loginPath in ProfileNameDialog", async () => {
		const saveProfileSpy = vi.fn().mockResolvedValue(null);
		const info = makeRouterInfo();

		useRouterStore.setState({
			connection: { status: "connected", info },
			dashboard: makeDashboard(info),
			savedProfilesLoaded: true,
			savedProfiles: {
				activeProfileId: "p-1",
				profiles: [
					{
						id: "p-1",
						name: "Office ONT",
						gatewayUrl: "https://192.168.1.1",
						username: "telecomadmin",
						hasSavedPassword: true,
						lastConnectedAt: 1_700_000_000_000,
						loginPath: "/fh",
						adapterId: "zte_lua_v9",
					},
				],
			},
			saveRouterProfile: saveProfileSpy,
		});

		render(
			<SessionCredentialsCard
				gatewayUrl="https://192.168.1.1"
				savedProfile={{
					gatewayUrl: "https://192.168.1.1",
					username: "telecomadmin",
					hasSavedPassword: true,
					loginPath: "/fh",
					adapterId: "zte_lua_v9",
				}}
				onForgetSavedProfile={vi.fn().mockResolvedValue(true)}
				onDisconnect={vi.fn().mockResolvedValue(undefined)}
			/>,
		);

		expect(screen.getByText("/fh")).toBeInTheDocument();

		fireEvent.click(screen.getByRole("button", { name: /Rename/i }));
		const loginPathInput = screen.getByLabelText(/Login Portal Path/i);
		expect(loginPathInput).toHaveValue("/fh");

		// Rejects invalid path (missing leading slash)
		fireEvent.change(loginPathInput, { target: { value: "invalid-path" } });
		fireEvent.click(screen.getByRole("button", { name: /Save Profile/i }));
		expect(screen.getByRole("alert")).toHaveTextContent(/must start with '\/'/i);
		expect(saveProfileSpy).not.toHaveBeenCalled();

		// Accepts valid path and trims trailing slash
		fireEvent.change(loginPathInput, { target: { value: "/PLDTadminLogin/" } });
		fireEvent.click(screen.getByRole("button", { name: /Save Profile/i }));

		await waitFor(() => {
			expect(saveProfileSpy).toHaveBeenCalledWith(
				expect.objectContaining({
					id: "p-1",
					name: "Office ONT",
					loginPath: "/PLDTadminLogin",
					adapterId: "zte_lua_v9",
				}),
			);
		});
	});

	it("gates AdminPasswordCard and PowerActionsCard when capabilities are false", () => {
		const info = makeRouterInfo({}, { adminPasswordChange: false, reboot: false });
		useRouterStore.setState({
			connection: { status: "connected", info },
			dashboard: makeDashboard(info),
		});

		render(
			<>
				<AdminPasswordCard hasSavedPassword={false} />
				<PowerActionsCard gatewayHost="192.168.1.1" />
			</>,
		);

		expect(
			screen.getByText(
				/Admin Password Change is not supported on this router model or ISP firmware/i,
			),
		).toBeInTheDocument();
		expect(
			screen.getByText(/Router Reboot is not supported on this router model or ISP firmware/i),
		).toBeInTheDocument();
		expect(screen.queryByRole("button", { name: /Update Admin Password/i })).toBeNull();
		expect(screen.queryByRole("button", { name: /Reboot Router/i })).toBeNull();
	});

	it("uses dynamic router model label in DiagnosticsCard and gates Router probe source with routerDiagnostics", () => {
		const info = makeRouterInfo({ model: "F6600P" }, { routerDiagnostics: false });
		useRouterStore.setState({
			connection: { status: "connected", info },
			dashboard: makeDashboard(info),
		});

		render(<DiagnosticsCard gatewayUrl="https://192.168.1.1" />);

		const routerSourceButton = screen.getByRole("button", { name: "Router (F6600P)" });
		expect(routerSourceButton).toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "Router (F670L)" })).toBeNull();

		fireEvent.click(routerSourceButton);
		expect(
			screen.getByText(/Router Diagnostics is not supported on this router model or ISP firmware/i),
		).toBeInTheDocument();
		expect(screen.queryByRole("button", { name: /Run on Router/i })).toBeNull();
		expect(screen.queryByRole("alert")).toBeNull();
	});

	it("gates RouterLogsPanel when routerLogs is false and skips refreshRouterLogs", () => {
		const refreshLogsSpy = vi.fn().mockResolvedValue(undefined);
		const info = makeRouterInfo({}, { routerLogs: false });
		useRouterStore.setState({
			connection: { status: "connected", info },
			dashboard: makeDashboard(info),
			routerLogsStatus: "idle",
			refreshRouterLogs: refreshLogsSpy,
		});

		render(<RouterLogsPanel />);

		expect(refreshLogsSpy).not.toHaveBeenCalled();
		expect(
			screen.getByText(/Router System Logs is not supported on this router model or ISP firmware/i),
		).toBeInTheDocument();
		expect(screen.getByRole("button", { name: /Refresh router system logs/i })).toBeDisabled();
		expect(screen.queryByRole("alert")).toBeNull();
	});
});
