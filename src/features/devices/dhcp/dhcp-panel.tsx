import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import {
	AlertCircleIcon,
	LockIcon,
	NetworkIcon,
	PinIcon,
	PlusIcon,
	RefreshCwIcon,
	SearchIcon,
	SearchXIcon,
	XIcon,
} from "lucide-react";

import {
	isUnsupportedFeatureError,
	SuperadminAccountPhrase,
	UnsupportedCapabilityAlert,
} from "@/components/unsupported-capability-alert";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { DhcpDeleteDialog } from "@/features/devices/dhcp/dhcp-delete-dialog";
import { filterDhcpStaticLeases, formatLeaseCount } from "@/features/devices/dhcp/dhcp-helpers";
import { DhcpLeaseDialog } from "@/features/devices/dhcp/dhcp-lease-dialog";
import { DhcpLeaseRow } from "@/features/devices/dhcp/dhcp-lease-row";
import { DhcpPoolCard } from "@/features/devices/dhcp/dhcp-pool-card";
import { useCopyToClipboard } from "@/hooks/use-copy-to-clipboard";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { getDeviceLabel, useDeviceLabels } from "@/lib/device-labels";
import { formatCount, getRouterErrorGuidance } from "@/lib/formatters";
import { resolveRouterCapabilities } from "@/lib/router-capabilities";
import { cn } from "@/lib/utils";
import { useRouterStore } from "@/stores/router-store";
import type { ConnectedDevice, DhcpStaticLease } from "@/types/router";

const EMPTY_DEVICES: readonly ConnectedDevice[] = [];
const EMPTY_LEASES: readonly DhcpStaticLease[] = [];

export function DhcpPanel() {
	const routerInfo = useRouterStore((s) =>
		s.dashboard?.info
			? s.dashboard.info
			: s.connection.status === "connected"
				? s.connection.info
				: null,
	);
	const dhcpState = useRouterStore((s) => s.dhcpState);
	const status = useRouterStore((s) => s.dhcpStatus);
	const isRefreshing = useRouterStore((s) => s.isRefreshingDhcp);
	const storeError = useRouterStore((s) => s.dhcpError);
	const devices = useRouterStore((s) => s.dashboard?.devices ?? EMPTY_DEVICES);
	const refreshDhcpState = useRouterStore((s) => s.refreshDhcpState);
	const saveDhcpStaticLease = useRouterStore((s) => s.saveDhcpStaticLease);
	const deleteDhcpStaticLease = useRouterStore((s) => s.deleteDhcpStaticLease);

	const { labels } = useDeviceLabels();
	const { copiedKey, copy } = useCopyToClipboard();

	const [searchQuery, setSearchQuery] = useState("");
	const [dialogOpen, setDialogOpen] = useState(false);
	const [dialogSession, setDialogSession] = useState(0);
	const [editingLease, setEditingLease] = useState<DhcpStaticLease | null>(null);
	const [deletingLease, setDeletingLease] = useState<DhcpStaticLease | null>(null);
	const searchInputRef = useRef<HTMLInputElement>(null);

	const capabilities = resolveRouterCapabilities(routerInfo);
	const isFeatureUnsupported =
		!capabilities.dhcpStaticLeases || isUnsupportedFeatureError(storeError);

	useEffect(() => {
		if (!capabilities.dhcpStaticLeases) {
			return;
		}
		if (status === "idle") {
			void refreshDhcpState();
		}
	}, [capabilities.dhcpStaticLeases, status, refreshDhcpState]);

	const deferredQuery = useDeferredValue(useDebouncedValue(searchQuery, 180));
	const leases = dhcpState?.staticLeases ?? EMPTY_LEASES;
	const filteredLeases = useMemo(
		() => filterDhcpStaticLeases(leases, deferredQuery, labels),
		[leases, deferredQuery, labels],
	);

	const isUnsupported = !isFeatureUnsupported && status === "unsupported";
	const showInitialLoading =
		!isFeatureUnsupported && (status === "idle" || status === "loading") && dhcpState === null;
	const errorGuidance =
		!isFeatureUnsupported && status === "error" && storeError
			? getRouterErrorGuidance(storeError)
			: null;

	const handleRefresh = useCallback(() => {
		void refreshDhcpState({ force: true });
	}, [refreshDhcpState]);

	const handleOpenCreate = useCallback(() => {
		setEditingLease(null);
		setDialogSession((prev) => prev + 1);
		setDialogOpen(true);
	}, []);

	const handleOpenEdit = useCallback((lease: DhcpStaticLease) => {
		setEditingLease(lease);
		setDialogSession((prev) => prev + 1);
		setDialogOpen(true);
	}, []);

	const handleRequestDelete = useCallback((lease: DhcpStaticLease) => setDeletingLease(lease), []);

	return (
		<div className="space-y-4">
			<div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3.5">
				<div className="min-w-0 space-y-0.5">
					<div className="flex flex-wrap items-baseline gap-2">
						<h2 className="text-sm font-semibold text-foreground">DHCP &amp; Static Leases</h2>
						{!isFeatureUnsupported && status === "ready" ? (
							<span className="font-mono text-xs text-muted-foreground tabular-nums">
								{formatLeaseCount(leases.length)}
							</span>
						) : null}
					</div>
					<p className="text-xs text-muted-foreground">
						Inspect LAN DHCP pool settings and reserve permanent IPv4 addresses by MAC address.
					</p>
				</div>

				<div className="flex shrink-0 items-center gap-2">
					<Button
						type="button"
						variant="outline"
						size="sm"
						disabled={isFeatureUnsupported || isRefreshing}
						onClick={handleRefresh}
						aria-label="Refresh DHCP state"
					>
						<RefreshCwIcon
							className={cn("size-3.5", isRefreshing && "motion-safe:animate-spin")}
							aria-hidden="true"
						/>
						<span>Refresh</span>
					</Button>
					<Button
						type="button"
						size="sm"
						disabled={isFeatureUnsupported || isUnsupported || showInitialLoading}
						onClick={handleOpenCreate}
					>
						<PlusIcon className="size-4" aria-hidden="true" />
						<span>Add Reservation</span>
					</Button>
				</div>
			</div>

			{errorGuidance ? (
				<Alert variant="destructive" className="rounded-xl">
					<AlertCircleIcon className="size-4" aria-hidden="true" />
					<AlertTitle>{errorGuidance.title}</AlertTitle>
					<AlertDescription>{errorGuidance.description}</AlertDescription>
				</Alert>
			) : null}

			{isFeatureUnsupported ? (
				<UnsupportedCapabilityAlert
					feature="DHCP & Static Leases"
					adapterLabel={capabilities.adapterLabel}
					description={isUnsupportedFeatureError(storeError) ? storeError?.message : undefined}
				/>
			) : isUnsupported ? (
				<Card className="flex flex-col items-center justify-center rounded-xl border-border bg-card px-6 py-12 text-center shadow-none">
					<div className="mb-3 flex size-10 items-center justify-center rounded-lg border border-border bg-muted text-muted-foreground">
						<LockIcon className="size-5" aria-hidden="true" />
					</div>
					<h3 className="text-sm font-semibold text-foreground">Superadmin account required</h3>
					<p className="mt-1 max-w-md text-xs leading-relaxed text-muted-foreground">
						DHCP pool and static lease management requires signing in with{" "}
						<SuperadminAccountPhrase routerInfo={routerInfo} />.
					</p>
				</Card>
			) : showInitialLoading ? (
				<Card className="flex flex-col items-center justify-center rounded-xl border-border bg-card px-6 py-12 text-center shadow-none">
					<div className="mb-3 flex size-10 items-center justify-center rounded-lg border border-border bg-muted text-muted-foreground">
						<NetworkIcon className="size-5" aria-hidden="true" />
					</div>
					<h3 className="text-sm font-semibold text-foreground">Loading DHCP configuration…</h3>
					<p className="mt-1 max-w-sm text-xs text-muted-foreground">
						Fetching LAN pool configuration and static MAC-to-IP reservations from your router.
					</p>
				</Card>
			) : (
				<>
					{dhcpState ? <DhcpPoolCard pool={dhcpState.pool} /> : null}

					{leases.length === 0 ? (
						<Card className="flex flex-col items-center justify-center rounded-xl border-border bg-card px-6 py-12 text-center shadow-none">
							<div className="mb-3 flex size-10 items-center justify-center rounded-lg border border-border bg-muted text-muted-foreground">
								<PinIcon className="size-5" aria-hidden="true" />
							</div>
							<h3 className="text-sm font-semibold text-foreground">No static DHCP reservations</h3>
							<p className="mt-1 max-w-md text-xs text-muted-foreground">
								Reserve a permanent LAN IPv4 address for servers, printers, or smart home hubs so
								port forwarding and local bookmarks stay stable.
							</p>
							<Button type="button" size="sm" onClick={handleOpenCreate} className="mt-4">
								<PlusIcon className="size-4" aria-hidden="true" />
								<span>Add Reservation</span>
							</Button>
						</Card>
					) : (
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
										onChange={(event) => setSearchQuery(event.target.value)}
										placeholder="Filter by name, MAC, IP…"
										aria-label="Filter static DHCP leases"
										className="h-8 pr-7 pl-8 text-xs"
									/>
									{searchQuery ? (
										<Button
											type="button"
											variant="ghost"
											size="icon-xs"
											aria-label="Clear search"
											onClick={() => {
												setSearchQuery("");
												searchInputRef.current?.focus();
											}}
											className="absolute top-1/2 right-1 -translate-y-1/2"
										>
											<XIcon className="size-3" aria-hidden="true" />
										</Button>
									) : null}
								</div>
							</div>

							{filteredLeases.length === 0 ? (
								<Card className="flex flex-col items-center justify-center rounded-xl border-border bg-card px-6 py-10 text-center shadow-none">
									<div className="mb-3 flex size-10 items-center justify-center rounded-lg border border-border bg-muted text-muted-foreground">
										<SearchXIcon className="size-5" aria-hidden="true" />
									</div>
									<h3 className="text-sm font-semibold text-foreground">
										No matching DHCP reservations
									</h3>
									<Button
										type="button"
										variant="outline"
										size="sm"
										onClick={() => setSearchQuery("")}
										className="mt-3"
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
													Name
												</TableHead>
												<TableHead className="px-4 text-xs font-medium text-muted-foreground">
													MAC Address
												</TableHead>
												<TableHead className="px-4 text-xs font-medium text-muted-foreground">
													Reserved IP
												</TableHead>
												<TableHead className="px-4 text-right text-xs font-medium text-muted-foreground">
													Actions
												</TableHead>
											</TableRow>
										</TableHeader>
										<TableBody>
											{filteredLeases.map((lease) => (
												<DhcpLeaseRow
													key={lease.id}
													lease={lease}
													matchedNickname={getDeviceLabel(labels, lease.macAddress)}
													isMacCopied={copiedKey === `dhcp-mac:${lease.id}`}
													isIpCopied={copiedKey === `dhcp-ip:${lease.id}`}
													onCopy={copy}
													onEdit={handleOpenEdit}
													onRequestDelete={handleRequestDelete}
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
											{filteredLeases.length === leases.length
												? `Showing ${formatLeaseCount(leases.length)}`
												: `Showing ${formatCount(filteredLeases.length)} of ${formatLeaseCount(leases.length)}`}
										</span>
										<span>Device nicknames are matched locally by MAC address.</span>
									</div>
								</Card>
							)}
						</div>
					)}
				</>
			)}

			<span className="sr-only" role="status" aria-live="polite">
				{copiedKey?.startsWith("dhcp-mac:")
					? "MAC address copied to clipboard."
					: copiedKey?.startsWith("dhcp-ip:")
						? "IP address copied to clipboard."
						: ""}
			</span>

			<DhcpLeaseDialog
				key={`${editingLease?.id ?? "new"}-${dialogSession}`}
				open={dialogOpen}
				onOpenChange={setDialogOpen}
				lease={editingLease}
				existingLeases={leases}
				devices={devices}
				deviceLabels={labels}
				onSave={saveDhcpStaticLease}
			/>

			<DhcpDeleteDialog
				lease={deletingLease}
				onOpenChange={(nextOpen) => !nextOpen && setDeletingLease(null)}
				onConfirmDelete={deleteDhcpStaticLease}
			/>
		</div>
	);
}
