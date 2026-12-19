import { useEffect } from "react";
import { ArrowLeftRightIcon, ClockIcon, Link2Icon, ShieldIcon, WifiIcon } from "lucide-react";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { WlanMacFilterPanel } from "@/features/parental/mac-filter/wlan-mac-filter-panel";
import { PortForwardingPanel } from "@/features/parental/port-forwarding/port-forwarding-panel";
import { ParentalLoadingCard } from "@/features/parental/scheduled-blocking/parental-dialog-parts";
import { ScheduledBlockingPanel } from "@/features/parental/scheduled-blocking/scheduled-blocking-panel";
import { SecurityUpnpPanel } from "@/features/parental/security-upnp/security-upnp-panel";
import { UrlFilterPanel } from "@/features/parental/url-filter/url-filter-panel";
import { formatCount } from "@/lib/formatters";
import { resolveRouterCapabilities } from "@/lib/router-capabilities";
import { type ParentalSubTab, useRouterStore } from "@/stores/router-store";

export function ParentalView() {
	const dashboard = useRouterStore((state) => state.dashboard);
	const routerInfo = useRouterStore((state) =>
		state.dashboard?.info
			? state.dashboard.info
			: state.connection.status === "connected"
				? state.connection.info
				: null,
	);
	const parentalTab = useRouterStore((state) => state.parentalTab);
	const setParentalTab = useRouterStore((state) => state.setParentalTab);
	const wlanRuleCount = useRouterStore((state) => state.wlanMacFilter?.rules.length ?? 0);
	const scheduledRuleCount = useRouterStore(
		(state) => state.dashboard?.parentalControls.length ?? 0,
	);
	const portForwardingCount = useRouterStore((state) => state.portForwardingRules.length);
	const portForwardingStatus = useRouterStore((state) => state.portForwardingStatus);
	const refreshPortForwardingRules = useRouterStore((state) => state.refreshPortForwardingRules);
	const urlFilterCount = useRouterStore((state) => state.urlFilterState?.rules.length ?? 0);
	const urlFilterStatus = useRouterStore((state) => state.urlFilterStatus);

	const capabilities = resolveRouterCapabilities(routerInfo);

	useEffect(() => {
		if (capabilities.portForwarding && dashboard !== null && portForwardingStatus === "idle") {
			void refreshPortForwardingRules();
		}
	}, [capabilities.portForwarding, dashboard, portForwardingStatus, refreshPortForwardingRules]);

	if (dashboard === null) {
		return <ParentalLoadingCard />;
	}

	return (
		<section aria-label="Access control" className="space-y-4">
			<Tabs
				value={parentalTab}
				onValueChange={(value) => setParentalTab(value as ParentalSubTab)}
				className="gap-4"
			>
				<TabsList className="w-fit max-w-full flex-wrap justify-start gap-1 rounded-xl p-1">
					<TabsTrigger value="wlan-mac" className="rounded-lg px-2 py-1.5 text-xs">
						<WifiIcon className="size-3.5 shrink-0" aria-hidden="true" />
						<span>MAC Filter</span>
						{capabilities.wlanMacFilter ? (
							<span className="ml-0.5 shrink-0 font-mono text-[11px] text-muted-foreground tabular-nums">
								{formatCount(wlanRuleCount)}
							</span>
						) : null}
					</TabsTrigger>
					<TabsTrigger value="scheduled" className="rounded-lg px-2 py-1.5 text-xs">
						<ClockIcon className="size-3.5 shrink-0" aria-hidden="true" />
						<span>Schedules</span>
						{capabilities.scheduledBlocking ? (
							<span className="ml-0.5 shrink-0 font-mono text-[11px] text-muted-foreground tabular-nums">
								{formatCount(scheduledRuleCount)}
							</span>
						) : null}
					</TabsTrigger>
					<TabsTrigger value="port-forwarding" className="rounded-lg px-2 py-1.5 text-xs">
						<ArrowLeftRightIcon className="size-3.5 shrink-0" aria-hidden="true" />
						<span>Port Forwarding</span>
						{capabilities.portForwarding && portForwardingStatus === "ready" ? (
							<span className="ml-0.5 shrink-0 font-mono text-[11px] text-muted-foreground tabular-nums">
								{formatCount(portForwardingCount)}
							</span>
						) : null}
					</TabsTrigger>
					<TabsTrigger value="url-filter" className="rounded-lg px-2 py-1.5 text-xs">
						<Link2Icon className="size-3.5 shrink-0" aria-hidden="true" />
						<span>URL Filter</span>
						{capabilities.urlFilter && urlFilterStatus === "ready" ? (
							<span className="ml-0.5 shrink-0 font-mono text-[11px] text-muted-foreground tabular-nums">
								{formatCount(urlFilterCount)}
							</span>
						) : null}
					</TabsTrigger>
					<TabsTrigger value="security-upnp" className="rounded-lg px-2 py-1.5 text-xs">
						<ShieldIcon className="size-3.5 shrink-0" aria-hidden="true" />
						<span>Security</span>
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

				<TabsContent value="url-filter" className="mt-0">
					<UrlFilterPanel />
				</TabsContent>

				<TabsContent value="security-upnp" className="mt-0">
					<SecurityUpnpPanel />
				</TabsContent>
			</Tabs>
		</section>
	);
}
