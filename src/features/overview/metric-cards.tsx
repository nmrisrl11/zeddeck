import { ArrowUpRightIcon, CableIcon, LaptopIcon, WifiIcon, type LucideIcon } from "lucide-react";

import { DEVICE_INTERFACE_META } from "@/lib/device-display";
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
	readonly hint: string;
	readonly value: string;
	readonly icon: LucideIcon;
	readonly accentClass: string;
}

export function MetricCards({ status, onSelectBand }: MetricCardsProps) {
	const items: readonly MetricCardItem[] = [
		{
			band: "all",
			label: "Total Connected",
			hint: "All active clients",
			value: status ? formatCount(status.totalDevices) : "—",
			icon: LaptopIcon,
			accentClass: "text-foreground",
		},
		{
			band: "wifi_5g",
			label: "5 GHz Clients",
			hint: DEVICE_INTERFACE_META.wifi_5g.longLabel,
			value: status ? formatCount(status.wifi5gCount) : "—",
			icon: WifiIcon,
			accentClass: DEVICE_INTERFACE_META.wifi_5g.textClass,
		},
		{
			band: "wifi_24g",
			label: "2.4 GHz Clients",
			hint: DEVICE_INTERFACE_META.wifi_24g.longLabel,
			value: status ? formatCount(status.wifi24gCount) : "—",
			icon: WifiIcon,
			accentClass: DEVICE_INTERFACE_META.wifi_24g.textClass,
		},
		{
			band: "lan",
			label: "Wired LAN",
			hint: DEVICE_INTERFACE_META.lan.longLabel,
			value: status ? formatCount(status.lanCount) : "—",
			icon: CableIcon,
			accentClass: DEVICE_INTERFACE_META.lan.textClass,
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
							"group flex h-full min-w-0 flex-col justify-between gap-3 rounded-xl border border-border bg-card p-4 text-left transition-[color,background-color,border-color,transform] duration-150 ease-out",
							"hover:border-white/15 hover:bg-muted/35 active:scale-[0.985] motion-reduce:active:scale-100",
							"focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
						)}
					>
						<div className="flex w-full items-center justify-between gap-2">
							<span className="truncate text-xs font-medium text-muted-foreground">
								{item.label}
							</span>
							<Icon className={cn("size-4 shrink-0", item.accentClass)} aria-hidden="true" />
						</div>

						<p className="font-mono text-2xl font-semibold tracking-tight text-foreground tabular-nums">
							{item.value}
						</p>

						<div className="flex w-full items-center justify-between gap-2 text-xs text-muted-foreground">
							<span className="truncate">{item.hint}</span>
							<ArrowUpRightIcon
								className="size-3.5 shrink-0 text-muted-foreground transition-[color,transform] duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-foreground motion-reduce:group-hover:translate-x-0 motion-reduce:group-hover:translate-y-0"
								aria-hidden="true"
							/>
						</div>
					</button>
				);
			})}
		</section>
	);
}
