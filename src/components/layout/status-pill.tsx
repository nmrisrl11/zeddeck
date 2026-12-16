import { formatGatewayHost } from "@/lib/formatters";
import { cn } from "@/lib/utils";

export interface StatusPillProps {
	gatewayUrl: string;
	isRefreshing: boolean;
	hasError: boolean;
	className?: string;
}

export function StatusPill({ gatewayUrl, isRefreshing, hasError, className }: StatusPillProps) {
	const host = formatGatewayHost(gatewayUrl);

	const dotClass = hasError
		? "bg-status-warning"
		: isRefreshing
			? "bg-status-warning motion-safe:animate-pulse"
			: "bg-status-online";

	const statusLabel = hasError ? "Sync issue" : isRefreshing ? "Syncing…" : "Connected";

	return (
		<div
			role="status"
			aria-live="polite"
			className={cn(
				"flex min-w-0 items-center justify-between gap-2 rounded-lg border border-sidebar-border bg-card/50 px-2.5 py-2 text-xs",
				className,
			)}
		>
			<span className="flex min-w-0 items-center gap-2">
				<span className={cn("size-1.5 shrink-0 rounded-full", dotClass)} aria-hidden="true" />
				<span
					title={host || undefined}
					className="min-w-0 truncate font-mono text-xs text-sidebar-foreground tabular-nums"
				>
					{host || "Gateway"}
				</span>
			</span>
			<span className="shrink-0 text-[11px] font-medium text-muted-foreground">{statusLabel}</span>
		</div>
	);
}
