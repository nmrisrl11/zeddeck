import { LaptopIcon, QrCodeIcon } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { CardHeader } from "@/components/ui/card";
import { IconTooltipButton } from "@/features/wifi/networks/wifi-card-controls";
import { getWifiBandMeta } from "@/lib/device-display";
import { formatCount } from "@/lib/formatters";
import { cn } from "@/lib/utils";
import type { WifiNetwork } from "@/types/router";

export interface WifiNetworkCardHeaderProps {
	network: WifiNetwork;
	clientCount: number;
	onOpenQr: () => void;
}

export function WifiNetworkCardHeader({
	network,
	clientCount,
	onOpenQr,
}: WifiNetworkCardHeaderProps) {
	const bandMeta = getWifiBandMeta(network.band);
	const showClients = network.enabled || clientCount > 0;
	const trimmedSsid = network.ssid.trim();
	const hasSsid = trimmedSsid.length > 0;

	return (
		<CardHeader className="gap-2 border-b border-border px-5 py-4">
			<div className="flex items-start justify-between gap-3">
				<div className="min-w-0 space-y-1">
					<div className="flex min-w-0 items-center gap-2">
						<Badge
							variant="outline"
							className={cn("shrink-0 font-mono text-[11px]", bandMeta.badgeClass)}
						>
							{bandMeta.label}
						</Badge>
						<h2 className="truncate text-sm font-semibold text-foreground">{bandMeta.longLabel}</h2>
						{network.alias ? (
							<span
								title={network.alias}
								className="max-w-28 shrink-0 truncate font-mono text-xs text-muted-foreground"
							>
								{network.alias}
							</span>
						) : null}
					</div>
					<div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
						{network.securityMode ? (
							<span title={network.securityMode} className="max-w-48 truncate font-mono">
								{network.securityMode}
							</span>
						) : null}
						{network.securityMode ? (
							<span className="text-border" aria-hidden="true">
								·
							</span>
						) : null}
						<span
							className={cn(
								"inline-flex shrink-0 items-center gap-1",
								showClients && "font-mono tabular-nums",
							)}
						>
							{showClients ? <LaptopIcon className="size-3" aria-hidden="true" /> : null}
							<span>
								{showClients
									? `${formatCount(clientCount)} ${clientCount === 1 ? "client" : "clients"}`
									: "Disabled"}
							</span>
						</span>
					</div>
				</div>

				<IconTooltipButton
					size="icon-sm"
					label={`Show Wi-Fi QR code for ${trimmedSsid || bandMeta.longLabel}`}
					tooltip={hasSsid ? "Share Wi-Fi QR code" : "Set an SSID to share via QR"}
					disabled={!hasSsid}
					onClick={onOpenQr}
				>
					<QrCodeIcon className="size-4" aria-hidden="true" />
				</IconTooltipButton>
			</div>
		</CardHeader>
	);
}
