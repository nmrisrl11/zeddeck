import { useId } from "react";
import { PlayIcon, RotateCcwIcon, SearchIcon } from "lucide-react";

import { ThemeToggle } from "@/components/theme-toggle";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { navigateDemoTo, type ViewSubTabLabel } from "@/dev/actions/navigation";
import { openDemoGlobalSearch } from "@/dev/actions/notification-actions";
import {
	applyConnectPreset,
	applyRouterPreset,
	ensureDemoConnected,
	enterDemoSession,
	exitDemoSession,
	setDevAutoNavigate,
	useDevAutoNavigate,
} from "@/dev/actions/session-actions";
import {
	setDevMockLatency,
	setDevPassthroughNativeNotification,
	setDevPrivilegeMode,
	useDevIpcMock,
	type DevPrivilegeMode,
	type DevRouterPresetId,
	type MockLatencyMs,
} from "@/dev/ipc/mock";
import {
	countEnabledCapabilities,
	DEV_ROUTER_PRESETS,
	type ConnectErrorPresetId,
} from "@/dev/scenarios/session";
import { SimSection } from "@/dev/ui/sim-section";
import { resolveRouterCapabilities } from "@/lib/router-capabilities";
import { useRouterStore, type NavView } from "@/stores/router-store";

export interface SimSessionTabProps {
	onStopTicker: () => void;
}

const VIEWS: readonly { id: NavView; label: string }[] = [
	{ id: "overview", label: "Overview" },
	{ id: "devices", label: "Devices" },
	{ id: "wifi", label: "Wi-Fi" },
	{ id: "parental", label: "Access Control" },
	{ id: "system", label: "System" },
];

const QUICK_SUBTABS: readonly {
	readonly label: string;
	readonly view: NavView;
	readonly subTab: ViewSubTabLabel;
}[] = [
	{ label: "Devices → DHCP", view: "devices", subTab: "DHCP" },
	{ label: "Wi-Fi → Radio", view: "wifi", subTab: "Radio & Advanced" },
	{ label: "Wi-Fi → Scan", view: "wifi", subTab: "Nearby Scan" },
	{ label: "Access → Schedules", view: "parental", subTab: "Schedules" },
	{ label: "Access → Port Fwd", view: "parental", subTab: "Port Forwarding" },
	{ label: "Access → URL Filter", view: "parental", subTab: "URL Filter" },
	{ label: "Access → Security", view: "parental", subTab: "Security" },
	{ label: "System → Diagnostics", view: "system", subTab: "Diagnostics" },
	{ label: "System → Logs", view: "system", subTab: "Logs" },
	{ label: "System → Updates", view: "system", subTab: "Updates & Backup" },
];

const LATENCIES: readonly MockLatencyMs[] = [0, 400, 1500];
const PRIVILEGE_MODES: readonly { id: DevPrivilegeMode; label: string }[] = [
	{ id: "adminpldt", label: "adminpldt" },
	{ id: "admin", label: "admin" },
];

const CONNECT_ERRORS: readonly { id: ConnectErrorPresetId; label: string }[] = [
	{ id: "invalidCredentials", label: "InvalidCredentials" },
	{ id: "sessionLocked", label: "SessionConflict" },
	{ id: "unreachable", label: "RouterUnreachable" },
	{ id: "invalidGateway", label: "InvalidGateway" },
	{ id: "keychainError", label: "KeychainError" },
	{ id: "unsupportedRouter", label: "UnsupportedRouter" },
];

const ROUTER_PRESET_IDS: readonly DevRouterPresetId[] = [
	"pldtF670l",
	"genericF6600p",
	"restrictedIsp",
];

export function SimSessionTab({ onStopTicker }: SimSessionTabProps) {
	const mock = useDevIpcMock();
	const autoNavigate = useDevAutoNavigate();
	const activeView = useRouterStore((state) => state.activeView);
	const isConnected = useRouterStore((state) => state.connection.status === "connected");
	const setActiveView = useRouterStore((state) => state.setActiveView);
	const autoNavId = useId();
	const passthroughId = useId();

	function handleExit(): void {
		onStopTicker();
		exitDemoSession();
	}

	function handleConnectPreset(
		preset: "idle" | "singleProfile" | "multiProfile" | "connecting" | ConnectErrorPresetId,
	): void {
		onStopTicker();
		applyConnectPreset(preset);
	}

	function handlePrivilegeMode(mode: DevPrivilegeMode): void {
		setDevPrivilegeMode(mode);
		if (mock.active && isConnected) {
			const caps = resolveRouterCapabilities(useRouterStore.getState().dashboard?.info);
			useRouterStore.setState({
				routerDiagnosticUnsupported: !caps.routerDiagnostics || mode === "admin",
			});
			const state = useRouterStore.getState();
			void state.refreshPortForwardingRules();
			void state.refreshPonOpticalInfo({ force: true });
			void state.refreshDhcpState({ force: true });
			void state.refreshSecurityState({ force: true });
			void state.refreshUrlFilterState({ force: true });
			void state.refreshDdnsConfig({ force: true });
			void state.refreshRouterLogs({ force: true });
		}
	}

	const activeRouterPreset = DEV_ROUTER_PRESETS[mock.routerPreset];
	const activeCaps = resolveRouterCapabilities(activeRouterPreset.info);
	const capSummary = countEnabledCapabilities(activeCaps);

	return (
		<div className="space-y-3">
			<SimSection title="Demo Sandbox Session" hint={mock.active ? "Demo Sandbox ON" : "Standby"}>
				<div className="grid grid-cols-2 gap-1.5">
					<Button
						type="button"
						size="xs"
						onClick={() => enterDemoSession()}
						className="justify-center"
					>
						<PlayIcon className="size-3" aria-hidden="true" />
						<span>Enter Demo Session</span>
					</Button>
					<Button
						type="button"
						size="xs"
						variant="destructive-outline"
						disabled={!mock.active}
						onClick={handleExit}
						className="justify-center"
					>
						<RotateCcwIcon className="size-3" aria-hidden="true" />
						<span>Exit Demo Session</span>
					</Button>
				</div>
				<div className="flex items-center justify-between gap-2 pt-1">
					<label htmlFor={autoNavId} className="min-w-0 text-xs text-muted-foreground">
						Auto-focus affected view
					</label>
					<Switch
						id={autoNavId}
						size="sm"
						checked={autoNavigate}
						onCheckedChange={setDevAutoNavigate}
					/>
				</div>
			</SimSection>

			<SimSection title="Router / ISP Profile" hint={activeRouterPreset.info.model}>
				<div className="flex flex-wrap gap-1.5">
					{ROUTER_PRESET_IDS.map((id) => {
						const preset = DEV_ROUTER_PRESETS[id];
						const isActive = mock.active && isConnected && mock.routerPreset === id;
						return (
							<Button
								key={id}
								type="button"
								size="xs"
								variant={isActive ? "default" : "outline"}
								onClick={() => applyRouterPreset(id)}
							>
								{preset.shortLabel}
							</Button>
						);
					})}
				</div>
				<p className="font-mono text-[10px] text-muted-foreground tabular-nums">
					{activeCaps.adapterId} · {activeRouterPreset.defaultLoginPath ?? "/"} ·{" "}
					{capSummary.enabled}/{capSummary.total} caps
				</p>
			</SimSection>

			<SimSection title="Connect Screen Presets">
				<div className="flex flex-wrap gap-1.5">
					<Button
						type="button"
						size="xs"
						variant="outline"
						onClick={() => handleConnectPreset("idle")}
					>
						Idle (0 profiles)
					</Button>
					<Button
						type="button"
						size="xs"
						variant="outline"
						onClick={() => handleConnectPreset("singleProfile")}
					>
						Single Profile
					</Button>
					<Button
						type="button"
						size="xs"
						variant="outline"
						onClick={() => handleConnectPreset("multiProfile")}
					>
						Multi-Router (3)
					</Button>
					<Button
						type="button"
						size="xs"
						variant="outline"
						onClick={() => handleConnectPreset("connecting")}
					>
						Connecting…
					</Button>
				</div>
				<div className="flex flex-wrap gap-1.5 pt-1">
					{CONNECT_ERRORS.map((err) => (
						<Button
							key={err.id}
							type="button"
							size="xs"
							variant="secondary"
							onClick={() => handleConnectPreset(err.id)}
							className="font-mono text-[11px]"
						>
							{err.label}
						</Button>
					))}
				</div>
			</SimSection>

			<SimSection title="Quick Navigation & Tools">
				<div className="flex flex-wrap gap-1.5">
					{VIEWS.map((view) => (
						<Button
							key={view.id}
							type="button"
							size="xs"
							variant={mock.active && isConnected && activeView === view.id ? "default" : "outline"}
							onClick={() => {
								if (ensureDemoConnected()) {
									setActiveView(view.id);
								}
							}}
						>
							{view.label}
						</Button>
					))}
				</div>
				<div className="flex flex-wrap gap-1.5 pt-1">
					{QUICK_SUBTABS.map((item) => (
						<Button
							key={item.label}
							type="button"
							size="xs"
							variant="secondary"
							onClick={() => {
								if (ensureDemoConnected()) {
									navigateDemoTo(item.view, item.subTab);
								}
							}}
						>
							{item.label}
						</Button>
					))}
				</div>
				<div className="flex flex-wrap items-center justify-between gap-2 pt-1">
					<Button type="button" size="xs" variant="outline" onClick={() => openDemoGlobalSearch()}>
						<SearchIcon className="size-3" aria-hidden="true" />
						<span>Open Global Search</span>
					</Button>
					<ThemeToggle variant="segmented" size="sm" />
				</div>
			</SimSection>

			<SimSection title="Mock IPC Controls">
				<div className="flex flex-wrap items-center justify-between gap-2">
					<span className="text-xs text-muted-foreground">IPC Latency</span>
					<div className="flex flex-wrap items-center gap-1">
						{LATENCIES.map((ms) => (
							<Button
								key={ms}
								type="button"
								size="xs"
								variant={mock.latencyMs === ms ? "default" : "outline"}
								onClick={() => setDevMockLatency(ms)}
								className="font-mono text-[11px] tabular-nums"
							>
								{ms}ms
							</Button>
						))}
					</div>
				</div>

				<div className="flex flex-wrap items-center justify-between gap-2 pt-1">
					<span className="text-xs text-muted-foreground">Account Privilege</span>
					<div className="flex flex-wrap items-center gap-1">
						{PRIVILEGE_MODES.map((item) => (
							<Button
								key={item.id}
								type="button"
								size="xs"
								variant={mock.privilegeMode === item.id ? "default" : "outline"}
								onClick={() => handlePrivilegeMode(item.id)}
								className="font-mono text-[11px]"
							>
								{item.label}
							</Button>
						))}
					</div>
				</div>

				{mock.hasRealTauri ? (
					<div className="flex items-center justify-between gap-2 pt-1">
						<div className="flex min-w-0 items-center gap-1.5">
							<label htmlFor={passthroughId} className="truncate text-xs text-foreground">
								Real OS Toast Passthrough
							</label>
							<Badge variant="outline" className="shrink-0 font-mono text-[10px]">
								Tauri
							</Badge>
						</div>
						<Switch
							id={passthroughId}
							size="sm"
							checked={mock.passthroughNativeNotification}
							onCheckedChange={setDevPassthroughNativeNotification}
						/>
					</div>
				) : null}
			</SimSection>
		</div>
	);
}
