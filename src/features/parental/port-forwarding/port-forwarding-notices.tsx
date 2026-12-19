import {
	AlertTriangleIcon,
	ArrowLeftRightIcon,
	LockIcon,
	PlusIcon,
	SearchXIcon,
} from "lucide-react";

import { SuperadminAccountPhrase } from "@/components/unsupported-capability-alert";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
	formatPortForwardingProtocol,
	formatPortRange,
	type CgnatWanMatch,
} from "@/features/parental/port-forwarding/port-forwarding-helpers";
import type { PortForwardingRule, RouterInfo } from "@/types/router";

export interface CgnatCautionNoticeProps {
	wan: CgnatWanMatch;
}

export function CgnatCautionNotice({ wan }: CgnatCautionNoticeProps) {
	return (
		<Alert variant="caution">
			<AlertTriangleIcon aria-hidden="true" />
			<AlertTitle>CGNAT detected on WAN uplink</AlertTitle>
			<AlertDescription>
				<span>
					Active WAN ({wan.wanName}) is assigned{" "}
					<span className="font-mono text-foreground tabular-nums">{wan.ipAddress}</span> inside the
					RFC 6598 Carrier-Grade NAT range (<span className="font-mono">100.64.0.0/10</span>).
					Inbound internet connections will not reach forwarded ports unless your ISP assigns a
					public IPv4 address.
				</span>
			</AlertDescription>
		</Alert>
	);
}

export function PortForwardingUnsupportedCard({ routerInfo }: { routerInfo?: RouterInfo | null }) {
	return (
		<Card className="flex flex-col items-center justify-center rounded-xl border-border bg-card px-6 py-12 text-center shadow-none">
			<div className="mb-3 flex size-10 items-center justify-center rounded-lg border border-border bg-muted text-muted-foreground">
				<LockIcon className="size-5" aria-hidden="true" />
			</div>
			<h3 className="text-sm font-semibold text-foreground">Superadmin account required</h3>
			<p className="mt-1 max-w-md text-xs leading-relaxed text-muted-foreground">
				Port Forwarding requires signing in with <SuperadminAccountPhrase routerInfo={routerInfo} />
				. Standard <span className="font-mono text-foreground">admin</span> sessions do not have
				permission to view or edit NAT forwarding rules.
			</p>
			<p className="mt-2 max-w-md text-xs text-muted-foreground">
				Disconnect and reconnect with a superadmin account to manage port forwarding rules.
			</p>
		</Card>
	);
}

export function PortForwardingLoadingCard() {
	return (
		<Card className="flex flex-col items-center justify-center rounded-xl border-border bg-card px-6 py-12 text-center shadow-none">
			<div className="mb-3 flex size-10 items-center justify-center rounded-lg border border-border bg-muted text-muted-foreground">
				<ArrowLeftRightIcon className="size-5" aria-hidden="true" />
			</div>
			<h3 className="text-sm font-semibold text-foreground">Loading port forwarding rules…</h3>
			<p className="mt-1 max-w-sm text-xs text-muted-foreground">
				Fetching NAT port forwarding entries from your local router.
			</p>
		</Card>
	);
}

export interface PortForwardingEmptyCardProps {
	onAddRule: () => void;
}

export function PortForwardingEmptyCard({ onAddRule }: PortForwardingEmptyCardProps) {
	return (
		<Card className="flex flex-col items-center justify-center rounded-xl border-border bg-card px-6 py-12 text-center shadow-none">
			<div className="mb-3 flex size-10 items-center justify-center rounded-lg border border-border bg-muted text-muted-foreground">
				<ArrowLeftRightIcon className="size-5" aria-hidden="true" />
			</div>
			<h3 className="text-sm font-semibold text-foreground">No port forwarding rules</h3>
			<p className="mt-1 max-w-md text-xs text-muted-foreground">
				Add a NAT port forwarding rule to route inbound WAN TCP or UDP traffic to a specific device
				on your local network.
			</p>
			<Button type="button" size="sm" onClick={onAddRule} className="mt-4">
				<PlusIcon className="size-4" aria-hidden="true" />
				<span>Add Rule</span>
			</Button>
		</Card>
	);
}

export interface PortForwardingNoMatchesCardProps {
	onClearFilters: () => void;
}

export function PortForwardingNoMatchesCard({ onClearFilters }: PortForwardingNoMatchesCardProps) {
	return (
		<Card className="flex flex-col items-center justify-center rounded-xl border-border bg-card px-6 py-10 text-center shadow-none">
			<div className="mb-3 flex size-10 items-center justify-center rounded-lg border border-border bg-muted text-muted-foreground">
				<SearchXIcon className="size-5" aria-hidden="true" />
			</div>
			<h3 className="text-sm font-semibold text-foreground">No matching port forwarding rules</h3>
			<Button type="button" variant="outline" size="sm" onClick={onClearFilters} className="mt-3">
				Clear filters
			</Button>
		</Card>
	);
}

export interface PortForwardingConflictNoticeProps {
	conflictingRule: PortForwardingRule;
}

export function PortForwardingConflictNotice({
	conflictingRule,
}: PortForwardingConflictNoticeProps) {
	return (
		<div className="border-t border-border/70 pt-3">
			<Alert variant="caution">
				<AlertTriangleIcon aria-hidden="true" />
				<AlertTitle>External port conflict detected</AlertTitle>
				<AlertDescription>
					<span>
						Overlaps with{" "}
						<span className="font-medium text-foreground">
							{conflictingRule.name.trim() || "Unnamed rule"}
						</span>{" "}
						({formatPortForwardingProtocol(conflictingRule.protocol)}{" "}
						<span className="font-mono tabular-nums">
							{formatPortRange(conflictingRule.externalPortStart, conflictingRule.externalPortEnd)}
						</span>
						). The router may reject or ignore overlapping rules.
					</span>
				</AlertDescription>
			</Alert>
		</div>
	);
}
