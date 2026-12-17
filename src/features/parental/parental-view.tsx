import { useEffect } from "react";
import { ArrowLeftRightIcon, ClockIcon, WifiIcon } from "lucide-react";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ParentalLoadingCard } from "@/features/parental/scheduled-blocking/parental-dialog-parts";
import { PortForwardingPanel } from "@/features/parental/port-forwarding/port-forwarding-panel";
import { ScheduledBlockingPanel } from "@/features/parental/scheduled-blocking/scheduled-blocking-panel";
import { WlanMacFilterPanel } from "@/features/parental/mac-filter/wlan-mac-filter-panel";
import { formatCount } from "@/lib/formatters";
import { useRouterStore } from "@/stores/router-store";

export function ParentalView() {
	const dashboard = useRouterStore((state) => state.dashboard);
	const wlanRuleCount = useRouterStore((state) => state.wlanMacFilter?.rules.length ?? 0);
	const scheduledRuleCount = useRouterStore(
		(state) => state.dashboard?.parentalControls.length ?? 0,
	);
	const portForwardingCount = useRouterStore((state) => state.portForwardingRules.length);
	const portForwardingStatus = useRouterStore((state) => state.portForwardingStatus);
	const refreshPortForwardingRules = useRouterStore((state) => state.refreshPortForwardingRules);

	useEffect(() => {
		if (dashboard !== null && portForwardingStatus === "idle") {
			void refreshPortForwardingRules();
		}
	}, [dashboard, portForwardingStatus, refreshPortForwardingRules]);

	if (dashboard === null) {
		return <ParentalLoadingCard />;
	}

	return (
		<section aria-label="Access control" className="space-y-4">
			<Tabs defaultValue="wlan-mac" className="gap-4">
				<TabsList className="h-auto flex-wrap gap-1 rounded-xl p-1">
					<TabsTrigger value="wlan-mac" className="rounded-lg px-3 py-1.5 text-xs">
						<WifiIcon className="size-3.5 shrink-0" aria-hidden="true" />
						<span>Wi-Fi MAC Filter</span>
						<span className="ml-0.5 shrink-0 font-mono text-[11px] text-muted-foreground tabular-nums">
							{formatCount(wlanRuleCount)}
						</span>
					</TabsTrigger>
					<TabsTrigger value="scheduled" className="rounded-lg px-3 py-1.5 text-xs">
						<ClockIcon className="size-3.5 shrink-0" aria-hidden="true" />
						<span>Scheduled Blocking</span>
						<span className="ml-0.5 shrink-0 font-mono text-[11px] text-muted-foreground tabular-nums">
							{formatCount(scheduledRuleCount)}
						</span>
					</TabsTrigger>
					<TabsTrigger value="port-forwarding" className="rounded-lg px-3 py-1.5 text-xs">
						<ArrowLeftRightIcon className="size-3.5 shrink-0" aria-hidden="true" />
						<span>Port Forwarding</span>
						{portForwardingStatus === "ready" ? (
							<span className="ml-0.5 shrink-0 font-mono text-[11px] text-muted-foreground tabular-nums">
								{formatCount(portForwardingCount)}
							</span>
						) : null}
					</TabsTrigger>
				</TabsList>

				<TabsContent value="wlan-mac" className="mt-0">
					<WlanMacFilterPanel />
				</TabsContent>

				<TabsContent value="scheduled" className="mt-0">
					<ScheduledBlockingPanel />
				</TabsContent>

				<TabsContent value="port-forwarding" className="mt-0">
					<PortForwardingPanel />
				</TabsContent>
			</Tabs>
		</section>
	);
}
