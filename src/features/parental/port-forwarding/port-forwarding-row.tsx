import { memo } from "react";
import {
	ArrowRightIcon,
	CheckIcon,
	CopyIcon,
	GlobeIcon,
	LaptopIcon,
	Loader2Icon,
	PencilIcon,
	Trash2Icon,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { TableCell, TableRow } from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
	arePortForwardingRulesEqual,
	formatPortForwardingProtocol,
	formatPortRange,
	formatRemoteHostRange,
} from "@/features/parental/port-forwarding/port-forwarding-helpers";
import { cn } from "@/lib/utils";
import type { PortForwardingRule } from "@/types/router";

export interface PortForwardingRowProps {
	rule: PortForwardingRule;
	matchedDeviceLabel: string | undefined;
	isIpCopied: boolean;
	isToggling: boolean;
	onCopyIp: (key: string, ipAddress: string) => Promise<boolean>;
	onToggleEnabled: (rule: PortForwardingRule, nextEnabled: boolean) => void;
	onEdit: (rule: PortForwardingRule) => void;
	onRequestDelete: (rule: PortForwardingRule) => void;
}

function arePortForwardingRowPropsEqual(
	prev: PortForwardingRowProps,
	next: PortForwardingRowProps,
): boolean {
	return (
		prev.matchedDeviceLabel === next.matchedDeviceLabel &&
		prev.isIpCopied === next.isIpCopied &&
		prev.isToggling === next.isToggling &&
		prev.onCopyIp === next.onCopyIp &&
		prev.onToggleEnabled === next.onToggleEnabled &&
		prev.onEdit === next.onEdit &&
		prev.onRequestDelete === next.onRequestDelete &&
		arePortForwardingRulesEqual(prev.rule, next.rule)
	);
}

export const PortForwardingRow = memo(function PortForwardingRow({
	rule,
	matchedDeviceLabel,
	isIpCopied,
	isToggling,
	onCopyIp,
	onToggleEnabled,
	onEdit,
	onRequestDelete,
}: PortForwardingRowProps) {
	const copyKey = `pf-ip:${rule.id}`;
	const ruleDisplayName = rule.name.trim() || "Unnamed rule";
	const externalRange = formatPortRange(rule.externalPortStart, rule.externalPortEnd);
	const internalRange = formatPortRange(rule.internalPortStart, rule.internalPortEnd);
	const remoteRange = formatRemoteHostRange(rule.remoteHostStart, rule.remoteHostEnd);

	return (
		<TableRow className="border-border hover:bg-muted/40">
			<TableCell className="max-w-56 min-w-40 px-4 py-3 whitespace-normal">
				<div className="max-w-52 min-w-0 space-y-0.5">
					<p
						className={cn(
							"min-w-0 truncate text-sm leading-snug font-medium",
							rule.enabled ? "text-foreground" : "text-muted-foreground",
						)}
						title={ruleDisplayName}
					>
						{ruleDisplayName}
					</p>
					{remoteRange ? (
						<p
							className="flex min-w-0 items-center gap-1 font-mono text-[11px] text-muted-foreground tabular-nums"
							title={`Restricted to remote host ${remoteRange}`}
						>
							<GlobeIcon className="size-3 shrink-0" aria-hidden="true" />
							<span className="truncate">{remoteRange}</span>
						</p>
					) : null}
				</div>
			</TableCell>

			<TableCell className="px-4 py-3">
				<Badge
					variant={rule.protocol === "both" ? "default" : "outline"}
					className="font-mono text-[11px]"
				>
					{formatPortForwardingProtocol(rule.protocol)}
				</Badge>
			</TableCell>

			<TableCell className="px-4 py-3">
				<div className="flex items-center gap-1.5 font-mono text-xs tabular-nums sm:text-sm">
					<span className={rule.enabled ? "text-foreground" : "text-muted-foreground"}>
						{externalRange}
					</span>
					<ArrowRightIcon className="size-3 shrink-0 text-muted-foreground" aria-hidden="true" />
					<span className="text-muted-foreground">{internalRange}</span>
				</div>
			</TableCell>

			<TableCell className="px-4 py-3">
				<div className="min-w-0 space-y-0.5">
					<div className="flex items-center gap-1.5">
						<span className="font-mono text-xs text-muted-foreground tabular-nums sm:text-sm">
							{rule.internalClient || "—"}
						</span>
						{rule.internalClient ? (
							<Tooltip>
								<TooltipTrigger asChild>
									<Button
										type="button"
										variant="ghost"
										size="icon-xs"
										aria-label={`Copy LAN IP ${rule.internalClient}`}
										onClick={() => void onCopyIp(copyKey, rule.internalClient)}
										className="shrink-0"
									>
										{isIpCopied ? (
											<CheckIcon className="size-3.5 text-status-online" aria-hidden="true" />
										) : (
											<CopyIcon className="size-3.5" aria-hidden="true" />
										)}
									</Button>
								</TooltipTrigger>
								<TooltipContent side="top">{isIpCopied ? "Copied IP" : "Copy IP"}</TooltipContent>
							</Tooltip>
						) : null}
					</div>
					{matchedDeviceLabel ? (
						<p
							className="flex max-w-44 min-w-0 items-center gap-1 text-xs text-muted-foreground"
							title={`Matched device: ${matchedDeviceLabel}`}
						>
							<LaptopIcon className="size-3 shrink-0" aria-hidden="true" />
							<span className="truncate">{matchedDeviceLabel}</span>
						</p>
					) : null}
				</div>
			</TableCell>

			<TableCell className="px-4 py-3">
				<div className="flex items-center gap-2">
					<Switch
						checked={rule.enabled}
						disabled={isToggling}
						onCheckedChange={(checked) => onToggleEnabled(rule, checked)}
						aria-label={`${rule.enabled ? "Disable" : "Enable"} rule ${ruleDisplayName}`}
					/>
					{isToggling ? (
						<Loader2Icon
							className="size-3.5 shrink-0 text-muted-foreground motion-safe:animate-spin"
							aria-hidden="true"
						/>
					) : null}
				</div>
			</TableCell>

			<TableCell className="px-4 py-3 text-right">
				<div className="flex items-center justify-end gap-1.5">
					<Tooltip>
						<TooltipTrigger asChild>
							<Button
								type="button"
								variant="ghost"
								size="icon-xs"
								disabled={isToggling}
								aria-label={`Edit rule ${ruleDisplayName}`}
								onClick={() => onEdit(rule)}
								className="shrink-0"
							>
								<PencilIcon className="size-3.5" aria-hidden="true" />
							</Button>
						</TooltipTrigger>
						<TooltipContent side="top">Edit rule</TooltipContent>
					</Tooltip>

					<Tooltip>
						<TooltipTrigger asChild>
							<Button
								type="button"
								variant="destructive-outline"
								size="icon-xs"
								disabled={isToggling}
								aria-label={`Delete rule ${ruleDisplayName}`}
								onClick={() => onRequestDelete(rule)}
								className="shrink-0"
							>
								<Trash2Icon className="size-3.5" aria-hidden="true" />
							</Button>
						</TooltipTrigger>
						<TooltipContent side="top">Delete rule</TooltipContent>
					</Tooltip>
				</div>
			</TableCell>
		</TableRow>
	);
}, arePortForwardingRowPropsEqual);
