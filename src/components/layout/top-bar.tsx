import { memo, useEffect, useId, useState } from "react";
import { RefreshCwIcon } from "lucide-react";

import { StatusPill } from "@/components/layout/status-pill";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { formatLastSynced } from "@/lib/formatters";
import { cn } from "@/lib/utils";
import { type NavView, useRouterStore } from "@/stores/router-store";

const VIEW_TITLES: Readonly<Record<NavView, string>> = {
	overview: "Overview",
	devices: "Connected Devices",
	wifi: "Wi-Fi Networks",
	parental: "Access Control",
	system: "System",
};

const LastSyncedText = memo(function LastSyncedText({
	lastSyncedAt,
}: {
	lastSyncedAt: number | null;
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
		lastSyncedAt === null ? "Syncing…" : `Updated ${formatLastSynced(lastSyncedAt, nowMs)}`;

	return (
		<span
			className="font-mono text-xs whitespace-nowrap text-muted-foreground tabular-nums"
			aria-live="off"
		>
			{label}
		</span>
	);
});

export function TopBar() {
	const autoRefreshId = useId();
	const activeView = useRouterStore((state) => state.activeView);
	const isRefreshing = useRouterStore((state) => state.isRefreshing);
	const autoRefresh = useRouterStore((state) => state.autoRefresh);
	const setAutoRefresh = useRouterStore((state) => state.setAutoRefresh);
	const refreshDashboard = useRouterStore((state) => state.refreshDashboard);
	const hasRefreshError = useRouterStore((state) => state.refreshError !== null);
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
		<header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-border bg-background/95 px-6">
			<div className="flex min-w-0 items-center gap-3">
				<h1 className="shrink-0 truncate text-base font-semibold tracking-tight text-foreground">
					{VIEW_TITLES[activeView]}
				</h1>
				<StatusPill
					gatewayUrl={gatewayUrl}
					isRefreshing={isRefreshing}
					hasError={hasRefreshError}
				/>
			</div>

			<div className="flex shrink-0 items-center gap-2.5">
				<LastSyncedText lastSyncedAt={lastSyncedAt} />

				<Tooltip>
					<TooltipTrigger asChild>
						<div className="flex items-center gap-2 rounded-md border border-border bg-card px-2.5 py-1">
							<Switch
								id={autoRefreshId}
								size="sm"
								checked={autoRefresh}
								onCheckedChange={setAutoRefresh}
								aria-label="Toggle automatic refresh"
							/>
							<Label
								htmlFor={autoRefreshId}
								className="cursor-pointer text-xs font-medium text-muted-foreground"
							>
								Auto
							</Label>
						</div>
					</TooltipTrigger>
					<TooltipContent side="bottom" sideOffset={6}>
						Automatically refresh router data every 15 seconds
					</TooltipContent>
				</Tooltip>

				<Button
					type="button"
					variant="outline"
					size="sm"
					disabled={isRefreshing}
					onClick={() => {
						void refreshDashboard();
					}}
					className="transition-colors duration-150"
				>
					<RefreshCwIcon
						className={cn("size-3.5", isRefreshing && "animate-spin motion-reduce:animate-none")}
						aria-hidden="true"
					/>
					<span>Refresh</span>
				</Button>
			</div>
		</header>
	);
}
