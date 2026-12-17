import { useId } from "react";
import { PlayIcon, RotateCcwIcon } from "lucide-react";

import { ThemeToggle } from "@/components/theme-toggle";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import {
	setDevForceNextMutationError,
	setDevMockLatency,
	setDevPassthroughNativeNotification,
	useDevIpcMock,
	type MockLatencyMs,
} from "@/dev/dev-ipc-mock";
import type { ConnectErrorPresetId } from "@/dev/scenarios";
import {
	applyConnectPreset,
	ensureDemoConnected,
	enterDemoSession,
	exitSimulationAndRestoreReal,
	setDevAutoNavigate,
	useDevAutoNavigate,
} from "@/dev/sim-actions";
import { SimSection } from "@/dev/sim-section";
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

const LATENCIES: readonly MockLatencyMs[] = [0, 400, 1500];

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
		exitSimulationAndRestoreReal();
	}

	function handleConnectPreset(
		preset: "idle" | "singleProfile" | "multiProfile" | "connecting" | ConnectErrorPresetId,
	): void {
		onStopTicker();
		applyConnectPreset(preset);
	}

	return (
		<div className="space-y-3">
			<SimSection title="Simulation Session" hint={mock.active ? "Mock IPC ON" : "Real IPC"}>
				<div className="grid grid-cols-2 gap-1.5">
					<Button type="button" size="xs" onClick={enterDemoSession} className="justify-center">
						<PlayIcon className="size-3" aria-hidden="true" />
						<span>Enter Demo Session</span>
					</Button>
					<Button
						type="button"
						size="xs"
						variant="destructive-outline"
						onClick={handleExit}
						className="justify-center"
					>
						<RotateCcwIcon className="size-3" aria-hidden="true" />
						<span>Exit / Restore IPC</span>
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
							variant={isConnected && activeView === view.id ? "default" : "outline"}
							onClick={() => {
								ensureDemoConnected();
								setActiveView(view.id);
							}}
						>
							{view.label}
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
