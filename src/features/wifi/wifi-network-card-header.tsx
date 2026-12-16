import { LaptopIcon, QrCodeIcon } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { CardHeader } from "@/components/ui/card";
import { IconTooltipButton } from "@/features/wifi/wifi-card-controls";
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
			<div className="flex flex-wrap items-center justify-between gap-2">
				<div className="flex min-w-0 items-center gap-2">
					<Badge
						variant="outline"
						className={cn("shrink-0 rounded-md font-mono text-xs", bandMeta.badgeClass)}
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

				<div className="flex min-w-0 items-center gap-1.5">
					{network.securityMode ? (
						<Badge
							variant="secondary"
							title={network.securityMode}
							className="max-w-44 min-w-0 justify-start rounded-md font-mono text-xs text-muted-foreground"
						>
							<span className="truncate">{network.securityMode}</span>
						</Badge>
					) : null}
					<Badge
						variant="outline"
						className={cn(
							"shrink-0 rounded-md border-border text-xs text-muted-foreground",
							showClients && "gap-1 font-mono tabular-nums",
						)}
					>
						{showClients ? <LaptopIcon className="size-3" aria-hidden="true" /> : null}
						<span>
							{showClients
								? `${formatCount(clientCount)} ${clientCount === 1 ? "client" : "clients"}`
								: "Disabled"}
						</span>
					</Badge>
					<IconTooltipButton
						size="icon-xs"
						label={`Show Wi-Fi QR code for ${trimmedSsid || bandMeta.longLabel}`}
						tooltip={hasSsid ? "Share Wi-Fi QR code" : "Set an SSID to share via QR"}
						disabled={!hasSsid}
						onClick={onOpenQr}
					>
						<QrCodeIcon className="size-3.5" aria-hidden="true" />
					</IconTooltipButton>
				</div>
			</div>
		</CardHeader>
	);
}
