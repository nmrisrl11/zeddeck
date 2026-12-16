import { ArrowRightIcon, EyeOffIcon, RouterIcon, WifiIcon } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getDeviceInterfaceMeta } from "@/lib/device-display";
import { formatGatewayHost, formatUptime } from "@/lib/formatters";
import { cn } from "@/lib/utils";
import type { DashboardState, WifiNetwork } from "@/types/router";

export interface RouterSummaryCardProps {
	dashboard: DashboardState | null;
	onOpenWifi: () => void;
}

interface TelemetryField {
	readonly label: string;
	readonly value: string;
	readonly tabular?: boolean;
}

function getWifiBandBadgeMeta(network: WifiNetwork) {
	return getDeviceInterfaceMeta(network.band === "5G" ? "wifi_5g" : "wifi_24g");
}

function formatPercent(value: number): string {
	return `${Math.round(value)}%`;
}

export function RouterSummaryCard({ dashboard, onOpenWifi }: RouterSummaryCardProps) {
	const info = dashboard?.info ?? null;
	const status = dashboard?.status ?? null;
	const activeWifi = dashboard ? dashboard.wifi.filter((network) => network.enabled) : [];

	const telemetryFields: TelemetryField[] = [
		{
			label: "Model",
			value: info?.model || "ZTE F670L",
		},
		{
			label: "Gateway",
			value: info ? formatGatewayHost(info.gatewayUrl) : "—",
			tabular: true,
		},
		{
			label: "Uptime",
			value: formatUptime(status?.uptimeSeconds),
			tabular: true,
		},
	];

	if (info?.firmwareVersion) {
		telemetryFields.push({
			label: "Firmware",
			value: info.firmwareVersion,
		});
	}

	if (info?.hardwareVersion) {
		telemetryFields.push({
			label: "Hardware",
			value: info.hardwareVersion,
		});
	}

	if (status?.cpuUsagePercent != null) {
		telemetryFields.push({
			label: "CPU Usage",
			value: formatPercent(status.cpuUsagePercent),
			tabular: true,
		});
	}

	if (status?.memoryUsagePercent != null) {
		telemetryFields.push({
			label: "Memory Usage",
			value: formatPercent(status.memoryUsagePercent),
			tabular: true,
		});
	}

	return (
		<Card className="gap-0 rounded-xl border-border bg-card py-0 shadow-none">
			<div className="grid grid-cols-1 divide-y divide-border lg:grid-cols-2 lg:divide-x lg:divide-y-0">
				<div className="flex flex-col gap-4 p-5">
					<CardHeader className="gap-1 p-0">
						<CardTitle>
							<h2 className="flex items-center gap-2 text-sm leading-none font-semibold text-foreground">
								<RouterIcon className="size-4 text-primary" aria-hidden="true" />
								<span>Router Info</span>
							</h2>
						</CardTitle>
						<CardDescription className="text-xs text-muted-foreground">
							Live hardware and session telemetry from your local gateway.
						</CardDescription>
					</CardHeader>

					<CardContent className="p-0">
						<dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
							{telemetryFields.map((field) => (
								<div key={field.label} className="min-w-0 space-y-0.5">
									<dt className="text-xs text-muted-foreground">{field.label}</dt>
									<dd
										title={field.value}
										className={cn(
											"truncate font-mono text-sm text-foreground",
											field.tabular && "tabular-nums",
										)}
									>
										{field.value}
									</dd>
								</div>
							))}
						</dl>
					</CardContent>
				</div>

				<div className="flex flex-col gap-4 p-5">
					<div className="flex items-start justify-between gap-3">
						<div className="space-y-1">
							<h2 className="flex items-center gap-2 text-sm leading-none font-semibold text-foreground">
								<WifiIcon className="size-4 text-band-5g" aria-hidden="true" />
								<span>Active Wireless</span>
							</h2>
							<p className="text-xs text-muted-foreground">
								Enabled SSIDs currently broadcasting on your router.
							</p>
						</div>

						<Button
							type="button"
							variant="ghost"
							size="xs"
							onClick={onOpenWifi}
							className="shrink-0 text-muted-foreground transition-colors duration-150 hover:text-foreground"
						>
							<span>Wi-Fi</span>
							<ArrowRightIcon className="size-3.5" aria-hidden="true" />
						</Button>
					</div>

					{dashboard === null ? (
						<p className="text-xs text-muted-foreground">Loading wireless networks…</p>
					) : activeWifi.length === 0 ? (
						<div className="rounded-lg border border-border bg-muted/40 px-3 py-2.5 text-xs text-muted-foreground">
							No active Wi-Fi SSIDs detected.
						</div>
					) : (
						<ul className="space-y-2" aria-label="Active wireless networks">
							{activeWifi.map((network) => {
								const meta = getWifiBandBadgeMeta(network);
								const ssidLabel = network.ssid || "Unnamed SSID";
								return (
									<li
										key={network.id}
										className="flex min-w-0 items-center justify-between gap-2.5 rounded-lg border border-border bg-muted/40 px-3 py-2"
									>
										<div className="flex min-w-0 items-center gap-2.5">
											<Badge
												variant="outline"
												className={cn("shrink-0 rounded-md font-mono text-xs", meta.badgeClass)}
											>
												{meta.label}
											</Badge>
											<span
												title={ssidLabel}
												className="min-w-0 truncate font-mono text-sm text-foreground"
											>
												{ssidLabel}
											</span>
										</div>

										{network.hidden ? (
											<Badge
												variant="secondary"
												className="shrink-0 gap-1 rounded-md text-xs text-muted-foreground"
											>
												<EyeOffIcon className="size-3" aria-hidden="true" />
												<span>Hidden</span>
											</Badge>
										) : null}
									</li>
								);
							})}
						</ul>
					)}
				</div>
			</div>
		</Card>
	);
}
