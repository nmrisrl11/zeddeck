import { memo, useEffect, useId, useState } from "react";
import { RefreshCwIcon } from "lucide-react";

import { StatusPill } from "@/components/layout/status-pill";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { APP_CONFIG } from "@/config/app";
import { formatLastSynced } from "@/lib/formatters";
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
		const intervalId = window.setInterval(() => {
			setNowMs(Date.now());
		}, 10_000);
		return () => {
			window.clearInterval(intervalId);
		};
	}, [lastSyncedAt]);

	const label =
		lastSyncedAt !== null
			? `Updated ${formatLastSynced(lastSyncedAt, nowMs)}`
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
	const hasRefreshError = useRouterStore((state) => state.refreshError !== null);
	const autoRefresh = useRouterStore((state) => state.autoRefresh);
	const setAutoRefresh = useRouterStore((state) => state.setAutoRefresh);
	const refreshDashboard = useRouterStore((state) => state.refreshDashboard);
	const lastSyncedAt = useRouterStore((state) => state.dashboard?.status.lastSyncedAt ?? null);
	const gatewayUrl = useRouterStore((state) => {
		if (state.dashboard?.info.gatewayUrl) {
			return state.dashboard.info.gatewayUrl;
		}
		if (state.connection.status === "connected") {
			return state.connection.info.gatewayUrl;
		}
		return "";
	});

	return (
		<div className="rounded-lg border border-sidebar-border bg-card/60 p-2.5">
			<div className="space-y-1">
				<StatusPill
					gatewayUrl={gatewayUrl}
					isRefreshing={isRefreshing}
					hasError={hasRefreshError}
				/>
				<LastSyncedText lastSyncedAt={lastSyncedAt} isRefreshing={isRefreshing} />
			</div>

			<div className="mt-2.5 flex items-center justify-between gap-2 border-t border-sidebar-border pt-2">
				<Tooltip>
					<TooltipTrigger asChild>
						<div className="flex items-center gap-1.5">
							<Switch
								id={autoRefreshId}
								size="sm"
								checked={autoRefresh}
								onCheckedChange={setAutoRefresh}
								aria-label="Toggle automatic refresh"
							/>
							<Label
								htmlFor={autoRefreshId}
								className="cursor-pointer text-xs font-medium text-muted-foreground select-none"
							>
								Auto
							</Label>
						</div>
					</TooltipTrigger>
					<TooltipContent side="top" align="start" sideOffset={6}>
						Automatically refresh router data every {APP_CONFIG.desktop.autoRefreshSeconds} seconds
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
					className="h-7"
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
