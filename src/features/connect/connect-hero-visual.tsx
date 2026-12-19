import { MonitorIcon, RouterIcon } from "lucide-react";

import { APP_CONFIG } from "@/config/app";

const TELEMETRY_CHIPS = ["HTTP/S · LAN", "RFC1918", "Keychain", "0 Cloud"] as const;

export interface ConnectHeroVisualProps {
	gatewayHost?: string;
}

export function ConnectHeroVisual({ gatewayHost }: ConnectHeroVisualProps) {
	const displayGateway = gatewayHost?.trim() || APP_CONFIG.defaults.gatewayHost;

	return (
		<div
			aria-hidden="true"
			className="overflow-hidden rounded-xl border border-border bg-card/85 p-3.5 shadow-2xs lg:p-4"
		>
			<div className="flex items-center justify-between gap-2 border-b border-border pb-2.5 font-mono text-[10px] tracking-wider text-muted-foreground uppercase">
				<span className="flex items-center gap-1.5">
					<span className="size-1.5 shrink-0 rounded-full bg-status-online" />
					<span>Local Link · Direct</span>
				</span>
				<span className="shrink-0">{APP_CONFIG.compatibility.supportedFamily}</span>
			</div>

			<div className="flex items-center justify-between gap-3 py-4">
				<div className="flex w-20 shrink-0 flex-col items-center gap-1.5 text-center">
					<div className="flex size-9 items-center justify-center rounded-lg border border-border bg-muted/70 text-foreground">
						<MonitorIcon className="size-4" />
					</div>
					<div className="space-y-0.5">
						<p className="text-[11px] leading-tight font-medium text-foreground">This PC</p>
						<p className="font-mono text-[10px] leading-tight text-muted-foreground">Rust Core</p>
					</div>
				</div>

				<div className="flex min-w-0 flex-1 flex-col items-center gap-1.5 px-1">
					<span className="font-mono text-[10px] tracking-wider text-muted-foreground uppercase">
						HTTP/S
					</span>

					<div className="relative flex w-full items-center">
						<span className="size-1.5 shrink-0 rounded-full border border-border bg-card" />
						<div className="relative h-px flex-1 overflow-hidden bg-border">
							<span className="zeddeck-bus-pulse absolute inset-y-0 left-0 w-10 rounded-full bg-linear-to-r from-transparent via-status-online to-transparent" />
						</div>
						<span className="size-1.5 shrink-0 rounded-full border border-border bg-card" />
					</div>

					<span className="font-mono text-[10px] text-muted-foreground">Direct · No Proxy</span>
				</div>

				<div className="flex w-22 shrink-0 flex-col items-center gap-1.5 text-center">
					<div className="flex size-9 items-center justify-center rounded-lg border border-border bg-muted/70 text-foreground">
						<RouterIcon className="size-4" />
					</div>
					<div className="w-full space-y-0.5">
						<p className="text-[11px] leading-tight font-medium text-foreground">Gateway</p>
						<p className="truncate font-mono text-[10px] leading-tight text-muted-foreground tabular-nums">
							{displayGateway}
						</p>
					</div>
				</div>
			</div>

			<div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-border pt-2.5">
				{TELEMETRY_CHIPS.map((chip) => (
					<span
						key={chip}
						className="rounded-md border border-border bg-muted/50 px-2 py-0.5 font-mono text-[10px] text-muted-foreground"
					>
						{chip}
					</span>
				))}
			</div>
		</div>
	);
}
