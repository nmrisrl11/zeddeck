import { ArrowUpRightIcon, CableIcon, LaptopIcon, WifiIcon, type LucideIcon } from "lucide-react";

import { formatCount } from "@/lib/formatters";
import { cn } from "@/lib/utils";
import type { DeviceBandFilter } from "@/stores/router-store";
import type { RouterStatus } from "@/types/router";

export interface MetricCardsProps {
	status: RouterStatus | null;
	onSelectBand: (band: DeviceBandFilter) => void;
}

interface MetricCardItem {
	readonly band: DeviceBandFilter;
	readonly label: string;
	readonly value: string;
	readonly icon: LucideIcon;
}

export function MetricCards({ status, onSelectBand }: MetricCardsProps) {
	const items: readonly MetricCardItem[] = [
		{
			band: "all",
			label: "Total Connected",
			value: status ? formatCount(status.totalDevices) : "—",
			icon: LaptopIcon,
		},
		{
			band: "wifi_5g",
			label: "5 GHz Clients",
			value: status ? formatCount(status.wifi5gCount) : "—",
			icon: WifiIcon,
		},
		{
			band: "wifi_24g",
			label: "2.4 GHz Clients",
			value: status ? formatCount(status.wifi24gCount) : "—",
			icon: WifiIcon,
		},
		{
			band: "lan",
			label: "Wired LAN",
			value: status ? formatCount(status.lanCount) : "—",
			icon: CableIcon,
		},
	];

	return (
		<section aria-label="Connected client counts" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
			{items.map((item) => {
				const Icon = item.icon;
				return (
					<button
						key={item.band}
						type="button"
						onClick={() => onSelectBand(item.band)}
						className={cn(
							"group flex h-full min-w-0 flex-col justify-between gap-3.5 rounded-xl border border-border bg-card px-4 py-3.5 text-left transition-[color,background-color,border-color,transform] duration-150 ease-out",
							"hover:border-foreground/20 hover:bg-muted/40 active:scale-[0.985] motion-reduce:active:scale-100",
							"focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none",
						)}
					>
						<div className="flex w-full items-center justify-between gap-2">
							<span className="truncate text-xs font-medium text-muted-foreground">
								{item.label}
							</span>
							<Icon
								className="size-4 shrink-0 text-muted-foreground transition-colors duration-150 ease-out group-hover:text-foreground"
								aria-hidden="true"
							/>
						</div>

						<div className="flex w-full items-end justify-between gap-2">
							<p className="font-mono text-3xl leading-none font-semibold tracking-tight text-foreground tabular-nums">
								{item.value}
							</p>
							<ArrowUpRightIcon
								className="size-4 shrink-0 text-muted-foreground transition-[color,transform] duration-150 ease-out group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-foreground motion-reduce:group-hover:translate-x-0 motion-reduce:group-hover:translate-y-0"
								aria-hidden="true"
							/>
						</div>
					</button>
				);
			})}
		</section>
	);
}
