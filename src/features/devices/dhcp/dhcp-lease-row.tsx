import { memo } from "react";
import { CheckIcon, CopyIcon, LaptopIcon, PencilIcon, Trash2Icon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { TableCell, TableRow } from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { areDhcpLeasesEqual } from "@/features/devices/dhcp/dhcp-helpers";
import type { DhcpStaticLease } from "@/types/router";

export interface DhcpLeaseRowProps {
	lease: DhcpStaticLease;
	matchedNickname: string | undefined;
	isMacCopied: boolean;
	isIpCopied: boolean;
	onCopy: (key: string, value: string) => Promise<boolean>;
	onEdit: (lease: DhcpStaticLease) => void;
	onRequestDelete: (lease: DhcpStaticLease) => void;
}

function areDhcpLeaseRowPropsEqual(prev: DhcpLeaseRowProps, next: DhcpLeaseRowProps): boolean {
	return (
		prev.matchedNickname === next.matchedNickname &&
		prev.isMacCopied === next.isMacCopied &&
		prev.isIpCopied === next.isIpCopied &&
		prev.onCopy === next.onCopy &&
		prev.onEdit === next.onEdit &&
		prev.onRequestDelete === next.onRequestDelete &&
		areDhcpLeasesEqual(prev.lease, next.lease)
	);
}

export const DhcpLeaseRow = memo(function DhcpLeaseRow({
	lease,
	matchedNickname,
	isMacCopied,
	isIpCopied,
	onCopy,
	onEdit,
	onRequestDelete,
}: DhcpLeaseRowProps) {
	const displayName = lease.name.trim() || "Unnamed reservation";
	const showNickname =
		matchedNickname !== undefined && matchedNickname.toLowerCase() !== displayName.toLowerCase();

	return (
		<TableRow className="border-border hover:bg-muted/40">
			<TableCell className="max-w-60 min-w-40 px-4 py-3 whitespace-normal">
				<div className="max-w-56 min-w-0 space-y-0.5">
					<p title={displayName} className="truncate text-sm font-medium text-foreground">
						{displayName}
					</p>
					{showNickname ? (
						<p
							title={`Matched nickname: ${matchedNickname}`}
							className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground"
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
						{lease.macAddress || "—"}
					</span>
					{lease.macAddress ? (
						<Tooltip>
							<TooltipTrigger asChild>
								<Button
									type="button"
									variant="ghost"
									size="icon-xs"
									aria-label={`Copy MAC address ${lease.macAddress}`}
									onClick={() => void onCopy(`dhcp-mac:${lease.id}`, lease.macAddress)}
									className="shrink-0"
								>
									{isMacCopied ? (
										<CheckIcon className="size-3.5 text-status-online" aria-hidden="true" />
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
				<div className="flex items-center gap-1.5">
					<span className="font-mono text-xs font-medium text-foreground tabular-nums sm:text-sm">
						{lease.ipAddress || "—"}
					</span>
					{lease.ipAddress ? (
						<Tooltip>
							<TooltipTrigger asChild>
								<Button
									type="button"
									variant="ghost"
									size="icon-xs"
									aria-label={`Copy reserved IP ${lease.ipAddress}`}
									onClick={() => void onCopy(`dhcp-ip:${lease.id}`, lease.ipAddress)}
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
			</TableCell>

			<TableCell className="px-4 py-3 text-right">
				<div className="flex items-center justify-end gap-1.5">
					<Tooltip>
						<TooltipTrigger asChild>
							<Button
								type="button"
								variant="ghost"
								size="icon-xs"
								aria-label={`Edit reservation ${displayName}`}
								onClick={() => onEdit(lease)}
								className="shrink-0"
							>
								<PencilIcon className="size-3.5" aria-hidden="true" />
							</Button>
						</TooltipTrigger>
						<TooltipContent side="top">Edit reservation</TooltipContent>
					</Tooltip>

					<Tooltip>
						<TooltipTrigger asChild>
							<Button
								type="button"
								variant="destructive-outline"
								size="icon-xs"
								aria-label={`Delete reservation ${displayName}`}
								onClick={() => onRequestDelete(lease)}
								className="shrink-0"
							>
								<Trash2Icon className="size-3.5" aria-hidden="true" />
							</Button>
						</TooltipTrigger>
						<TooltipContent side="top">Delete reservation</TooltipContent>
					</Tooltip>
				</div>
			</TableCell>
		</TableRow>
	);
}, areDhcpLeaseRowPropsEqual);
