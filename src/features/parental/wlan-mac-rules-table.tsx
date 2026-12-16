import { useRef } from "react";
import { PlusIcon, SearchIcon, SearchXIcon, ShieldCheckIcon, XIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatRuleCount } from "@/features/parental/parental-schedule";
import { inferRuleBand } from "@/features/parental/wlan-mac-helpers";
import { WlanMacRuleRow } from "@/features/parental/wlan-mac-rule-row";
import { getDeviceLabel } from "@/lib/device-labels";
import { formatCount } from "@/lib/formatters";
import type { WlanMacFilterPolicy, WlanMacFilterRule } from "@/types/router";

export interface WlanMacRulesTableProps {
	totalCount: number;
	rules: readonly WlanMacFilterRule[];
	policyById: ReadonlyMap<string, WlanMacFilterPolicy>;
	hasPolicies: boolean;
	searchQuery: string;
	deviceLabels: Record<string, string>;
	copiedKey: string | null;
	onSearchChange: (value: string) => void;
	onAddRule: () => void;
	onCopyMac: (key: string, macAddress: string) => Promise<boolean>;
	onEdit: (rule: WlanMacFilterRule) => void;
	onRequestDelete: (rule: WlanMacFilterRule) => void;
}

export function WlanMacRulesTable({
	totalCount,
	rules,
	policyById,
	hasPolicies,
	searchQuery,
	deviceLabels,
	copiedKey,
	onSearchChange,
	onAddRule,
	onCopyMac,
	onEdit,
	onRequestDelete,
}: WlanMacRulesTableProps) {
	const searchInputRef = useRef<HTMLInputElement>(null);

	function handleClearSearch() {
		onSearchChange("");
		searchInputRef.current?.focus();
	}

	return (
		<div className="space-y-4">
			<div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3">
				<div className="flex min-w-0 flex-wrap items-center gap-2">
					<h2 className="text-sm font-semibold text-foreground">MAC Filter Rules</h2>
					<span className="rounded-md border border-border bg-muted px-2 py-0.5 font-mono text-xs text-muted-foreground tabular-nums">
						{formatRuleCount(totalCount)}
					</span>
				</div>
				<div className="flex flex-1 flex-wrap items-center justify-end gap-2 sm:flex-initial">
					<div className="relative min-w-44 flex-1 sm:w-56 sm:flex-initial">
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
							placeholder="Filter by name, MAC, SSID…"
							aria-label="Filter Wi-Fi MAC rules"
							className="h-8 rounded-md border-border bg-background pr-7 pl-8 text-xs"
						/>
						{searchQuery ? (
							<Button
								type="button"
								variant="ghost"
								size="icon-xs"
								aria-label="Clear search"
								onClick={handleClearSearch}
								className="absolute top-1/2 right-1 -translate-y-1/2 text-muted-foreground hover:text-foreground"
							>
								<XIcon className="size-3" aria-hidden="true" />
							</Button>
						) : null}
					</div>
					<Button
						type="button"
						size="sm"
						disabled={!hasPolicies}
						onClick={onAddRule}
						className="shrink-0 transition-colors duration-150"
					>
						<PlusIcon className="size-4" aria-hidden="true" />
						<span>Add MAC Rule</span>
					</Button>
				</div>
			</div>

			{totalCount === 0 ? (
				<Card className="flex flex-col items-center justify-center rounded-xl border-border bg-card px-6 py-10 text-center shadow-none">
					<div className="mb-3 flex size-10 items-center justify-center rounded-lg border border-border bg-muted text-muted-foreground">
						<ShieldCheckIcon className="size-5" aria-hidden="true" />
					</div>
					<h3 className="text-sm font-semibold text-foreground">No Wi-Fi MAC filter rules</h3>
					<p className="mt-1 max-w-md text-xs text-muted-foreground">
						Add a device MAC address to enforce Black List blocking or White List access on your
						2.4G and 5G networks.
					</p>
				</Card>
			) : rules.length === 0 ? (
				<Card className="flex flex-col items-center justify-center rounded-xl border-border bg-card px-6 py-10 text-center shadow-none">
					<div className="mb-3 flex size-10 items-center justify-center rounded-lg border border-border bg-muted text-muted-foreground">
						<SearchXIcon className="size-5" aria-hidden="true" />
					</div>
					<h3 className="text-sm font-semibold text-foreground">No matching MAC rules</h3>
					<Button
						type="button"
						variant="outline"
						size="sm"
						onClick={() => onSearchChange("")}
						className="mt-3 rounded-lg border-border"
					>
						Clear search
					</Button>
				</Card>
			) : (
				<Card className="gap-0 overflow-hidden rounded-xl border-border bg-card py-0 shadow-none">
					<Table>
						<TableHeader>
							<TableRow className="border-border hover:bg-transparent">
								<TableHead className="px-4 text-xs font-medium text-muted-foreground">
									Rule
								</TableHead>
								<TableHead className="px-4 text-xs font-medium text-muted-foreground">
									SSID
								</TableHead>
								<TableHead className="px-4 text-xs font-medium text-muted-foreground">
									MAC Address
								</TableHead>
								<TableHead className="px-4 text-right text-xs font-medium text-muted-foreground">
									Actions
								</TableHead>
							</TableRow>
						</TableHeader>
						<TableBody>
							{rules.map((rule) => (
								<WlanMacRuleRow
									key={rule.id}
									rule={rule}
									band={inferRuleBand(rule, policyById)}
									policyMode={policyById.get(rule.ssidId)?.mode}
									matchedNickname={getDeviceLabel(deviceLabels, rule.macAddress)}
									isMacCopied={copiedKey === `wlan-mac:${rule.id}`}
									onCopyMac={onCopyMac}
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
								? `Showing ${formatRuleCount(totalCount)}`
								: `Showing ${formatCount(rules.length)} of ${formatRuleCount(totalCount)}`}
						</span>
						<span>Matched device nicknames are resolved locally by MAC address.</span>
					</div>
				</Card>
			)}
		</div>
	);
}
