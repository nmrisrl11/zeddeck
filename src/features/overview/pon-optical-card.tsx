import { memo } from "react";
import { AlertCircleIcon, LockIcon, RadioIcon, RefreshCwIcon } from "lucide-react";

import {
	SuperadminAccountPhrase,
	UnsupportedCapabilityAlert,
} from "@/components/unsupported-capability-alert";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
	arePonOpticalInfoEqual,
	classifyPonSignalHealth,
	formatGponRegStatus,
	formatOnuId,
	formatOpticalBiasCurrent,
	formatOpticalDbm,
	formatOpticalTemp,
	formatOpticalVoltage,
	formatPonUptime,
	type PonSignalHealthTone,
} from "@/features/overview/pon-optical-helpers";
import { cn } from "@/lib/utils";
import type { PonOpticalStatus } from "@/stores/router-store";
import type { PonOpticalInfo, RouterInfo } from "@/types/router";

export interface PonOpticalCardProps {
	info: PonOpticalInfo | null;
	status: PonOpticalStatus;
	isRefreshing: boolean;
	error: string | null;
	onRefresh: () => void;
	capabilitySupported?: boolean;
	adapterLabel?: string;
	routerInfo?: RouterInfo | null;
}

function arePonOpticalCardPropsEqual(
	prev: PonOpticalCardProps,
	next: PonOpticalCardProps,
): boolean {
	return (
		prev.status === next.status &&
		prev.isRefreshing === next.isRefreshing &&
		prev.error === next.error &&
		prev.onRefresh === next.onRefresh &&
		prev.capabilitySupported === next.capabilitySupported &&
		prev.adapterLabel === next.adapterLabel &&
		prev.routerInfo?.model === next.routerInfo?.model &&
		arePonOpticalInfoEqual(prev.info, next.info)
	);
}

function getHealthBadgeVariant(
	tone: PonSignalHealthTone,
): "status" | "warning" | "destructive" | "outline" {
	switch (tone) {
		case "online":
			return "status";
		case "warning":
			return "warning";
		case "destructive":
			return "destructive";
		case "neutral":
			return "outline";
	}
}

function getHealthDotClass(tone: PonSignalHealthTone): string {
	switch (tone) {
		case "online":
			return "bg-status-online";
		case "warning":
			return "bg-status-warning";
		case "destructive":
			return "bg-destructive";
		case "neutral":
			return "bg-muted-foreground/45";
	}
}

export const PonOpticalCard = memo(function PonOpticalCard({
	info,
	status,
	isRefreshing,
	error,
	onRefresh,
	capabilitySupported = true,
	adapterLabel,
	routerInfo,
}: PonOpticalCardProps) {
	if (!capabilitySupported) {
		return (
			<section aria-label="Fiber optical telemetry">
				<UnsupportedCapabilityAlert
					feature="Fiber / PON Optical Signal"
					adapterLabel={adapterLabel}
				/>
			</section>
		);
	}

	if (status === "unsupported") {
		return (
			<section
				aria-label="Fiber optical telemetry"
				className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-5 py-3.5"
			>
				<div className="flex min-w-0 items-center gap-3">
					<LockIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
					<div className="min-w-0">
						<h2 className="text-sm leading-tight font-medium text-foreground">
							Fiber / PON Optical Signal
						</h2>
						<p className="text-xs text-muted-foreground">
							Optical transceiver telemetry requires signing in with{" "}
							<SuperadminAccountPhrase routerInfo={routerInfo} />.
						</p>
					</div>
				</div>
				<Badge variant="outline" className="shrink-0 font-mono text-[11px]">
					Superadmin Only
				</Badge>
			</section>
		);
	}

	const health = classifyPonSignalHealth(info);
	const regStatusLabel =
		info?.regStatusCode != null ? formatGponRegStatus(info.regStatusCode) : null;
	const showLoadingPlaceholder = (status === "idle" || status === "loading") && info === null;

	const metrics = [
		{ label: "Rx Power", value: formatOpticalDbm(info?.rxPowerDbm), spanTwo: false },
		{ label: "Tx Power", value: formatOpticalDbm(info?.txPowerDbm), spanTwo: false },
		{ label: "ONT Temp", value: formatOpticalTemp(info?.temperatureC), spanTwo: false },
		{ label: "Supply Voltage", value: formatOpticalVoltage(info?.voltageMv), spanTwo: false },
		{ label: "Bias Current", value: formatOpticalBiasCurrent(info?.biasCurrentMa), spanTwo: false },
		{ label: "ONU ID", value: formatOnuId(info?.onuId), spanTwo: false },
		{ label: "PON Uptime", value: formatPonUptime(info?.ponUptimeSeconds), spanTwo: true },
	] as const;

	return (
		<Card className="gap-0 rounded-xl border-border bg-card py-0 shadow-none">
			<CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 px-5 pt-5 pb-4">
				<div className="min-w-0 space-y-1">
					<CardTitle>
						<h2 className="flex items-center gap-2 text-sm leading-none font-semibold text-foreground">
							<RadioIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
							<span>Fiber / PON Optical Signal</span>
						</h2>
					</CardTitle>
					<CardDescription className="text-xs text-muted-foreground">
						Read-only GPON transceiver optical power, temperature, and registration state.
					</CardDescription>
				</div>

				<div className="flex shrink-0 flex-wrap items-center gap-2">
					{info ? (
						<Badge variant={getHealthBadgeVariant(health.tone)} className="gap-1.5">
							<span
								className={cn("size-1.5 shrink-0 rounded-full", getHealthDotClass(health.tone))}
								aria-hidden="true"
							/>
							<span>{health.label}</span>
						</Badge>
					) : null}

					{regStatusLabel ? (
						<Badge variant="secondary" className="font-mono text-[11px]">
							{regStatusLabel}
						</Badge>
					) : null}

					<Tooltip>
						<TooltipTrigger asChild>
							<Button
								type="button"
								variant="ghost"
								size="icon-xs"
								disabled={isRefreshing}
								aria-label="Refresh fiber optical telemetry"
								onClick={onRefresh}
								className="shrink-0"
							>
								<RefreshCwIcon
									className={cn("size-3.5", isRefreshing && "motion-safe:animate-spin")}
									aria-hidden="true"
								/>
							</Button>
						</TooltipTrigger>
						<TooltipContent side="top">Refresh optical telemetry</TooltipContent>
					</Tooltip>
				</div>
			</CardHeader>

			<CardContent className="space-y-3.5 px-5 pb-5">
				{info?.losActive ? (
					<Alert variant="destructive" className="rounded-lg">
						<AlertCircleIcon className="size-4" aria-hidden="true" />
						<AlertTitle>Optical Loss of Signal (LOS)</AlertTitle>
						<AlertDescription>{health.detail}</AlertDescription>
					</Alert>
				) : null}

				{status === "error" && !info ? (
					<Alert variant="destructive" className="rounded-lg">
						<AlertCircleIcon className="size-4" aria-hidden="true" />
						<AlertTitle>Could not load fiber optical telemetry</AlertTitle>
						<AlertDescription>
							{error || "The router did not return optical transceiver readings."}
						</AlertDescription>
					</Alert>
				) : showLoadingPlaceholder ? (
					<div className="rounded-lg border border-border bg-muted/35 px-3.5 py-3 text-xs text-muted-foreground">
						Loading fiber optical transceiver telemetry…
					</div>
				) : (
					<>
						<dl className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
							{metrics.map((metric) => {
								const unavailable = metric.value === "—";
								return (
									<div
										key={metric.label}
										className={cn(
											"min-w-0 space-y-0.5 rounded-lg border border-border bg-muted/35 px-3 py-2.5",
											metric.spanTwo && "col-span-2",
										)}
									>
										<dt className="text-xs text-muted-foreground">{metric.label}</dt>
										<dd
											title={metric.value}
											className={cn(
												"truncate font-mono text-sm font-medium tabular-nums",
												unavailable ? "text-muted-foreground" : "text-foreground",
											)}
										>
											{metric.value}
										</dd>
									</div>
								);
							})}
						</dl>

						{info && !info.losActive ? (
							<p className="text-xs text-muted-foreground">{health.detail}</p>
						) : null}
					</>
				)}
			</CardContent>
		</Card>
	);
}, arePonOpticalCardPropsEqual);
