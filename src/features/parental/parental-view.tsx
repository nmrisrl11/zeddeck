import { ClockIcon, WifiIcon } from "lucide-react";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ParentalLoadingCard } from "@/features/parental/parental-dialog-parts";
import { ScheduledBlockingPanel } from "@/features/parental/scheduled-blocking-panel";
import { WlanMacFilterPanel } from "@/features/parental/wlan-mac-filter-panel";
import { formatCount } from "@/lib/formatters";
import { useRouterStore } from "@/stores/router-store";

export function ParentalView() {
	const dashboard = useRouterStore((state) => state.dashboard);
	const wlanRuleCount = useRouterStore((state) => state.wlanMacFilter?.rules.length ?? 0);
	const scheduledRuleCount = useRouterStore(
		(state) => state.dashboard?.parentalControls.length ?? 0,
	);

	if (dashboard === null) {
		return <ParentalLoadingCard />;
	}

	return (
		<section aria-label="Access control" className="space-y-4">
			<Tabs defaultValue="wlan-mac" className="gap-4">
				<TabsList className="h-auto flex-wrap gap-1 rounded-xl border border-border bg-card p-1">
					<TabsTrigger
						value="wlan-mac"
						className="rounded-lg px-3 py-1.5 text-xs font-medium transition-colors duration-150 data-[state=active]:border-white/10 data-[state=active]:bg-muted data-[state=active]:text-foreground data-[state=active]:shadow-none"
					>
						<WifiIcon className="size-3.5 shrink-0" aria-hidden="true" />
						<span>Wi-Fi MAC Filter</span>
						<span className="shrink-0 rounded bg-background/70 px-1.5 py-px font-mono text-[11px] text-muted-foreground tabular-nums">
							{formatCount(wlanRuleCount)}
						</span>
					</TabsTrigger>
					<TabsTrigger
						value="scheduled"
						className="rounded-lg px-3 py-1.5 text-xs font-medium transition-colors duration-150 data-[state=active]:border-white/10 data-[state=active]:bg-muted data-[state=active]:text-foreground data-[state=active]:shadow-none"
					>
						<ClockIcon className="size-3.5 shrink-0" aria-hidden="true" />
						<span>Scheduled Blocking</span>
						<span className="shrink-0 rounded bg-background/70 px-1.5 py-px font-mono text-[11px] text-muted-foreground tabular-nums">
							{formatCount(scheduledRuleCount)}
						</span>
					</TabsTrigger>
				</TabsList>

				<TabsContent value="wlan-mac" className="mt-0">
					<WlanMacFilterPanel />
				</TabsContent>

				<TabsContent value="scheduled" className="mt-0">
					<ScheduledBlockingPanel />
				</TabsContent>
			</Tabs>
		</section>
	);
}
