import { useEffect, useState } from "react";
import {
	ActivityIcon,
	BellIcon,
	CpuIcon,
	FlaskConicalIcon,
	RotateCcwIcon,
	SlidersHorizontalIcon,
	WrenchIcon,
	XIcon,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { exitDemoSession } from "@/dev/actions/session-actions";
import { useDevIpcMock } from "@/dev/ipc/mock";
import { SimAlertsTab } from "@/dev/ui/sim-alerts-tab";
import { SimSessionTab } from "@/dev/ui/sim-session-tab";
import { SimSystemTab } from "@/dev/ui/sim-system-tab";
import { SimTelemetryTab } from "@/dev/ui/sim-telemetry-tab";

export interface DevSimulatorDrawerProps {
	tickerEnabled: boolean;
	tickerEventsEnabled: boolean;
	onToggleTicker: (enabled: boolean) => void;
	onToggleTickerEvents: (enabled: boolean) => void;
	onStopTicker: () => void;
	onClose: () => void;
}

function readViewportSize(): { width: number; height: number } {
	if (typeof window === "undefined") {
		return { width: 0, height: 0 };
	}
	return { width: window.innerWidth, height: window.innerHeight };
}

export function DevSimulatorDrawer({
	tickerEnabled,
	tickerEventsEnabled,
	onToggleTicker,
	onToggleTickerEvents,
	onStopTicker,
	onClose,
}: DevSimulatorDrawerProps) {
	const mock = useDevIpcMock();
	const [viewport, setViewport] = useState(readViewportSize);

	useEffect(() => {
		const handleResize = () => setViewport(readViewportSize());
		window.addEventListener("resize", handleResize);
		return () => window.removeEventListener("resize", handleResize);
	}, []);

	function handleQuickExitDemo(): void {
		onStopTicker();
		exitDemoSession();
	}

	return (
		<aside
			aria-label="ZedDeck Dev Simulator"
			className="fixed right-4 bottom-22 z-50 flex h-[min(600px,calc(100dvh-9.5rem))] w-105 max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-xl border border-border bg-popover text-popover-foreground shadow-lg"
		>
			<header className="flex shrink-0 items-center justify-between gap-2 border-b border-border bg-card px-3.5 py-2.5">
				<div className="flex min-w-0 items-center gap-2">
					{mock.active ? (
						<FlaskConicalIcon
							className="size-3.5 shrink-0 text-status-warning"
							aria-hidden="true"
						/>
					) : (
						<WrenchIcon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
					)}
					<span className="truncate text-xs font-semibold tracking-tight text-foreground">
						Dev Simulator
					</span>
					<Badge variant={mock.active ? "warning" : "outline"} className="font-mono text-[10px]">
						{mock.active ? "DEMO" : "STANDBY"}
					</Badge>
				</div>
				<div className="flex shrink-0 items-center gap-1.5">
					<Badge
						variant="secondary"
						title="Current window viewport"
						className="font-mono text-[10px] tabular-nums"
					>
						{viewport.width} × {viewport.height}
					</Badge>
					<Button
						type="button"
						variant="ghost"
						size="icon-xs"
						aria-label="Close Dev Simulator"
						title="Close (Ctrl+Shift+D)"
						onClick={onClose}
					>
						<XIcon className="size-3.5" aria-hidden="true" />
					</Button>
				</div>
			</header>

			{mock.active ? (
				<div
					role="status"
					className="flex shrink-0 items-center justify-between gap-2 border-b border-status-warning/25 bg-status-warning/10 px-3.5 py-2"
				>
					<div className="min-w-0 flex-1">
						<p className="truncate text-xs font-semibold text-foreground">Demo Session — Sandbox</p>
						<p className="truncate text-[11px] text-muted-foreground">
							Mock IPC active · isolated from live local data
						</p>
					</div>
					<Button
						type="button"
						size="xs"
						variant="destructive-outline"
						onClick={handleQuickExitDemo}
						className="shrink-0"
					>
						<RotateCcwIcon className="size-3" aria-hidden="true" />
						<span>Exit Demo</span>
					</Button>
				</div>
			) : null}

			<Tabs defaultValue="session" className="flex min-h-0 flex-1 flex-col gap-0 overflow-hidden">
				<div className="shrink-0 border-b border-border bg-card/60 px-3 py-2">
					<TabsList className="grid h-8 w-full grid-cols-4 rounded-lg p-0.5">
						<TabsTrigger value="session" className="px-1.5 text-[11px]">
							<SlidersHorizontalIcon className="size-3" aria-hidden="true" />
							<span>Session</span>
						</TabsTrigger>
						<TabsTrigger value="alerts" className="px-1.5 text-[11px]">
							<BellIcon className="size-3" aria-hidden="true" />
							<span>Alerts</span>
						</TabsTrigger>
						<TabsTrigger value="telemetry" className="px-1.5 text-[11px]">
							<ActivityIcon className="size-3" aria-hidden="true" />
							<span>Telemetry</span>
						</TabsTrigger>
						<TabsTrigger value="system" className="px-1.5 text-[11px]">
							<CpuIcon className="size-3" aria-hidden="true" />
							<span>System</span>
						</TabsTrigger>
					</TabsList>
				</div>

				<ScrollArea className="min-h-0 flex-1 overflow-hidden">
					<div className="min-w-0 py-3.5 pr-4 pl-3.5">
						<TabsContent value="session" className="mt-0">
							<SimSessionTab onStopTicker={onStopTicker} />
						</TabsContent>
						<TabsContent value="alerts" className="mt-0">
							<SimAlertsTab />
						</TabsContent>
						<TabsContent value="telemetry" className="mt-0">
							<SimTelemetryTab
								tickerEnabled={tickerEnabled}
								tickerEventsEnabled={tickerEventsEnabled}
								onToggleTicker={onToggleTicker}
								onToggleTickerEvents={onToggleTickerEvents}
							/>
						</TabsContent>
						<TabsContent value="system" className="mt-0">
							<SimSystemTab />
						</TabsContent>
					</div>
				</ScrollArea>
			</Tabs>

			<footer className="flex shrink-0 items-center justify-between gap-2 border-t border-border bg-card/70 px-3.5 py-1.5 font-mono text-[10px] text-muted-foreground">
				<span className="min-w-0 truncate">DEV-ONLY · stripped from dist/</span>
				<span className="shrink-0">Ctrl+Shift+D</span>
			</footer>
		</aside>
	);
}
