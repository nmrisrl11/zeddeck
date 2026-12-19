import { useCallback, useDeferredValue, useMemo, useState } from "react";
import { AlertCircleIcon, WifiIcon, XIcon } from "lucide-react";

import {
	isUnsupportedFeatureError,
	UnsupportedCapabilityAlert,
} from "@/components/unsupported-capability-alert";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { WlanMacDeleteDialog } from "@/features/parental/mac-filter/wlan-mac-delete-dialog";
import { WlanMacPolicySection } from "@/features/parental/mac-filter/wlan-mac-policy-section";
import { WlanMacRuleDialog } from "@/features/parental/mac-filter/wlan-mac-rule-dialog";
import { WlanMacRulesTable } from "@/features/parental/mac-filter/wlan-mac-rules-table";
import { useCopyToClipboard } from "@/hooks/use-copy-to-clipboard";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { getDeviceLabel, useDeviceLabels } from "@/lib/device-labels";
import { getRouterErrorGuidance } from "@/lib/formatters";
import { resolveRouterCapabilities } from "@/lib/router-capabilities";
import { useRouterStore } from "@/stores/router-store";
import type {
	ConnectedDevice,
	RouterErrorPayload,
	WifiNetwork,
	WlanMacFilterMode,
	WlanMacFilterPolicy,
	WlanMacFilterRule,
} from "@/types/router";

const EMPTY_DEVICES: readonly ConnectedDevice[] = [];
const EMPTY_WIFI: readonly WifiNetwork[] = [];
const EMPTY_POLICIES: readonly WlanMacFilterPolicy[] = [];
const EMPTY_RULES: readonly WlanMacFilterRule[] = [];

export function WlanMacFilterPanel() {
	const routerInfo = useRouterStore((state) =>
		state.dashboard?.info
			? state.dashboard.info
			: state.connection.status === "connected"
				? state.connection.info
				: null,
	);
	const wlanMacFilter = useRouterStore((state) => state.wlanMacFilter);
	const devices = useRouterStore((state) => state.dashboard?.devices ?? EMPTY_DEVICES);
	const wifiNetworks = useRouterStore((state) => state.dashboard?.wifi ?? EMPTY_WIFI);
	const setWlanMacFilterPolicy = useRouterStore((state) => state.setWlanMacFilterPolicy);
	const saveWlanMacFilterRule = useRouterStore((state) => state.saveWlanMacFilterRule);
	const deleteWlanMacFilterRule = useRouterStore((state) => state.deleteWlanMacFilterRule);

	const { labels } = useDeviceLabels();
	const { copiedKey, copy } = useCopyToClipboard();

	const [searchQuery, setSearchQuery] = useState("");
	const [dialogOpen, setDialogOpen] = useState(false);
	const [dialogSession, setDialogSession] = useState(0);
	const [editingRule, setEditingRule] = useState<WlanMacFilterRule | null>(null);
	const [deletingRule, setDeletingRule] = useState<WlanMacFilterRule | null>(null);
	const [updatingSsidId, setUpdatingSsidId] = useState<string | null>(null);
	const [inlineError, setInlineError] = useState<RouterErrorPayload | null>(null);

	const deferredQuery = useDeferredValue(useDebouncedValue(searchQuery, 180));
	const policies = wlanMacFilter?.policies ?? EMPTY_POLICIES;
	const rules = wlanMacFilter?.rules ?? EMPTY_RULES;

	const policyById = useMemo(() => new Map(policies.map((p) => [p.ssidId, p])), [policies]);

	const filteredRules = useMemo(() => {
		const q = deferredQuery.trim().toLowerCase();
		if (!q) return rules;
		return rules.filter((rule) => {
			const nickname = getDeviceLabel(labels, rule.macAddress);
			return (
				rule.name.toLowerCase().includes(q) ||
				rule.macAddress.toLowerCase().includes(q) ||
				rule.ssidAlias.toLowerCase().includes(q) ||
				(nickname !== undefined && nickname.toLowerCase().includes(q))
			);
		});
	}, [rules, deferredQuery, labels]);

	const handleChangePolicy = useCallback(
		async (ssidId: string, mode: WlanMacFilterMode) => {
			setUpdatingSsidId(ssidId);
			setInlineError(null);
			const err = await setWlanMacFilterPolicy(ssidId, mode);
			if (err) setInlineError(err);
			setUpdatingSsidId((current) => (current === ssidId ? null : current));
		},
		[setWlanMacFilterPolicy],
	);

	function handleOpenCreate() {
		setEditingRule(null);
		setDialogSession((prev) => prev + 1);
		setDialogOpen(true);
	}

	const handleOpenEdit = useCallback((rule: WlanMacFilterRule) => {
		setEditingRule(rule);
		setDialogSession((prev) => prev + 1);
		setDialogOpen(true);
	}, []);

	const handleRequestDelete = useCallback((rule: WlanMacFilterRule) => setDeletingRule(rule), []);

	const capabilities = resolveRouterCapabilities(routerInfo);
	const inlineErrorGuidance =
		inlineError && !isUnsupportedFeatureError(inlineError)
			? getRouterErrorGuidance(inlineError)
			: null;

	if (!capabilities.wlanMacFilter) {
		return (
			<UnsupportedCapabilityAlert
				feature="Wi-Fi MAC Filtering"
				adapterLabel={capabilities.adapterLabel}
			/>
		);
	}

	if (wlanMacFilter === null) {
		return (
			<Card className="flex flex-col items-center justify-center rounded-xl border-border bg-card px-6 py-12 text-center shadow-none">
				<div className="mb-3 flex size-10 items-center justify-center rounded-lg border border-border bg-muted text-muted-foreground">
					<WifiIcon className="size-5" aria-hidden="true" />
				</div>
				<h2 className="text-sm font-semibold text-foreground">Loading Wi-Fi MAC filter…</h2>
				<p className="mt-1 max-w-sm text-xs text-muted-foreground">
					Fetching per-SSID access control policies and MAC filter rules from your router.
				</p>
			</Card>
		);
	}

	return (
		<div className="space-y-4">
			{isUnsupportedFeatureError(inlineError) ? (
				<UnsupportedCapabilityAlert
					feature="Wi-Fi MAC Filtering"
					adapterLabel={capabilities.adapterLabel}
					description={inlineError?.message}
				/>
			) : inlineErrorGuidance ? (
				<Alert variant="destructive" className="rounded-xl">
					<AlertCircleIcon className="size-4" aria-hidden="true" />
					<AlertTitle className="flex items-center justify-between gap-2">
						<span>{inlineErrorGuidance.title}</span>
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
					</AlertTitle>
					<AlertDescription>{inlineErrorGuidance.description}</AlertDescription>
				</Alert>
			) : null}

			<WlanMacPolicySection
				policies={policies}
				rules={rules}
				wifiNetworks={wifiNetworks}
				updatingSsidId={updatingSsidId}
				onChangePolicy={handleChangePolicy}
			/>

			<WlanMacRulesTable
				totalCount={rules.length}
				rules={filteredRules}
				policyById={policyById}
				hasPolicies={policies.length > 0}
				searchQuery={searchQuery}
				deviceLabels={labels}
				copiedKey={copiedKey}
				onSearchChange={setSearchQuery}
				onAddRule={handleOpenCreate}
				onCopyMac={copy}
				onEdit={handleOpenEdit}
				onRequestDelete={handleRequestDelete}
			/>

			<span className="sr-only" role="status" aria-live="polite">
				{copiedKey?.startsWith("wlan-mac:") ? "MAC address copied to clipboard." : ""}
			</span>
			<WlanMacRuleDialog
				key={`${editingRule?.id ?? "new"}-${dialogSession}`}
				open={dialogOpen}
				onOpenChange={setDialogOpen}
				rule={editingRule}
				policies={policies}
				wifiNetworks={wifiNetworks}
				devices={devices}
				deviceLabels={labels}
				onSaveRule={saveWlanMacFilterRule}
			/>
			<WlanMacDeleteDialog
				rule={deletingRule}
				onOpenChange={(nextOpen) => !nextOpen && setDeletingRule(null)}
				onConfirmDelete={deleteWlanMacFilterRule}
			/>
		</div>
	);
}
