import { useState } from "react";
import { PowerIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { MetricCards } from "@/features/overview/metric-cards";
import { RebootConfirmDialog } from "@/features/overview/reboot-confirm-dialog";
import { RouterSummaryCard } from "@/features/overview/router-summary-card";
import { WanLanTelemetryCard } from "@/features/overview/wan-lan-telemetry-card";
import { formatGatewayHost } from "@/lib/formatters";
import { useRouterStore } from "@/stores/router-store";

export function OverviewView() {
	const dashboard = useRouterStore((state) => state.dashboard);
	const networkTelemetry = useRouterStore((state) => state.networkTelemetry);
	const telemetryHistory = useRouterStore((state) => state.telemetryHistory);
	const openDevicesWithBand = useRouterStore((state) => state.openDevicesWithBand);
	const setActiveView = useRouterStore((state) => state.setActiveView);

	const [rebootDialogOpen, setRebootDialogOpen] = useState(false);

	const gatewayHost = dashboard?.info ? formatGatewayHost(dashboard.info.gatewayUrl) : undefined;

	return (
		<div className="space-y-4">
			<MetricCards status={dashboard?.status ?? null} onSelectBand={openDevicesWithBand} />

			<RouterSummaryCard
				dashboard={dashboard}
				telemetryHistory={telemetryHistory}
				onOpenWifi={() => setActiveView("wifi")}
			/>

			<WanLanTelemetryCard telemetry={networkTelemetry} telemetryHistory={telemetryHistory} />

			<section
				aria-label="Router power"
				className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-5 py-3.5"
			>
				<div className="flex min-w-0 items-center gap-3">
					<PowerIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
					<div className="min-w-0">
						<h2 className="text-sm leading-tight font-medium text-foreground">Router Power</h2>
						<p className="text-xs text-muted-foreground">
							Restarting your gateway interrupts Wi-Fi and internet for 1–2 minutes.
						</p>
					</div>
				</div>

				<Button
					type="button"
					variant="destructive-outline"
					size="sm"
					onClick={() => setRebootDialogOpen(true)}
					className="shrink-0"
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
