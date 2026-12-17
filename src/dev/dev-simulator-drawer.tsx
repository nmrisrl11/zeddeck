import { useEffect, useState } from "react";
import {
	ActivityIcon,
	BellIcon,
	CpuIcon,
	SlidersHorizontalIcon,
	WrenchIcon,
	XIcon,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useDevIpcMock } from "@/dev/dev-ipc-mock";
import { SimAlertsTab } from "@/dev/sim-alerts-tab";
import { SimSessionTab } from "@/dev/sim-session-tab";
import { SimSystemTab } from "@/dev/sim-system-tab";
import { SimTelemetryTab } from "@/dev/sim-telemetry-tab";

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

	return (
		<aside
			aria-label="ZedDeck Dev Simulator"
			className="fixed top-14 right-3 z-50 flex h-[min(640px,calc(100dvh-6.25rem))] w-105 max-w-[calc(100vw-1.5rem)] flex-col overflow-hidden rounded-xl border border-border bg-popover text-popover-foreground shadow-lg"
		>
			<header className="flex shrink-0 items-center justify-between gap-2 border-b border-border bg-card px-3.5 py-2.5">
				<div className="flex min-w-0 items-center gap-2">
					<WrenchIcon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
					<span className="truncate text-xs font-semibold tracking-tight text-foreground">
						Dev Simulator
					</span>
					<Badge variant={mock.active ? "status" : "outline"} className="font-mono text-[10px]">
						{mock.active ? "SIM" : "LIVE"}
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
					<div className="p-3.5">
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

			<footer className="flex shrink-0 items-center justify-between border-t border-border bg-card/70 px-3.5 py-1.5 font-mono text-[10px] text-muted-foreground">
				<span>DEV-ONLY · stripped from dist/</span>
				<span>Ctrl+Shift+D</span>
			</footer>
		</aside>
	);
}
