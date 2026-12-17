import { useId } from "react";
import { PlayIcon, RotateCcwIcon } from "lucide-react";

import { ThemeToggle } from "@/components/theme-toggle";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { navigateDemoTo, type ViewSubTabLabel } from "@/dev/actions/navigation";
import {
	applyConnectPreset,
	ensureDemoConnected,
	enterDemoSession,
	exitDemoSession,
	setDevAutoNavigate,
	useDevAutoNavigate,
} from "@/dev/actions/session-actions";
import {
	setDevForceNextMutationError,
	setDevMockLatency,
	setDevPassthroughNativeNotification,
	setDevPrivilegeMode,
	useDevIpcMock,
	type DevPrivilegeMode,
	type MockLatencyMs,
} from "@/dev/ipc/mock";
import type { ConnectErrorPresetId } from "@/dev/scenarios/session";
import { SimSection } from "@/dev/ui/sim-section";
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
	{ label: "Port Forwarding", view: "parental", subTab: "Port Forwarding" },
	{ label: "URL Filter", view: "parental", subTab: "URL Filter" },
	{ label: "Security", view: "parental", subTab: "Security" },
	{ label: "System → Logs", view: "system", subTab: "Logs" },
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
];

export function SimSessionTab({ onStopTicker }: SimSessionTabProps) {
	const mock = useDevIpcMock();
	const autoNavigate = useDevAutoNavigate();
	const activeView = useRouterStore((state) => state.activeView);
	const isConnected = useRouterStore((state) => state.connection.status === "connected");
	const setActiveView = useRouterStore((state) => state.setActiveView);
	const autoNavId = useId();
	const forceErrId = useId();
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
			useRouterStore.setState({ routerDiagnosticUnsupported: mode === "admin" });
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
					<label htmlFor={autoNavId} className="text-xs text-muted-foreground">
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

			<SimSection title="Quick View & Theme">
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
				<div className="flex items-center justify-between gap-2 pt-1">
					<span className="text-xs text-muted-foreground">Console Theme</span>
					<ThemeToggle variant="segmented" size="sm" />
				</div>
			</SimSection>

			<SimSection title="Mock IPC Controls">
				<div className="flex items-center justify-between gap-2">
					<span className="text-xs text-muted-foreground">IPC Latency</span>
					<div className="flex items-center gap-1">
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

				<div className="flex items-center justify-between gap-2 pt-1">
					<span className="text-xs text-muted-foreground">Account Privilege</span>
					<div className="flex items-center gap-1">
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

				<div className="flex items-center justify-between gap-2 pt-1">
					<label htmlFor={forceErrId} className="text-xs text-foreground">
						Force Next Mutation Error
					</label>
					<Switch
						id={forceErrId}
						size="sm"
						checked={mock.forceNextMutationError}
						onCheckedChange={setDevForceNextMutationError}
					/>
				</div>

				{mock.hasRealTauri ? (
					<div className="flex items-center justify-between gap-2 pt-1">
						<div className="flex items-center gap-1.5">
							<label htmlFor={passthroughId} className="text-xs text-foreground">
								Real OS Toast Passthrough
							</label>
							<Badge variant="outline" className="font-mono text-[10px]">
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
