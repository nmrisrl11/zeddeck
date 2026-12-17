import { memo } from "react";
import { NetworkIcon } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatUptime } from "@/lib/formatters";
import { cn } from "@/lib/utils";
import type { DhcpPoolConfig } from "@/types/router";

export interface DhcpPoolCardProps {
	pool: DhcpPoolConfig;
}

export const DhcpPoolCard = memo(function DhcpPoolCard({ pool }: DhcpPoolCardProps) {
	const rangeText =
		pool.minAddress && pool.maxAddress ? `${pool.minAddress} – ${pool.maxAddress}` : "—";
	const dnsSource = pool.dnsServerSource.trim();

	const fields = [
		{ label: "DHCP Pool Range", value: rangeText, spanTwo: true },
		{ label: "Router IP", value: pool.routerIp || "—", spanTwo: false },
		{ label: "Subnet Mask", value: pool.subnetMask || "—", spanTwo: false },
		{ label: "Lease Duration", value: formatUptime(pool.leaseTimeSeconds), spanTwo: false },
		{ label: "Primary DNS", value: pool.dnsServer1 || "—", spanTwo: false },
		{ label: "Secondary DNS", value: pool.dnsServer2 || "—", spanTwo: false },
	] as const;

	return (
		<Card className="gap-0 rounded-xl border-border bg-card py-0 shadow-none">
			<CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 px-5 pt-4 pb-3.5">
				<div className="min-w-0 space-y-0.5">
					<CardTitle>
						<h3 className="flex items-center gap-2 text-sm leading-none font-semibold text-foreground">
							<NetworkIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
							<span>DHCP Pool &amp; LAN DNS</span>
						</h3>
					</CardTitle>
					<CardDescription className="text-xs text-muted-foreground">
						Read-only LAN address pool, lease duration, and DNS servers advertised to clients.
					</CardDescription>
				</div>

				<div className="flex shrink-0 items-center gap-2">
					{dnsSource ? (
						<Badge variant="secondary" className="font-mono text-[11px]">
							DNS: {dnsSource}
						</Badge>
					) : null}
					<Badge variant={pool.enabled ? "status" : "outline"} className="gap-1.5">
						<span
							className={cn(
								"size-1.5 shrink-0 rounded-full",
								pool.enabled ? "bg-status-online" : "bg-muted-foreground/45",
							)}
							aria-hidden="true"
						/>
						<span>{pool.enabled ? "DHCP Active" : "DHCP Disabled"}</span>
					</Badge>
				</div>
			</CardHeader>

			<CardContent className="px-5 pb-4">
				<dl className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
					{fields.map((field) => {
						const missing = field.value === "—";
						return (
							<div
								key={field.label}
								className={cn(
									"min-w-0 space-y-0.5 rounded-lg border border-border bg-muted/35 px-3 py-2",
									field.spanTwo && "col-span-2",
								)}
							>
								<dt className="text-xs text-muted-foreground">{field.label}</dt>
								<dd
									title={field.value}
									className={cn(
										"truncate font-mono text-xs font-medium tabular-nums sm:text-sm",
										missing ? "text-muted-foreground" : "text-foreground",
									)}
								>
									{field.value}
								</dd>
							</div>
						);
					})}
				</dl>
			</CardContent>
		</Card>
	);
});
