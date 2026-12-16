import { useState } from "react";
import { LaptopIcon, PowerIcon, RefreshCwIcon, WifiIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { MetricCards } from "@/features/overview/metric-cards";
import { RebootConfirmDialog } from "@/features/overview/reboot-confirm-dialog";
import { RouterSummaryCard } from "@/features/overview/router-summary-card";
import { WanLanTelemetryCard } from "@/features/overview/wan-lan-telemetry-card";
import { formatGatewayHost } from "@/lib/formatters";
import { cn } from "@/lib/utils";
import { useRouterStore } from "@/stores/router-store";

export function OverviewView() {
	const dashboard = useRouterStore((state) => state.dashboard);
	const networkTelemetry = useRouterStore((state) => state.networkTelemetry);
	const isRefreshing = useRouterStore((state) => state.isRefreshing);
	const refreshDashboard = useRouterStore((state) => state.refreshDashboard);
	const openDevicesWithBand = useRouterStore((state) => state.openDevicesWithBand);
	const setActiveView = useRouterStore((state) => state.setActiveView);

	const [rebootDialogOpen, setRebootDialogOpen] = useState(false);

	const gatewayHost = dashboard?.info ? formatGatewayHost(dashboard.info.gatewayUrl) : undefined;

	return (
		<div className="space-y-5">
			<MetricCards status={dashboard?.status ?? null} onSelectBand={openDevicesWithBand} />

			<RouterSummaryCard dashboard={dashboard} onOpenWifi={() => setActiveView("wifi")} />

			<WanLanTelemetryCard telemetry={networkTelemetry} />

			<section
				aria-label="Quick actions"
				className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3"
			>
				<div className="flex flex-wrap items-center gap-2">
					<Button
						type="button"
						variant="secondary"
						size="sm"
						disabled={isRefreshing}
						onClick={() => void refreshDashboard()}
						className="transition-colors duration-150"
					>
						<RefreshCwIcon
							className={cn("size-3.5", isRefreshing && "motion-safe:animate-spin")}
							aria-hidden="true"
						/>
						<span>{isRefreshing ? "Refreshing…" : "Refresh Now"}</span>
					</Button>

					<Button
						type="button"
						variant="outline"
						size="sm"
						onClick={() => openDevicesWithBand("all")}
						className="transition-colors duration-150"
					>
						<LaptopIcon className="size-3.5" aria-hidden="true" />
						<span>View All Devices</span>
					</Button>

					<Button
						type="button"
						variant="outline"
						size="sm"
						onClick={() => setActiveView("wifi")}
						className="transition-colors duration-150"
					>
						<WifiIcon className="size-3.5" aria-hidden="true" />
						<span>Wi-Fi Settings</span>
					</Button>
				</div>

				<Button
					type="button"
					variant="destructive"
					size="sm"
					onClick={() => setRebootDialogOpen(true)}
					className="transition-colors duration-150"
				>
					<PowerIcon className="size-3.5" aria-hidden="true" />
					<span>Reboot Router</span>
				</Button>
			</section>

			<RebootConfirmDialog
				open={rebootDialogOpen}
				onOpenChange={setRebootDialogOpen}
				gatewayHost={gatewayHost}
			/>
		</div>
	);
}
