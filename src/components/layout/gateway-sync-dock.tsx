import { memo, useEffect, useId, useState } from "react";
import { AlertCircleIcon, RefreshCwIcon } from "lucide-react";

import { StatusPill } from "@/components/layout/status-pill";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { formatLastSynced, getRouterErrorGuidance } from "@/lib/formatters";
import { cn } from "@/lib/utils";
import { useRouterStore } from "@/stores/router-store";

const LastSyncedText = memo(function LastSyncedText({
	lastSyncedAt,
	isRefreshing,
}: {
	lastSyncedAt: number | null;
	isRefreshing: boolean;
}) {
	const [nowMs, setNowMs] = useState(() => Date.now());

	useEffect(() => {
		if (lastSyncedAt === null) {
			return;
		}

		let timerId: number | null = null;

		const stopTimer = (): void => {
			if (timerId !== null) {
				window.clearInterval(timerId);
				timerId = null;
			}
		};

		const startTimer = (): void => {
			stopTimer();
			if (document.visibilityState !== "hidden") {
				timerId = window.setInterval(() => {
					setNowMs(Date.now());
				}, 10_000);
			}
		};

		const handleVisibilityChange = (): void => {
			if (document.visibilityState === "hidden") {
				stopTimer();
			} else {
				setNowMs(Date.now());
				startTimer();
			}
		};

		startTimer();
		document.addEventListener("visibilitychange", handleVisibilityChange);

		return () => {
			stopTimer();
			document.removeEventListener("visibilitychange", handleVisibilityChange);
		};
	}, [lastSyncedAt]);

	const label =
		lastSyncedAt !== null
			? `Updated ${formatLastSynced(lastSyncedAt, Math.max(nowMs, lastSyncedAt * 1000))}`
			: isRefreshing
				? "Initial sync…"
				: "Not synced yet";

	return (
		<p
			className="truncate pl-3.5 font-mono text-[11px] leading-tight text-muted-foreground tabular-nums"
			aria-live="off"
		>
			{label}
		</p>
	);
});

export function GatewaySyncDock() {
	const autoRefreshId = useId();
	const isRefreshing = useRouterStore((state) => state.isRefreshing);
	const refreshError = useRouterStore((state) => state.refreshError);
	const autoRefresh = useRouterStore((state) => state.autoRefresh);
	const pollingIntervalMs = useRouterStore((state) => state.pollingIntervalMs);
	const setAutoRefresh = useRouterStore((state) => state.setAutoRefresh);
	const refreshDashboard = useRouterStore((state) => state.refreshDashboard);
	const lastSyncedAt = useRouterStore((state) => state.dashboard?.status.lastSyncedAt ?? null);
	const intervalSeconds = Math.max(1, Math.round(pollingIntervalMs / 1000));
	const gatewayUrl = useRouterStore((state) => {
		if (state.dashboard?.info.gatewayUrl) {
			return state.dashboard.info.gatewayUrl;
		}
		if (state.connection.status === "connected") {
			return state.connection.info.gatewayUrl;
		}
		return "";
	});
	const errorGuidance = refreshError ? getRouterErrorGuidance(refreshError) : null;

	return (
		<div className="rounded-lg border border-sidebar-border bg-card/60 p-2.5">
			<div className="space-y-1">
				<StatusPill
					gatewayUrl={gatewayUrl}
					isRefreshing={isRefreshing}
					hasError={refreshError !== null}
				/>
				<LastSyncedText lastSyncedAt={lastSyncedAt} isRefreshing={isRefreshing} />

				{errorGuidance ? (
					<Tooltip>
						<TooltipTrigger asChild>
							<button
								type="button"
								disabled={isRefreshing}
								onClick={() => {
									void refreshDashboard({ force: true });
								}}
								aria-label={`${errorGuidance.title}. Retry router sync`}
								className="mt-1.5 flex w-full items-center gap-1.5 rounded-md border border-destructive/25 bg-destructive/10 px-2 py-1 text-left text-[11px] font-medium text-destructive-text transition-[color,background-color,border-color,transform] duration-150 ease-out outline-none hover:border-destructive/40 hover:bg-destructive/15 focus-visible:ring-2 focus-visible:ring-ring/60 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-60 motion-reduce:active:scale-100"
							>
								<AlertCircleIcon className="size-3 shrink-0" aria-hidden="true" />
								<span className="min-w-0 flex-1 truncate">{errorGuidance.title}</span>
								<span className="shrink-0 font-mono text-[10px]">Retry</span>
							</button>
						</TooltipTrigger>
						<TooltipContent side="right" align="center" sideOffset={8} className="max-w-64">
							<p className="font-medium">{errorGuidance.title}</p>
							<p className="mt-0.5 font-normal opacity-90">{errorGuidance.description}</p>
						</TooltipContent>
					</Tooltip>
				) : null}
			</div>

			<div className="mt-2.5 flex items-center justify-between gap-1.5 border-t border-sidebar-border pt-2">
				<Tooltip>
					<TooltipTrigger asChild>
						<div className="flex min-w-0 items-center gap-1.5">
							<Switch
								id={autoRefreshId}
								size="sm"
								checked={autoRefresh}
								onCheckedChange={setAutoRefresh}
								aria-label="Toggle automatic refresh"
							/>
							<Label
								htmlFor={autoRefreshId}
								className="cursor-pointer truncate text-[11px] font-medium whitespace-nowrap text-muted-foreground select-none"
							>
								<span>Auto</span>
								<span aria-hidden="true" className="mx-1 text-border">
									·
								</span>
								<span className="font-mono tabular-nums">{intervalSeconds}s</span>
							</Label>
						</div>
					</TooltipTrigger>
					<TooltipContent side="top" align="start" sideOffset={6}>
						Automatically refresh router data every {intervalSeconds} seconds
					</TooltipContent>
				</Tooltip>

				<Button
					type="button"
					variant="outline"
					size="xs"
					disabled={isRefreshing}
					onClick={() => {
						void refreshDashboard();
					}}
					className="h-7 shrink-0"
				>
					<RefreshCwIcon
						className={cn("size-3", isRefreshing && "animate-spin motion-reduce:animate-none")}
						aria-hidden="true"
					/>
					<span>Refresh</span>
				</Button>
			</div>
		</div>
	);
}
