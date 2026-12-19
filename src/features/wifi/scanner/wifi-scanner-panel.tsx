import { useMemo } from "react";
import { AlertCircleIcon, RadarIcon, RefreshCwIcon, WifiIcon } from "lucide-react";

import {
	isUnsupportedFeatureError,
	UnsupportedCapabilityAlert,
} from "@/components/unsupported-capability-alert";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { WifiScannerTable } from "@/features/wifi/scanner/wifi-scanner-table";
import { getWifiBandMeta } from "@/lib/device-display";
import { getRouterErrorGuidance } from "@/lib/formatters";
import { resolveRouterCapabilities } from "@/lib/router-capabilities";
import { cn } from "@/lib/utils";
import { useRouterStore } from "@/stores/router-store";

export function WifiScannerPanel() {
	const routerInfo = useRouterStore((state) =>
		state.dashboard?.info
			? state.dashboard.info
			: state.connection.status === "connected"
				? state.connection.info
				: null,
	);
	const nearbyNetworks = useRouterStore((state) => state.nearbyNetworks);
	const nearbyScanBand = useRouterStore((state) => state.nearbyScanBand);
	const isScanningNearby = useRouterStore((state) => state.isScanningNearby);
	const nearbyScanError = useRouterStore((state) => state.nearbyScanError);
	const scanSurroundingWifi = useRouterStore((state) => state.scanSurroundingWifi);

	const capabilities = resolveRouterCapabilities(routerInfo);
	const isFeatureUnsupported =
		!capabilities.wifiNearbyScan || isUnsupportedFeatureError(nearbyScanError);

	const sortedNetworks = useMemo(() => {
		return [...nearbyNetworks].sort((a, b) => {
			const aRssi = a.rssi ?? Number.NEGATIVE_INFINITY;
			const bRssi = b.rssi ?? Number.NEGATIVE_INFINITY;
			if (aRssi !== bRssi) {
				return bRssi - aRssi;
			}
			return a.ssid.localeCompare(b.ssid);
		});
	}, [nearbyNetworks]);

	const errorGuidance =
		!isFeatureUnsupported && nearbyScanError ? getRouterErrorGuidance(nearbyScanError) : null;
	const activeBandMeta = nearbyScanBand ? getWifiBandMeta(nearbyScanBand) : null;
	const scanning24g = isScanningNearby && nearbyScanBand === "2.4G";
	const scanning5g = isScanningNearby && nearbyScanBand === "5G";
	const apNoun = sortedNetworks.length === 1 ? "access point" : "access points";

	return (
		<div className="space-y-4">
			<Card className="gap-0 rounded-xl border-border bg-card py-0 shadow-none">
				<CardHeader className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4">
					<div className="min-w-0 space-y-1">
						<CardTitle>
							<h2 className="flex items-center gap-2 text-sm leading-none font-semibold text-foreground">
								<RadarIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
								<span>Surrounding Wi-Fi Analyzer</span>
							</h2>
						</CardTitle>
						<CardDescription className="text-xs text-muted-foreground">
							Survey neighboring access points directly from your router to inspect channel usage
							and signal overlap.
						</CardDescription>
					</div>

					<div className="flex shrink-0 flex-wrap items-center gap-2">
						<Button
							type="button"
							variant="outline"
							size="sm"
							disabled={isFeatureUnsupported || isScanningNearby}
							onClick={() => void scanSurroundingWifi("2.4G")}
						>
							{scanning24g ? (
								<RefreshCwIcon
									className="size-3.5 text-muted-foreground motion-safe:animate-spin"
									aria-hidden="true"
								/>
							) : (
								<WifiIcon className="size-3.5 text-muted-foreground" aria-hidden="true" />
							)}
							<span>{scanning24g ? "Scanning 2.4 GHz…" : "Scan 2.4 GHz"}</span>
						</Button>

						<Button
							type="button"
							variant="outline"
							size="sm"
							disabled={isFeatureUnsupported || isScanningNearby}
							onClick={() => void scanSurroundingWifi("5G")}
						>
							{scanning5g ? (
								<RefreshCwIcon
									className="size-3.5 text-muted-foreground motion-safe:animate-spin"
									aria-hidden="true"
								/>
							) : (
								<WifiIcon className="size-3.5 text-muted-foreground" aria-hidden="true" />
							)}
							<span>{scanning5g ? "Scanning 5 GHz…" : "Scan 5 GHz"}</span>
						</Button>
					</div>
				</CardHeader>

				{!isFeatureUnsupported ? (
					<CardContent className="px-5 py-3">
						<div
							role="status"
							aria-live="polite"
							className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground"
						>
							<span>
								{isScanningNearby && activeBandMeta
									? `Scanning ${activeBandMeta.longLabel} spectrum — this can take up to 20 seconds…`
									: activeBandMeta
										? `Last scan: ${activeBandMeta.longLabel} (${sortedNetworks.length} ${apNoun}, sorted by signal strength)`
										: "Run a 2.4 GHz or 5 GHz scan to detect neighboring wireless networks."}
							</span>
							{activeBandMeta && !isScanningNearby ? (
								<Badge
									variant="outline"
									className={cn("shrink-0 rounded-md font-mono text-xs", activeBandMeta.badgeClass)}
								>
									{activeBandMeta.label}
								</Badge>
							) : null}
						</div>
					</CardContent>
				) : null}
			</Card>

			{isFeatureUnsupported ? (
				<UnsupportedCapabilityAlert
					feature="Nearby Wi-Fi Scanner"
					adapterLabel={capabilities.adapterLabel}
					description={
						isUnsupportedFeatureError(nearbyScanError) ? nearbyScanError?.message : undefined
					}
				/>
			) : null}

			{errorGuidance ? (
				<Alert variant="destructive" className="rounded-xl">
					<AlertCircleIcon className="size-4" aria-hidden="true" />
					<AlertTitle>{errorGuidance.title}</AlertTitle>
					<AlertDescription>{errorGuidance.description}</AlertDescription>
				</Alert>
			) : null}

			{isFeatureUnsupported ? null : sortedNetworks.length === 0 ? (
				<Card className="flex flex-col items-center justify-center rounded-xl border-border bg-card px-6 py-12 text-center shadow-none">
					<div className="mb-3 flex size-10 items-center justify-center rounded-lg border border-border bg-muted text-muted-foreground">
						{isScanningNearby ? (
							<RefreshCwIcon className="size-5 motion-safe:animate-spin" aria-hidden="true" />
						) : (
							<RadarIcon className="size-5" aria-hidden="true" />
						)}
					</div>
					<h3 className="text-sm font-semibold text-foreground">
						{isScanningNearby
							? `Scanning ${activeBandMeta?.longLabel ?? "Wi-Fi"}…`
							: nearbyScanBand === null
								? "No RF survey run yet"
								: `No nearby access points found on ${activeBandMeta?.longLabel ?? nearbyScanBand}`}
					</h3>
					<p className="mt-1 max-w-sm text-xs text-muted-foreground">
						{isScanningNearby
							? "Waiting for your router to return neighboring SSIDs and channel readings."
							: nearbyScanBand === null
								? "Choose Scan 2.4 GHz or Scan 5 GHz above to see nearby routers, channels, and signal strength."
								: "Try running the scan again or inspect the other frequency band."}
					</p>
				</Card>
			) : (
				<WifiScannerTable networks={sortedNetworks} />
			)}
		</div>
	);
}
