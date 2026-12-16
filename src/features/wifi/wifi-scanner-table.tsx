import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/components/ui/table";
import {
	formatSignalStrength,
	getWifiBandMeta,
	type SignalStrengthDisplay,
} from "@/lib/device-display";
import { cn } from "@/lib/utils";
import type { NearbyWifiNetwork } from "@/types/router";

const SIGNAL_BADGE_CLASSES: Readonly<Record<SignalStrengthDisplay["label"], string>> = {
	Good: "border-primary/30 bg-primary/12 text-primary",
	Fair: "border-band-24g/30 bg-band-24g/12 text-band-24g",
	Weak: "border-destructive/30 bg-destructive/12 text-destructive",
};

export interface WifiScannerTableProps {
	networks: readonly NearbyWifiNetwork[];
}

export function WifiScannerTable({ networks }: WifiScannerTableProps) {
	return (
		<Card className="overflow-hidden rounded-xl border-border bg-card py-0 shadow-none">
			<Table>
				<TableHeader>
					<TableRow className="border-border hover:bg-transparent">
						<TableHead className="px-4 text-xs font-medium text-muted-foreground">SSID</TableHead>
						<TableHead className="px-4 text-xs font-medium text-muted-foreground">BSSID</TableHead>
						<TableHead className="px-4 text-xs font-medium text-muted-foreground">Band</TableHead>
						<TableHead className="px-4 text-xs font-medium text-muted-foreground">
							Channel
						</TableHead>
						<TableHead className="px-4 text-xs font-medium text-muted-foreground">Signal</TableHead>
						<TableHead className="px-4 text-xs font-medium text-muted-foreground">
							Security
						</TableHead>
					</TableRow>
				</TableHeader>
				<TableBody>
					{networks.map((ap, index) => {
						const bandMeta = getWifiBandMeta(ap.band);
						const signal = formatSignalStrength(ap.rssi);
						const ssid = ap.ssid.trim();
						const rowKey = `${ap.bssid || "ap"}-${ap.band}-${ap.channel ?? "na"}-${index}`;

						return (
							<TableRow key={rowKey} className="border-border">
								<TableCell className="max-w-52 px-4 py-2.5">
									{ssid.length > 0 ? (
										<span
											title={ssid}
											className="block max-w-52 truncate font-mono text-xs leading-snug font-medium text-foreground"
										>
											{ssid}
										</span>
									) : (
										<span className="text-xs text-muted-foreground italic">Hidden network</span>
									)}
								</TableCell>
								<TableCell className="px-4 py-2.5 font-mono text-xs text-muted-foreground tabular-nums">
									{ap.bssid.trim() || "—"}
								</TableCell>
								<TableCell className="px-4 py-2.5">
									<Badge
										variant="outline"
										className={cn("rounded-md font-mono text-xs", bandMeta.badgeClass)}
									>
										{bandMeta.label}
									</Badge>
								</TableCell>
								<TableCell className="px-4 py-2.5 font-mono text-xs text-foreground tabular-nums">
									{ap.channel !== null ? `Ch ${ap.channel}` : "—"}
								</TableCell>
								<TableCell className="px-4 py-2.5">
									{signal ? (
										<div className="flex items-center gap-2">
											<span className="font-mono text-xs text-foreground tabular-nums">
												{signal.text}
											</span>
											<Badge
												variant="outline"
												className={cn("rounded-md text-xs", SIGNAL_BADGE_CLASSES[signal.label])}
											>
												{signal.label}
											</Badge>
										</div>
									) : (
										<span className="font-mono text-xs text-muted-foreground">—</span>
									)}
								</TableCell>
								<TableCell className="max-w-44 px-4 py-2.5 font-mono text-xs text-muted-foreground">
									<span
										title={ap.securityMode.trim() || "Open"}
										className="block max-w-40 truncate"
									>
										{ap.securityMode.trim() || "Open"}
									</span>
								</TableCell>
							</TableRow>
						);
					})}
				</TableBody>
			</Table>
		</Card>
	);
}
