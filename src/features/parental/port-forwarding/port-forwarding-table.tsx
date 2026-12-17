import { useRef } from "react";
import { SearchIcon, XIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatRuleCount } from "@/features/parental/scheduled-blocking/parental-schedule";
import {
	PORT_FORWARDING_FILTER_OPTIONS,
	type PortForwardingProtocolFilter,
} from "@/features/parental/port-forwarding/port-forwarding-helpers";
import { PortForwardingNoMatchesCard } from "@/features/parental/port-forwarding/port-forwarding-notices";
import { PortForwardingRow } from "@/features/parental/port-forwarding/port-forwarding-row";
import { formatCount } from "@/lib/formatters";
import { cn } from "@/lib/utils";
import type { PortForwardingRule } from "@/types/router";

export interface PortForwardingTableProps {
	totalCount: number;
	activeCount: number;
	rules: readonly PortForwardingRule[];
	searchQuery: string;
	protocolFilter: PortForwardingProtocolFilter;
	deviceLabelByIp: ReadonlyMap<string, string>;
	copiedKey: string | null;
	togglingIds: ReadonlySet<string>;
	onSearchChange: (value: string) => void;
	onProtocolFilterChange: (value: PortForwardingProtocolFilter) => void;
	onClearFilters: () => void;
	onCopyIp: (key: string, ipAddress: string) => Promise<boolean>;
	onToggleEnabled: (rule: PortForwardingRule, nextEnabled: boolean) => void;
	onEdit: (rule: PortForwardingRule) => void;
	onRequestDelete: (rule: PortForwardingRule) => void;
}

export function PortForwardingTable({
	totalCount,
	activeCount,
	rules,
	searchQuery,
	protocolFilter,
	deviceLabelByIp,
	copiedKey,
	togglingIds,
	onSearchChange,
	onProtocolFilterChange,
	onClearFilters,
	onCopyIp,
	onToggleEnabled,
	onEdit,
	onRequestDelete,
}: PortForwardingTableProps) {
	const searchInputRef = useRef<HTMLInputElement>(null);

	function handleClearSearch() {
		onSearchChange("");
		searchInputRef.current?.focus();
	}

	return (
		<div className="space-y-3">
			<div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card px-3.5 py-2.5">
				<div className="relative min-w-48 flex-1 sm:max-w-72">
					<SearchIcon
						className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
						aria-hidden="true"
					/>
					<Input
						ref={searchInputRef}
						type="text"
						role="searchbox"
						autoComplete="off"
						spellCheck={false}
						value={searchQuery}
						onChange={(event) => onSearchChange(event.target.value)}
						placeholder="Filter by name, IP, port…"
						aria-label="Filter port forwarding rules"
						className="h-8 pr-7 pl-8 text-xs"
					/>
					{searchQuery ? (
						<Button
							type="button"
							variant="ghost"
							size="icon-xs"
							aria-label="Clear search"
							onClick={handleClearSearch}
							className="absolute top-1/2 right-1 -translate-y-1/2"
						>
							<XIcon className="size-3" aria-hidden="true" />
						</Button>
					) : null}
				</div>

				<div
					role="group"
					aria-label="Filter by protocol"
					className="inline-flex items-center rounded-lg border border-border bg-muted p-0.5"
				>
					{PORT_FORWARDING_FILTER_OPTIONS.map((option) => {
						const active = protocolFilter === option.value;
						return (
							<button
								key={option.value}
								type="button"
								aria-pressed={active}
								onClick={() => onProtocolFilterChange(option.value)}
								className={cn(
									"shrink-0 rounded-md border px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-[color,background-color,border-color,box-shadow,transform] duration-150 ease-out focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none active:scale-[0.98] motion-reduce:active:scale-100",
									active
										? "border-border bg-card text-foreground shadow-2xs"
										: "border-transparent text-muted-foreground hover:text-foreground",
								)}
							>
								{option.label}
							</button>
						);
					})}
				</div>
			</div>

			{rules.length === 0 ? (
				<PortForwardingNoMatchesCard onClearFilters={onClearFilters} />
			) : (
				<Card className="gap-0 overflow-hidden rounded-xl border-border bg-card py-0 shadow-none">
					<Table>
						<TableHeader>
							<TableRow className="border-border hover:bg-transparent">
								<TableHead className="px-4 text-xs font-medium text-muted-foreground">
									Rule
								</TableHead>
								<TableHead className="px-4 text-xs font-medium text-muted-foreground">
									Protocol
								</TableHead>
								<TableHead className="px-4 text-xs font-medium text-muted-foreground">
									WAN → LAN Port
								</TableHead>
								<TableHead className="px-4 text-xs font-medium text-muted-foreground">
									LAN Client
								</TableHead>
								<TableHead className="px-4 text-xs font-medium text-muted-foreground">
									Enabled
								</TableHead>
								<TableHead className="px-4 text-right text-xs font-medium text-muted-foreground">
									Actions
								</TableHead>
							</TableRow>
						</TableHeader>
						<TableBody>
							{rules.map((rule) => (
								<PortForwardingRow
									key={rule.id}
									rule={rule}
									matchedDeviceLabel={deviceLabelByIp.get(rule.internalClient.trim())}
									isIpCopied={copiedKey === `pf-ip:${rule.id}`}
									isToggling={togglingIds.has(rule.id)}
									onCopyIp={onCopyIp}
									onToggleEnabled={onToggleEnabled}
									onEdit={onEdit}
									onRequestDelete={onRequestDelete}
								/>
							))}
						</TableBody>
					</Table>

					<div
						role="status"
						aria-live="polite"
						className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-muted/25 px-4 py-2 text-xs text-muted-foreground"
					>
						<span className="font-mono tabular-nums">
							{rules.length === totalCount
								? `Showing ${formatRuleCount(totalCount)} (${activeCount} active)`
								: `Showing ${formatCount(rules.length)} of ${formatRuleCount(totalCount)}`}
						</span>
						<span>Client device names are matched locally from connected LAN leases.</span>
					</div>
				</Card>
			)}
		</div>
	);
}
