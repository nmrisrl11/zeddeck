import { memo } from "react";
import { CheckIcon, CopyIcon, LaptopIcon, PencilIcon, Trash2Icon } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { TableCell, TableRow } from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { getWifiBandMeta } from "@/lib/device-display";
import { cn } from "@/lib/utils";
import type { WifiBand, WlanMacFilterMode, WlanMacFilterRule } from "@/types/router";

export interface WlanMacRuleRowProps {
	rule: WlanMacFilterRule;
	band: WifiBand;
	policyMode: WlanMacFilterMode | undefined;
	matchedNickname: string | undefined;
	isMacCopied: boolean;
	onCopyMac: (key: string, macAddress: string) => Promise<boolean>;
	onEdit: (rule: WlanMacFilterRule) => void;
	onRequestDelete: (rule: WlanMacFilterRule) => void;
}

function areWlanMacRuleRowPropsEqual(
	prev: WlanMacRuleRowProps,
	next: WlanMacRuleRowProps,
): boolean {
	return (
		prev.band === next.band &&
		prev.policyMode === next.policyMode &&
		prev.matchedNickname === next.matchedNickname &&
		prev.isMacCopied === next.isMacCopied &&
		prev.onCopyMac === next.onCopyMac &&
		prev.onEdit === next.onEdit &&
		prev.onRequestDelete === next.onRequestDelete &&
		prev.rule.id === next.rule.id &&
		prev.rule.name === next.rule.name &&
		prev.rule.ssidId === next.rule.ssidId &&
		prev.rule.ssidAlias === next.rule.ssidAlias &&
		prev.rule.macAddress === next.rule.macAddress
	);
}

export const WlanMacRuleRow = memo(function WlanMacRuleRow({
	rule,
	band,
	policyMode,
	matchedNickname,
	isMacCopied,
	onCopyMac,
	onEdit,
	onRequestDelete,
}: WlanMacRuleRowProps) {
	const copyKey = `wlan-mac:${rule.id}`;
	const displayName = rule.name.trim() || "Unnamed rule";
	const bandMeta = getWifiBandMeta(band);
	const ssidLabel = rule.ssidAlias.trim() || rule.ssidId;

	return (
		<TableRow className="border-border hover:bg-muted/40">
			<TableCell className="max-w-64 min-w-44 px-4 py-3 whitespace-normal">
				<div className="max-w-60 min-w-0 space-y-0.5">
					<p
						title={displayName}
						className={cn(
							"min-w-0 truncate text-sm leading-snug font-medium",
							policyMode === "disabled" ? "text-muted-foreground" : "text-foreground",
						)}
					>
						{displayName}
					</p>
					{matchedNickname ? (
						<p
							className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground"
							title={`Matched device nickname: ${matchedNickname}`}
						>
							<LaptopIcon className="size-3 shrink-0" aria-hidden="true" />
							<span className="truncate">{matchedNickname}</span>
						</p>
					) : null}
				</div>
			</TableCell>

			<TableCell className="px-4 py-3">
				<div className="flex min-w-0 flex-wrap items-center gap-1.5">
					<Badge
						variant="outline"
						className={cn(
							"shrink-0 rounded-md font-mono text-[11px] font-medium",
							bandMeta.badgeClass,
						)}
					>
						{bandMeta.label}
					</Badge>
					<span title={ssidLabel} className="max-w-28 truncate font-mono text-xs text-foreground">
						{ssidLabel}
					</span>
					{policyMode === "disabled" ? (
						<Badge
							variant="outline"
							className="shrink-0 rounded-md border-border bg-muted/60 text-[11px] text-muted-foreground"
						>
							Filter off
						</Badge>
					) : null}
				</div>
			</TableCell>

			<TableCell className="px-4 py-3">
				<div className="flex items-center gap-1.5">
					<span className="font-mono text-xs text-muted-foreground tabular-nums sm:text-sm">
						{rule.macAddress || "—"}
					</span>
					{rule.macAddress ? (
						<Tooltip>
							<TooltipTrigger asChild>
								<Button
									type="button"
									variant="ghost"
									size="icon-xs"
									aria-label={`Copy MAC address ${rule.macAddress}`}
									onClick={() => void onCopyMac(copyKey, rule.macAddress)}
									className="shrink-0 text-muted-foreground transition-colors duration-150 hover:text-foreground"
								>
									{isMacCopied ? (
										<CheckIcon className="size-3.5 text-primary" aria-hidden="true" />
									) : (
										<CopyIcon className="size-3.5" aria-hidden="true" />
									)}
								</Button>
							</TooltipTrigger>
							<TooltipContent side="top">{isMacCopied ? "Copied MAC" : "Copy MAC"}</TooltipContent>
						</Tooltip>
					) : null}
				</div>
			</TableCell>

			<TableCell className="px-4 py-3 text-right">
				<div className="flex items-center justify-end gap-1">
					<Tooltip>
						<TooltipTrigger asChild>
							<Button
								type="button"
								variant="ghost"
								size="icon-xs"
								aria-label={`Edit MAC rule ${displayName}`}
								onClick={() => onEdit(rule)}
								className="shrink-0 text-muted-foreground transition-colors duration-150 hover:text-foreground"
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
								variant="ghost"
								size="icon-xs"
								aria-label={`Delete MAC rule ${displayName}`}
								onClick={() => onRequestDelete(rule)}
								className="shrink-0 text-muted-foreground transition-colors duration-150 hover:bg-destructive/15 hover:text-destructive"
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
}, areWlanMacRuleRowPropsEqual);
