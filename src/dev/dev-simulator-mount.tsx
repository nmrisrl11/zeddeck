import { Component, type ErrorInfo, type ReactNode, useCallback, useEffect, useState } from "react";
import { FlaskConicalIcon, RotateCcwIcon, WrenchIcon } from "lucide-react";

import {
	enterDemoSession,
	exitDemoSession,
	focusAffectedView,
} from "@/dev/actions/session-actions";
import { tickSyntheticTelemetry } from "@/dev/actions/telemetry-actions";
import { getDevIpcMockSnapshot, useDevIpcMock } from "@/dev/ipc/mock";
import { DevSimulatorDrawer } from "@/dev/ui/dev-simulator-drawer";
import { cn } from "@/lib/utils";
import { useRouterStore } from "@/stores/router-store";

function isAutomatedWebDriver(): boolean {
	return typeof navigator !== "undefined" && navigator.webdriver === true;
}

interface DevErrorBoundaryState {
	hasError: boolean;
}

class DevSimulatorErrorBoundary extends Component<{ children: ReactNode }, DevErrorBoundaryState> {
	state: DevErrorBoundaryState = { hasError: false };

	static getDerivedStateFromError(): DevErrorBoundaryState {
		return { hasError: true };
	}

	componentDidCatch(error: Error, info: ErrorInfo): void {
		console.error("[ZedDeck Dev Simulator] Isolated error caught:", error, info.componentStack);
	}

	render() {
		if (this.state.hasError) {
			return (
				<button
					type="button"
					onClick={() => this.setState({ hasError: false })}
					className="fixed top-3 right-46 z-50 inline-flex h-8 items-center gap-1.5 rounded-full border border-destructive/40 bg-card/95 px-2.5 font-mono text-[11px] font-medium text-destructive-text shadow-xs"
				>
					<RotateCcwIcon className="size-3 shrink-0" aria-hidden="true" />
					<span>DEV RESET</span>
				</button>
			);
		}
		return this.props.children;
	}
}

function DevSimulatorController() {
	const [open, setOpen] = useState(false);
	const [tickerEnabled, setTickerEnabled] = useState(false);
	const [tickerEventsEnabled, setTickerEventsEnabled] = useState(false);

	const mock = useDevIpcMock();
	const isDemoActive = mock.active;
	const hideFloatingPill = isAutomatedWebDriver();

	useEffect(() => {
		const handleKeyDown = (event: KeyboardEvent) => {
			if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === "d") {
				event.preventDefault();
				setOpen((prev) => !prev);
			}
		};
		window.addEventListener("keydown", handleKeyDown);
		return () => window.removeEventListener("keydown", handleKeyDown);
	}, []);

	useEffect(() => {
		if (!tickerEnabled) return;
		const state = useRouterStore.getState();
		if (
			!getDevIpcMockSnapshot().active ||
			state.connection.status !== "connected" ||
			state.dashboard === null
		) {
			if (!enterDemoSession()) return;
			focusAffectedView("overview");
		}
		const intervalId = window.setInterval(() => {
			tickSyntheticTelemetry(tickerEventsEnabled);
		}, 2_000);
		return () => window.clearInterval(intervalId);
	}, [tickerEnabled, tickerEventsEnabled]);

	const handleStopTicker = useCallback(() => {
		setTickerEnabled(false);
	}, []);

	const handleToggleTicker = useCallback((enabled: boolean) => {
		setTickerEnabled(enabled);
		if (enabled) {
			const state = useRouterStore.getState();
			if (
				!getDevIpcMockSnapshot().active ||
				state.connection.status !== "connected" ||
				state.dashboard === null
			) {
				if (!enterDemoSession()) return;
			}
			focusAffectedView("overview");
		}
	}, []);

	return (
		<>
			{!hideFloatingPill ? (
				<button
					type="button"
					onClick={() => setOpen((prev) => !prev)}
					aria-expanded={open}
					aria-label={
						isDemoActive
							? open
								? "Demo Session active — close Dev Simulator (Ctrl+Shift+D)"
								: "Demo Session active — open Dev Simulator (Ctrl+Shift+D)"
							: open
								? "Close Dev Simulator (Ctrl+Shift+D)"
								: "Open Dev Simulator (Ctrl+Shift+D)"
					}
					title={
						isDemoActive
							? "Demo Session (Sandbox) — Toggle Dev Simulator (Ctrl+Shift+D)"
							: "Toggle Dev Simulator (Ctrl+Shift+D)"
					}
					className={cn(
						"fixed top-3 right-46 z-50 inline-flex h-8 items-center gap-1.5 rounded-full border px-2.5 font-mono text-[11px] font-medium shadow-xs backdrop-blur-xs transition-[color,background-color,border-color,transform] duration-150 ease-out outline-none focus-visible:ring-2 focus-visible:ring-ring/60 active:scale-[0.97] motion-reduce:active:scale-100",
						isDemoActive
							? "border-status-warning/40 bg-status-warning/15 text-foreground hover:border-status-warning/60 hover:bg-status-warning/20"
							: open
								? "border-foreground/25 bg-accent text-foreground"
								: "border-border bg-card/95 text-muted-foreground hover:border-foreground/25 hover:bg-accent hover:text-foreground",
					)}
				>
					<span
						aria-hidden="true"
						className={cn(
							"size-1.5 rounded-full",
							isDemoActive ? "bg-status-warning" : "bg-muted-foreground/60",
						)}
					/>
					{isDemoActive ? (
						<FlaskConicalIcon className="size-3 shrink-0 text-status-warning" aria-hidden="true" />
					) : (
						<WrenchIcon className="size-3 shrink-0" aria-hidden="true" />
					)}
					<span>{isDemoActive ? "DEMO" : "DEV"}</span>
				</button>
			) : null}

			{open ? (
				<DevSimulatorDrawer
					tickerEnabled={tickerEnabled}
					tickerEventsEnabled={tickerEventsEnabled}
					onToggleTicker={handleToggleTicker}
					onToggleTickerEvents={setTickerEventsEnabled}
					onStopTicker={handleStopTicker}
					onClose={() => setOpen(false)}
				/>
			) : null}
		</>
	);
}

function DevSimulatorGate() {
	const mock = useDevIpcMock();
	const connectionStatus = useRouterStore((state) => state.connection.status);

	const isLiveSession =
		!mock.active && (connectionStatus === "connected" || connectionStatus === "connecting");

	useEffect(() => {
		return () => {
			if (getDevIpcMockSnapshot().active) {
				exitDemoSession();
			}
		};
	}, []);

	if (isLiveSession) {
		return null;
	}

	return <DevSimulatorController />;
}

export default function DevSimulatorMount() {
	return (
		<DevSimulatorErrorBoundary>
			<DevSimulatorGate />
		</DevSimulatorErrorBoundary>
	);
}
