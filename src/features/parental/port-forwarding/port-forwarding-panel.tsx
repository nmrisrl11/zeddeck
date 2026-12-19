import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { AlertCircleIcon, PlusIcon, RefreshCwIcon, XIcon } from "lucide-react";

import {
	isUnsupportedFeatureError,
	UnsupportedCapabilityAlert,
} from "@/components/unsupported-capability-alert";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { formatRuleCount } from "@/features/parental/scheduled-blocking/parental-schedule";
import { PortForwardingDeleteDialog } from "@/features/parental/port-forwarding/port-forwarding-delete-dialog";
import { PortForwardingDialog } from "@/features/parental/port-forwarding/port-forwarding-dialog";
import {
	filterPortForwardingRules,
	findActiveCgnatWan,
	type PortForwardingProtocolFilter,
	toPortForwardingPayload,
} from "@/features/parental/port-forwarding/port-forwarding-helpers";
import {
	CgnatCautionNotice,
	PortForwardingEmptyCard,
	PortForwardingLoadingCard,
	PortForwardingUnsupportedCard,
} from "@/features/parental/port-forwarding/port-forwarding-notices";
import { PortForwardingTable } from "@/features/parental/port-forwarding/port-forwarding-table";
import { useCopyToClipboard } from "@/hooks/use-copy-to-clipboard";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { getDeviceLabel, useDeviceLabels } from "@/lib/device-labels";
import { getRouterErrorGuidance } from "@/lib/formatters";
import { resolveRouterCapabilities } from "@/lib/router-capabilities";
import { cn } from "@/lib/utils";
import { useRouterStore } from "@/stores/router-store";
import type { ConnectedDevice, PortForwardingRule, RouterErrorPayload } from "@/types/router";

const EMPTY_DEVICES: readonly ConnectedDevice[] = [];

export function PortForwardingPanel() {
	const routerInfo = useRouterStore((state) =>
		state.dashboard?.info
			? state.dashboard.info
			: state.connection.status === "connected"
				? state.connection.info
				: null,
	);
	const rules = useRouterStore((state) => state.portForwardingRules);
	const status = useRouterStore((state) => state.portForwardingStatus);
	const isRefreshing = useRouterStore((state) => state.isRefreshingPortForwarding);
	const storeError = useRouterStore((state) => state.portForwardingError);
	const networkTelemetry = useRouterStore((state) => state.networkTelemetry);
	const devices = useRouterStore((state) => state.dashboard?.devices ?? EMPTY_DEVICES);
	const refreshPortForwardingRules = useRouterStore((state) => state.refreshPortForwardingRules);
	const savePortForwardingRule = useRouterStore((state) => state.savePortForwardingRule);
	const deletePortForwardingRule = useRouterStore((state) => state.deletePortForwardingRule);

	const { labels } = useDeviceLabels();
	const { copiedKey, copy } = useCopyToClipboard();

	const [searchQuery, setSearchQuery] = useState("");
	const [protocolFilter, setProtocolFilter] = useState<PortForwardingProtocolFilter>("all");
	const [dialogOpen, setDialogOpen] = useState(false);
	const [dialogSession, setDialogSession] = useState(0);
	const [editingRule, setEditingRule] = useState<PortForwardingRule | null>(null);
	const [deletingRule, setDeletingRule] = useState<PortForwardingRule | null>(null);
	const [togglingIds, setTogglingIds] = useState<ReadonlySet<string>>(() => new Set());
	const [inlineError, setInlineError] = useState<RouterErrorPayload | null>(null);
	const togglingIdsRef = useRef<Set<string>>(new Set());

	const capabilities = resolveRouterCapabilities(routerInfo);

	useEffect(() => {
		if (!capabilities.portForwarding) {
			return;
		}
		if (status === "idle") {
			void refreshPortForwardingRules();
		}
	}, [capabilities.portForwarding, status, refreshPortForwardingRules]);

	const deferredQuery = useDeferredValue(useDebouncedValue(searchQuery, 180));

	const deviceLabelByIp = useMemo(() => {
		const map = new Map<string, string>();
		for (const device of devices) {
			const ip = device.ipAddress.trim();
			if (!ip || map.has(ip)) continue;
			const resolved = getDeviceLabel(labels, device.macAddress) || device.hostname.trim();
			if (resolved) map.set(ip, resolved);
		}
		return map;
	}, [devices, labels]);

	const activeCount = useMemo(
		() => rules.reduce((count, rule) => (rule.enabled ? count + 1 : count), 0),
		[rules],
	);

	const filteredRules = useMemo(
		() => filterPortForwardingRules(rules, protocolFilter, deferredQuery, deviceLabelByIp),
		[rules, protocolFilter, deferredQuery, deviceLabelByIp],
	);

	const cgnatWan = useMemo(() => findActiveCgnatWan(networkTelemetry), [networkTelemetry]);
	const activeError = inlineError ?? (status === "error" ? storeError : null);
	const isFeatureUnsupported =
		!capabilities.portForwarding || isUnsupportedFeatureError(activeError);
	const isUnsupported = !isFeatureUnsupported && status === "unsupported";
	const showInitialLoading =
		!isFeatureUnsupported && (status === "idle" || status === "loading") && rules.length === 0;
	const errorGuidance =
		!isFeatureUnsupported && activeError ? getRouterErrorGuidance(activeError) : null;

	const handleRefresh = useCallback(() => {
		setInlineError(null);
		void refreshPortForwardingRules({ force: true });
	}, [refreshPortForwardingRules]);

	const handleOpenCreate = useCallback(() => {
		setEditingRule(null);
		setDialogSession((prev) => prev + 1);
		setDialogOpen(true);
	}, []);

	const handleOpenEdit = useCallback((rule: PortForwardingRule) => {
		setEditingRule(rule);
		setDialogSession((prev) => prev + 1);
		setDialogOpen(true);
	}, []);

	const handleRequestDelete = useCallback((rule: PortForwardingRule) => setDeletingRule(rule), []);

	const handleClearFilters = useCallback(() => {
		setSearchQuery("");
		setProtocolFilter("all");
	}, []);

	const handleToggleEnabled = useCallback(
		(rule: PortForwardingRule, nextEnabled: boolean) => {
			if (togglingIdsRef.current.has(rule.id)) return;
			togglingIdsRef.current.add(rule.id);
			setTogglingIds(new Set(togglingIdsRef.current));
			setInlineError(null);

			void savePortForwardingRule(toPortForwardingPayload(rule, { enabled: nextEnabled })).then(
				(error) => {
					if (error && error.code !== "unsupportedPrivilege") setInlineError(error);
					togglingIdsRef.current.delete(rule.id);
					setTogglingIds(new Set(togglingIdsRef.current));
				},
			);
		},
		[savePortForwardingRule],
	);

	return (
		<div className="space-y-4">
			<div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3.5">
				<div className="min-w-0 space-y-0.5">
					<div className="flex flex-wrap items-baseline gap-2">
						<h2 className="text-sm font-semibold text-foreground">Port Forwarding</h2>
						{!isFeatureUnsupported && status === "ready" ? (
							<span className="font-mono text-xs text-muted-foreground tabular-nums">
								{formatRuleCount(rules.length)}
								{rules.length > 0 ? ` · ${activeCount} active` : ""}
							</span>
						) : null}
					</div>
					<p className="text-xs text-muted-foreground">
						Route external WAN TCP/UDP ports to specific private LAN devices on your router.
					</p>
				</div>

				<div className="flex shrink-0 items-center gap-2">
					<Button
						type="button"
						variant="outline"
						size="sm"
						disabled={isFeatureUnsupported || isRefreshing}
						onClick={handleRefresh}
						aria-label="Refresh port forwarding rules"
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
						<span>Add Rule</span>
					</Button>
				</div>
			</div>

			{!isFeatureUnsupported && !isUnsupported && cgnatWan ? (
				<CgnatCautionNotice wan={cgnatWan} />
			) : null}

			{errorGuidance ? (
				<Alert variant="destructive" className="rounded-xl">
					<AlertCircleIcon className="size-4" aria-hidden="true" />
					<AlertTitle className="flex items-center justify-between gap-2">
						<span>{errorGuidance.title}</span>
						{inlineError ? (
							<Button
								type="button"
								variant="ghost"
								size="icon-xs"
								aria-label="Dismiss error"
								onClick={() => setInlineError(null)}
								className="shrink-0"
							>
								<XIcon className="size-3.5" aria-hidden="true" />
							</Button>
						) : null}
					</AlertTitle>
					<AlertDescription>{errorGuidance.description}</AlertDescription>
				</Alert>
			) : null}

			{isFeatureUnsupported ? (
				<UnsupportedCapabilityAlert
					feature="Port Forwarding"
					adapterLabel={capabilities.adapterLabel}
					description={isUnsupportedFeatureError(activeError) ? activeError?.message : undefined}
				/>
			) : isUnsupported ? (
				<PortForwardingUnsupportedCard routerInfo={routerInfo} />
			) : showInitialLoading ? (
				<PortForwardingLoadingCard />
			) : rules.length === 0 ? (
				<PortForwardingEmptyCard onAddRule={handleOpenCreate} />
			) : (
				<PortForwardingTable
					totalCount={rules.length}
					activeCount={activeCount}
					rules={filteredRules}
					searchQuery={searchQuery}
					protocolFilter={protocolFilter}
					deviceLabelByIp={deviceLabelByIp}
					copiedKey={copiedKey}
					togglingIds={togglingIds}
					onSearchChange={setSearchQuery}
					onProtocolFilterChange={setProtocolFilter}
					onClearFilters={handleClearFilters}
					onCopyIp={copy}
					onToggleEnabled={handleToggleEnabled}
					onEdit={handleOpenEdit}
					onRequestDelete={handleRequestDelete}
				/>
			)}

			<span className="sr-only" role="status" aria-live="polite">
				{copiedKey?.startsWith("pf-ip:") ? "LAN IP address copied to clipboard." : ""}
			</span>

			<PortForwardingDialog
				key={`${editingRule?.id ?? "new"}-${dialogSession}`}
				open={dialogOpen}
				onOpenChange={setDialogOpen}
				rule={editingRule}
				existingRules={rules}
				devices={devices}
				deviceLabels={labels}
				onSave={savePortForwardingRule}
			/>

			<PortForwardingDeleteDialog
				rule={deletingRule}
				onOpenChange={(nextOpen) => !nextOpen && setDeletingRule(null)}
				onConfirmDelete={deletePortForwardingRule}
			/>
		</div>
	);
}
