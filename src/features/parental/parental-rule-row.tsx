import { memo } from "react";
import { CheckIcon, CopyIcon, LaptopIcon, Loader2Icon, PencilIcon, Trash2Icon } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { TableCell, TableRow } from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { ParentalRuleScheduleBadge } from "@/features/parental/parental-rule-fields";
import {
	areParentalRulesEqual,
	formatRuleActionLabel,
} from "@/features/parental/parental-schedule";
import { cn } from "@/lib/utils";
import type { ParentalControlRule } from "@/types/router";

export interface ParentalRuleRowProps {
	rule: ParentalControlRule;
	matchedNickname: string | undefined;
	isMacCopied: boolean;
	isToggling: boolean;
	onCopyMac: (key: string, macAddress: string) => Promise<boolean>;
	onToggleEnabled: (rule: ParentalControlRule, nextEnabled: boolean) => void;
	onEdit: (rule: ParentalControlRule) => void;
	onRequestDelete: (rule: ParentalControlRule) => void;
}

function areParentalRuleRowPropsEqual(
	prev: ParentalRuleRowProps,
	next: ParentalRuleRowProps,
): boolean {
	return (
		prev.matchedNickname === next.matchedNickname &&
		prev.isMacCopied === next.isMacCopied &&
		prev.isToggling === next.isToggling &&
		prev.onCopyMac === next.onCopyMac &&
		prev.onToggleEnabled === next.onToggleEnabled &&
		prev.onEdit === next.onEdit &&
		prev.onRequestDelete === next.onRequestDelete &&
		areParentalRulesEqual(prev.rule, next.rule)
	);
}

export const ParentalRuleRow = memo(function ParentalRuleRow({
	rule,
	matchedNickname,
	isMacCopied,
	isToggling,
	onCopyMac,
	onToggleEnabled,
	onEdit,
	onRequestDelete,
}: ParentalRuleRowProps) {
	const copyKey = `rule-mac:${rule.id}`;
	const ruleDisplayName = rule.name.trim() || "Unnamed rule";

	return (
		<TableRow className="border-border hover:bg-muted/40">
			<TableCell className="max-w-64 min-w-44 px-4 py-3 whitespace-normal">
				<div className="max-w-60 min-w-0 space-y-0.5">
					<div className="flex min-w-0 items-center gap-2">
						<p
							className={cn(
								"min-w-0 truncate text-sm leading-snug font-medium",
								rule.enabled ? "text-foreground" : "text-muted-foreground",
							)}
							title={ruleDisplayName}
						>
							{ruleDisplayName}
						</p>
						{rule.action !== "block_internet" ? (
							<Badge
								variant="outline"
								className="max-w-28 min-w-0 shrink-0 justify-start rounded-md border-border bg-muted/60 font-mono text-[11px] text-muted-foreground"
								title={formatRuleActionLabel(rule.action)}
							>
								<span className="truncate">{formatRuleActionLabel(rule.action)}</span>
							</Badge>
						) : null}
					</div>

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

			<TableCell className="px-4 py-3">
				<ParentalRuleScheduleBadge rule={rule} />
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
				<div className="flex items-center justify-end gap-1">
					<Tooltip>
						<TooltipTrigger asChild>
							<Button
								type="button"
								variant="ghost"
								size="icon-xs"
								disabled={isToggling}
								aria-label={`Edit rule ${ruleDisplayName}`}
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
								disabled={isToggling}
								aria-label={`Delete rule ${ruleDisplayName}`}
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
}, areParentalRuleRowPropsEqual);
