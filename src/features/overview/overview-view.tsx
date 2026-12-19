import { useCallback, useEffect, useRef, useState } from "react";
import { PowerIcon } from "lucide-react";

import { UnsupportedCapabilityAlert } from "@/components/unsupported-capability-alert";
import { Button } from "@/components/ui/button";
import { MetricCards } from "@/features/overview/metric-cards";
import { PonOpticalCard } from "@/features/overview/pon-optical-card";
import { RebootConfirmDialog } from "@/features/overview/reboot-confirm-dialog";
import { RouterSummaryCard } from "@/features/overview/router-summary-card";
import { WanLanTelemetryCard } from "@/features/overview/wan-lan-telemetry-card";
import { formatGatewayHost } from "@/lib/formatters";
import { resolveRouterCapabilities } from "@/lib/router-capabilities";
import { useRouterStore } from "@/stores/router-store";

export function OverviewView() {
	const connection = useRouterStore((state) => state.connection);
	const isConnected = connection.status === "connected";
	const dashboard = useRouterStore((state) => state.dashboard);
	const networkTelemetry = useRouterStore((state) => state.networkTelemetry);
	const telemetryHistory = useRouterStore((state) => state.telemetryHistory);
	const ponOpticalInfo = useRouterStore((state) => state.ponOpticalInfo);
	const ponOpticalStatus = useRouterStore((state) => state.ponOpticalStatus);
	const isRefreshingPonOptical = useRouterStore((state) => state.isRefreshingPonOptical);
	const ponOpticalError = useRouterStore((state) => state.ponOpticalError);
	const refreshPonOpticalInfo = useRouterStore((state) => state.refreshPonOpticalInfo);
	const openDevicesWithBand = useRouterStore((state) => state.openDevicesWithBand);
	const setActiveView = useRouterStore((state) => state.setActiveView);

	const [rebootDialogOpen, setRebootDialogOpen] = useState(false);
	const lastSyncedAtRef = useRef<number | null>(null);
	const hasDashboard = dashboard !== null;
	const lastSyncedAt = dashboard?.status.lastSyncedAt ?? null;
	const routerInfo =
		dashboard?.info ?? (connection.status === "connected" ? connection.info : null);
	const capabilities = resolveRouterCapabilities(routerInfo);

	useEffect(() => {
		if (!isConnected || !hasDashboard || !capabilities.ponOptical) {
			lastSyncedAtRef.current = null;
			return;
		}
		if (ponOpticalStatus === "idle") {
			lastSyncedAtRef.current = lastSyncedAt;
			void refreshPonOpticalInfo();
			return;
		}
		if (
			lastSyncedAt !== null &&
			lastSyncedAtRef.current !== null &&
			lastSyncedAt !== lastSyncedAtRef.current
		) {
			lastSyncedAtRef.current = lastSyncedAt;
			void refreshPonOpticalInfo({ silent: true });
		} else if (lastSyncedAt !== null && lastSyncedAtRef.current === null) {
			lastSyncedAtRef.current = lastSyncedAt;
		}
	}, [
		isConnected,
		hasDashboard,
		capabilities.ponOptical,
		lastSyncedAt,
		ponOpticalStatus,
		refreshPonOpticalInfo,
	]);

	const handleManualPonRefresh = useCallback(() => {
		void refreshPonOpticalInfo({ force: true });
	}, [refreshPonOpticalInfo]);

	const handleOpenWifi = useCallback(() => {
		setActiveView("wifi");
	}, [setActiveView]);

	const gatewayHost = dashboard?.info ? formatGatewayHost(dashboard.info.gatewayUrl) : undefined;

	return (
		<div className="space-y-4">
			<MetricCards status={dashboard?.status ?? null} onSelectBand={openDevicesWithBand} />

			<RouterSummaryCard
				dashboard={dashboard}
				telemetryHistory={telemetryHistory}
				onOpenWifi={handleOpenWifi}
			/>

			<WanLanTelemetryCard telemetry={networkTelemetry} telemetryHistory={telemetryHistory} />

			<PonOpticalCard
				info={ponOpticalInfo}
				status={ponOpticalStatus}
				isRefreshing={isRefreshingPonOptical}
				error={ponOpticalError}
				onRefresh={handleManualPonRefresh}
				capabilitySupported={capabilities.ponOptical}
				adapterLabel={capabilities.adapterLabel}
				routerInfo={routerInfo}
			/>

			{capabilities.reboot ? (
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
			) : (
				<section aria-label="Router power">
					<UnsupportedCapabilityAlert
						feature="Router Reboot"
						adapterLabel={capabilities.adapterLabel}
					/>
				</section>
			)}

			{capabilities.reboot ? (
				<RebootConfirmDialog
					open={rebootDialogOpen}
					onOpenChange={setRebootDialogOpen}
					gatewayHost={gatewayHost}
				/>
			) : null}
		</div>
	);
}
