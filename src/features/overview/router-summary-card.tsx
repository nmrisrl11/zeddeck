import { ArrowRightIcon, EyeOffIcon, RouterIcon, WifiIcon } from "lucide-react";

import { Sparkline, type SparklineTone } from "@/components/sparkline";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { APP_CONFIG } from "@/config/app";
import { getWifiBandMeta } from "@/lib/device-display";
import { formatGatewayHost, formatUptime } from "@/lib/formatters";
import type { TelemetryHistory } from "@/lib/telemetry-history";
import { cn } from "@/lib/utils";
import type { DashboardState } from "@/types/router";

export interface RouterSummaryCardProps {
	dashboard: DashboardState | null;
	telemetryHistory?: TelemetryHistory;
	onOpenWifi: () => void;
}

interface TelemetryField {
	readonly label: string;
	readonly value: string;
	readonly tabular?: boolean;
	readonly fullWidth?: boolean;
}

interface ResourceMeter {
	readonly label: string;
	readonly percent: number;
	readonly history: readonly number[];
	readonly tone: SparklineTone;
}

const EMPTY_HISTORY: readonly number[] = [];

function clampPercent(value: number): number {
	if (!Number.isFinite(value)) return 0;
	return Math.max(0, Math.min(100, Math.round(value)));
}

function getMeterTone(percent: number): SparklineTone {
	if (percent >= 90) return "destructive";
	if (percent >= 75) return "warning";
	return "neutral";
}

export function RouterSummaryCard({
	dashboard,
	telemetryHistory,
	onOpenWifi,
}: RouterSummaryCardProps) {
	const info = dashboard?.info ?? null;
	const status = dashboard?.status ?? null;
	const activeWifi = dashboard ? dashboard.wifi.filter((network) => network.enabled) : [];

	const hasFirmware = Boolean(info?.firmwareVersion);
	const hasHardware = Boolean(info?.hardwareVersion);

	const telemetryFields: TelemetryField[] = [
		{
			label: "Model",
			value: info?.model || APP_CONFIG.compatibility.defaultModel,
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

	if (hasHardware && info?.hardwareVersion) {
		telemetryFields.push({
			label: "Hardware",
			value: info.hardwareVersion,
		});
	}

	if (hasFirmware && info?.firmwareVersion) {
		telemetryFields.push({
			label: "Firmware",
			value: info.firmwareVersion,
			fullWidth: hasHardware,
		});
	}

	const resourceMeters: ResourceMeter[] = [];
	if (status?.cpuUsagePercent != null) {
		const percent = clampPercent(status.cpuUsagePercent);
		resourceMeters.push({
			label: "CPU Usage",
			percent,
			history: telemetryHistory?.cpuHistory ?? EMPTY_HISTORY,
			tone: getMeterTone(percent),
		});
	}
	if (status?.memoryUsagePercent != null) {
		const percent = clampPercent(status.memoryUsagePercent);
		resourceMeters.push({
			label: "Memory Usage",
			percent,
			history: telemetryHistory?.memoryHistory ?? EMPTY_HISTORY,
			tone: getMeterTone(percent),
		});
	}

	return (
		<Card className="gap-0 rounded-xl border-border bg-card py-0 shadow-none">
			<div className="grid grid-cols-1 divide-y divide-border lg:grid-cols-2 lg:divide-x lg:divide-y-0">
				<div className="flex flex-col gap-4 p-5">
					<CardHeader className="gap-1 p-0">
						<CardTitle>
							<h2 className="flex items-center gap-2 text-sm leading-none font-semibold text-foreground">
								<RouterIcon className="size-4 text-muted-foreground" aria-hidden="true" />
								<span>Router Info</span>
							</h2>
						</CardTitle>
						<CardDescription className="text-xs text-muted-foreground">
							Live hardware and session telemetry from your local gateway.
						</CardDescription>
					</CardHeader>

					<CardContent className="space-y-4 p-0">
						<dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
							{telemetryFields.map((field) => (
								<div
									key={field.label}
									className={cn("min-w-0 space-y-0.5", field.fullWidth && "col-span-2")}
								>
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

						{resourceMeters.length > 0 ? (
							<div className="grid grid-cols-2 gap-4 border-t border-border pt-3.5">
								{resourceMeters.map((meter) => (
									<div key={meter.label} className="min-w-0 space-y-1.5">
										<div className="flex items-center justify-between gap-2 text-xs">
											<span className="truncate text-muted-foreground">{meter.label}</span>
											<span className="shrink-0 font-mono font-medium text-foreground tabular-nums">
												{meter.percent}%
											</span>
										</div>
										<Progress
											value={meter.percent}
											aria-label={`${meter.label}: ${meter.percent}%`}
											indicatorClassName="bg-foreground/65"
										/>
										{telemetryHistory ? (
											<div className="space-y-1 pt-0.5">
												<div className="rounded-md border border-border/70 bg-muted/25 px-1.5 py-1">
													<Sparkline
														data={meter.history}
														min={0}
														max={100}
														height={24}
														tone={meter.tone}
														showEndDot={meter.history.length >= 2}
														label={
															meter.history.length >= 2
																? `${meter.label} history, currently ${meter.percent}%`
																: `${meter.label} history, collecting samples, currently ${meter.percent}%`
														}
													/>
												</div>
												<p className="font-mono text-[11px] text-muted-foreground tabular-nums">
													{meter.history.length < 2
														? "Collecting samples…"
														: `${meter.history.length} samples`}
												</p>
											</div>
										) : null}
									</div>
								))}
							</div>
						) : null}
					</CardContent>
				</div>

				<div className="flex flex-col gap-4 p-5">
					<div className="flex items-start justify-between gap-3">
						<div className="space-y-1">
							<h2 className="flex items-center gap-2 text-sm leading-none font-semibold text-foreground">
								<WifiIcon className="size-4 text-muted-foreground" aria-hidden="true" />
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
							className="shrink-0"
						>
							<span>Wi-Fi</span>
							<ArrowRightIcon className="size-3.5" aria-hidden="true" />
						</Button>
					</div>

					{dashboard === null ? (
						<p className="text-xs text-muted-foreground">Loading wireless networks…</p>
					) : activeWifi.length === 0 ? (
						<div className="rounded-lg border border-border bg-muted/35 px-3 py-2.5 text-xs text-muted-foreground">
							No active Wi-Fi SSIDs detected.
						</div>
					) : (
						<ul className="space-y-2" aria-label="Active wireless networks">
							{activeWifi.map((network) => {
								const meta = getWifiBandMeta(network.band);
								const ssidLabel = network.ssid || "Unnamed SSID";
								return (
									<li
										key={network.id}
										className="flex min-w-0 items-center justify-between gap-2.5 rounded-lg border border-border bg-muted/35 px-3 py-2.5"
									>
										<div className="flex min-w-0 items-center gap-2.5">
											<Badge
												variant="outline"
												className={cn("shrink-0 font-mono text-[11px]", meta.badgeClass)}
											>
												{meta.label}
											</Badge>
											<span
												title={ssidLabel}
												className="min-w-0 truncate font-mono text-sm font-medium text-foreground"
											>
												{ssidLabel}
											</span>
										</div>

										{network.hidden ? (
											<span className="inline-flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
												<EyeOffIcon className="size-3" aria-hidden="true" />
												<span>Hidden</span>
											</span>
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
