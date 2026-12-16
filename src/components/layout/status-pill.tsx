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
		? "bg-band-24g"
		: isRefreshing
			? "bg-band-24g motion-safe:animate-pulse"
			: "bg-primary";

	const statusLabel = hasError ? "Sync issue" : isRefreshing ? "Syncing" : "Connected";

	return (
		<div
			role="status"
			aria-live="polite"
			className={cn(
				"inline-flex max-w-full min-w-0 items-center gap-2 rounded-full border border-border bg-card px-2.5 py-1 text-xs",
				className,
			)}
		>
			<span className={cn("size-2 shrink-0 rounded-full", dotClass)} aria-hidden="true" />
			<span className="shrink-0 font-medium text-foreground">{statusLabel}</span>
			{host ? (
				<>
					<span className="shrink-0 text-muted-foreground" aria-hidden="true">
						·
					</span>
					<span
						title={host}
						className="min-w-0 truncate font-mono text-muted-foreground tabular-nums"
					>
						{host}
					</span>
				</>
			) : null}
		</div>
	);
}
