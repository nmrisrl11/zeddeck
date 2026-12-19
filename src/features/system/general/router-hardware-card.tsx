import { type ReactNode, useState } from "react";
import { CheckIcon, CopyIcon, CpuIcon, EyeIcon, EyeOffIcon, ShieldCheckIcon } from "lucide-react";

import { ProjectLinks } from "@/components/project-links";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { APP_CONFIG } from "@/config/app";
import { useCopyToClipboard } from "@/hooks/use-copy-to-clipboard";
import { formatUptime } from "@/lib/formatters";
import { getRouterModelLabel, resolveRouterCapabilities } from "@/lib/router-capabilities";
import { cn } from "@/lib/utils";
import type { RouterInfo, RouterStatus } from "@/types/router";

export interface RouterHardwareCardProps {
	info: RouterInfo | null;
	status: RouterStatus | null;
}

function formatPercent(value: number | null | undefined): string | null {
	if (value == null || !Number.isFinite(value)) {
		return null;
	}
	return `${Math.round(value)}%`;
}

function maskSerialNumber(serial: string): string {
	return serial.length <= 4 ? "••••••••" : `••••••••${serial.slice(-4)}`;
}

interface CopyIconButtonProps {
	label: string;
	copiedLabel: string;
	copied: boolean;
	onCopy: () => void;
}

function CopyIconButton({ label, copiedLabel, copied, onCopy }: CopyIconButtonProps) {
	return (
		<Tooltip>
			<TooltipTrigger asChild>
				<Button
					type="button"
					variant="ghost"
					size="icon-xs"
					aria-label={label}
					onClick={onCopy}
					className="shrink-0"
				>
					{copied ? (
						<CheckIcon className="size-3.5 text-status-online" aria-hidden="true" />
					) : (
						<CopyIcon className="size-3.5" aria-hidden="true" />
					)}
				</Button>
			</TooltipTrigger>
			<TooltipContent side="top">{copied ? copiedLabel : label}</TooltipContent>
		</Tooltip>
	);
}

interface MetadataCellProps {
	label: string;
	value: string;
	tooltipTitle?: string;
	tabular?: boolean;
	actions?: ReactNode;
}

function MetadataCell({ label, value, tooltipTitle, tabular, actions }: MetadataCellProps) {
	return (
		<div className="min-w-0 space-y-1 rounded-lg border border-border bg-muted/35 px-3.5 py-2.5">
			<dt className="text-xs text-muted-foreground">{label}</dt>
			<dd className="flex min-w-0 items-center justify-between gap-2">
				<span
					title={tooltipTitle}
					className={cn(
						"min-w-0 truncate font-mono text-sm text-foreground",
						tabular && "tabular-nums",
					)}
				>
					{value}
				</span>
				{actions}
			</dd>
		</div>
	);
}

export function RouterHardwareCard({ info, status }: RouterHardwareCardProps) {
	const [isSerialVisible, setIsSerialVisible] = useState(false);
	const { copiedKey, copy } = useCopyToClipboard();

	const capabilities = resolveRouterCapabilities(info);
	const model = getRouterModelLabel(info);
	const gatewayUrl = info?.gatewayUrl.trim() || "";
	const hardwareVersion = info?.hardwareVersion?.trim() || "—";
	const firmwareVersion = info?.firmwareVersion?.trim() || "—";
	const serialNumber = info?.serialNumber?.trim() || null;
	const uptime = formatUptime(status?.uptimeSeconds);
	const cpuUsage = formatPercent(status?.cpuUsagePercent);
	const memoryUsage = formatPercent(status?.memoryUsagePercent);

	const isGatewayCopied = copiedKey === "gateway";
	const isSerialCopied = copiedKey === "serial";
	const serialDisplay = serialNumber
		? isSerialVisible
			? serialNumber
			: maskSerialNumber(serialNumber)
		: "—";

	return (
		<Card className="gap-0 overflow-hidden rounded-xl border-border bg-card py-0 shadow-none">
			<CardHeader className="gap-1 px-5 pt-5 pb-4">
				<CardTitle>
					<h2 className="flex items-center gap-2 text-sm leading-none font-semibold text-foreground">
						<CpuIcon className="size-4 text-muted-foreground" aria-hidden="true" />
						<span>Hardware &amp; Firmware</span>
					</h2>
				</CardTitle>
				<CardDescription className="text-xs text-muted-foreground">
					Live router identity, firmware metadata, and local gateway telemetry.
				</CardDescription>
			</CardHeader>

			<CardContent className="px-5 pb-5">
				<dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
					<MetadataCell label="Model" value={model} tooltipTitle={model} />
					<MetadataCell
						label="Adapter"
						value={capabilities.adapterLabel}
						tooltipTitle={`${capabilities.adapterLabel} (${capabilities.adapterId})`}
					/>
					<MetadataCell
						label="Gateway URL"
						value={gatewayUrl || "—"}
						tooltipTitle={gatewayUrl || undefined}
						tabular
						actions={
							gatewayUrl ? (
								<CopyIconButton
									label="Copy gateway URL"
									copiedLabel="Copied gateway URL"
									copied={isGatewayCopied}
									onCopy={() => void copy("gateway", gatewayUrl)}
								/>
							) : null
						}
					/>
					<MetadataCell
						label="Hardware Version"
						value={hardwareVersion}
						tooltipTitle={hardwareVersion !== "—" ? hardwareVersion : undefined}
					/>
					<MetadataCell
						label="Firmware Version"
						value={firmwareVersion}
						tooltipTitle={firmwareVersion !== "—" ? firmwareVersion : undefined}
					/>
					<MetadataCell label="Uptime" value={uptime} tabular />
					<MetadataCell
						label="Serial Number"
						value={serialDisplay}
						tooltipTitle={serialNumber && isSerialVisible ? serialNumber : undefined}
						tabular
						actions={
							serialNumber ? (
								<div className="flex shrink-0 items-center gap-1">
									<Tooltip>
										<TooltipTrigger asChild>
											<Button
												type="button"
												variant="ghost"
												size="icon-xs"
												aria-label={isSerialVisible ? "Hide serial number" : "Show serial number"}
												aria-pressed={isSerialVisible}
												onClick={() => setIsSerialVisible((visible) => !visible)}
											>
												{isSerialVisible ? (
													<EyeOffIcon className="size-3.5" aria-hidden="true" />
												) : (
													<EyeIcon className="size-3.5" aria-hidden="true" />
												)}
											</Button>
										</TooltipTrigger>
										<TooltipContent side="top">
											{isSerialVisible ? "Hide serial number" : "Show serial number"}
										</TooltipContent>
									</Tooltip>
									<CopyIconButton
										label="Copy serial number"
										copiedLabel="Copied serial number"
										copied={isSerialCopied}
										onCopy={() => void copy("serial", serialNumber)}
									/>
								</div>
							) : null
						}
					/>
					{cpuUsage !== null ? <MetadataCell label="CPU Usage" value={cpuUsage} tabular /> : null}
					{memoryUsage !== null ? (
						<MetadataCell label="Memory Usage" value={memoryUsage} tabular />
					) : null}
				</dl>

				<span className="sr-only" role="status" aria-live="polite">
					{isGatewayCopied
						? "Gateway URL copied to clipboard."
						: isSerialCopied
							? "Serial number copied to clipboard."
							: ""}
				</span>
			</CardContent>

			<div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-border bg-muted/25 px-5 py-3 text-xs text-muted-foreground">
				<div className="flex min-w-0 items-center gap-2">
					<ShieldCheckIcon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
					<span className="truncate">{APP_CONFIG.compatibility.localLanSummary}</span>
				</div>
				<ProjectLinks variant="inline" />
			</div>
		</Card>
	);
}
