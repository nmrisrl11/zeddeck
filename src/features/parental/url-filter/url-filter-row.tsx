import { memo } from "react";
import { CheckIcon, CopyIcon, PencilIcon, Trash2Icon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { TableCell, TableRow } from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { UrlFilterRule } from "@/types/router";

export interface UrlFilterRowProps {
	rule: UrlFilterRule;
	isUrlCopied: boolean;
	onCopyUrl: (key: string, url: string) => Promise<boolean>;
	onEdit: (rule: UrlFilterRule) => void;
	onRequestDelete: (rule: UrlFilterRule) => void;
}

function areUrlFilterRowPropsEqual(prev: UrlFilterRowProps, next: UrlFilterRowProps): boolean {
	return (
		prev.isUrlCopied === next.isUrlCopied &&
		prev.onCopyUrl === next.onCopyUrl &&
		prev.onEdit === next.onEdit &&
		prev.onRequestDelete === next.onRequestDelete &&
		prev.rule.id === next.rule.id &&
		prev.rule.name === next.rule.name &&
		prev.rule.url === next.rule.url
	);
}

export const UrlFilterRow = memo(function UrlFilterRow({
	rule,
	isUrlCopied,
	onCopyUrl,
	onEdit,
	onRequestDelete,
}: UrlFilterRowProps) {
	const displayName = rule.name.trim() || "Unnamed rule";

	return (
		<TableRow className="border-border hover:bg-muted/40">
			<TableCell className="max-w-52 min-w-36 px-4 py-3 whitespace-normal">
				<p title={displayName} className="truncate text-sm font-medium text-foreground">
					{displayName}
				</p>
			</TableCell>

			<TableCell className="max-w-72 min-w-44 px-4 py-3 whitespace-normal lg:max-w-96">
				<div className="flex min-w-0 items-center gap-1.5">
					<span
						title={rule.url}
						className="min-w-0 truncate font-mono text-xs text-muted-foreground sm:text-sm"
					>
						{rule.url}
					</span>
					{rule.url ? (
						<Tooltip>
							<TooltipTrigger asChild>
								<Button
									type="button"
									variant="ghost"
									size="icon-xs"
									aria-label={`Copy URL ${rule.url}`}
									onClick={() => void onCopyUrl(`url-filter:${rule.id}`, rule.url)}
									className="shrink-0"
								>
									{isUrlCopied ? (
										<CheckIcon className="size-3.5 text-status-online" aria-hidden="true" />
									) : (
										<CopyIcon className="size-3.5" aria-hidden="true" />
									)}
								</Button>
							</TooltipTrigger>
							<TooltipContent side="top">{isUrlCopied ? "Copied URL" : "Copy URL"}</TooltipContent>
						</Tooltip>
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
								aria-label={`Edit URL rule ${displayName}`}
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
								aria-label={`Delete URL rule ${displayName}`}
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
}, areUrlFilterRowPropsEqual);
