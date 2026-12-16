import { useId, useMemo, useState } from "react";
import { ChevronDownIcon, ChevronUpIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { partitionWlanPolicies } from "@/features/parental/wlan-mac-helpers";
import { WlanMacPolicyRow } from "@/features/parental/wlan-mac-policy-row";
import { WlanMacWhitelistDialog } from "@/features/parental/wlan-mac-whitelist-dialog";
import type {
	WifiNetwork,
	WlanMacFilterMode,
	WlanMacFilterPolicy,
	WlanMacFilterRule,
} from "@/types/router";

export interface WlanMacPolicySectionProps {
	policies: readonly WlanMacFilterPolicy[];
	rules: readonly WlanMacFilterRule[];
	wifiNetworks: readonly WifiNetwork[];
	updatingSsidId: string | null;
	onChangePolicy: (ssidId: string, mode: WlanMacFilterMode) => Promise<void>;
}

export function WlanMacPolicySection({
	policies,
	rules,
	wifiNetworks,
	updatingSsidId,
	onChangePolicy,
}: WlanMacPolicySectionProps) {
	const [showSecondary, setShowSecondary] = useState(false);
	const [pendingWhitelist, setPendingWhitelist] = useState<WlanMacFilterPolicy | null>(null);
	const secondaryRegionId = useId();

	const { primary, secondary } = useMemo(
		() => partitionWlanPolicies(policies, wifiNetworks),
		[policies, wifiNetworks],
	);
	const essidById = useMemo(
		() => new Map(wifiNetworks.filter((n) => n.ssid.trim()).map((n) => [n.id, n.ssid.trim()])),
		[wifiNetworks],
	);
	const ruleCountBySsid = useMemo(() => {
		const map = new Map<string, number>();
		for (const rule of rules) map.set(rule.ssidId, (map.get(rule.ssidId) ?? 0) + 1);
		return map;
	}, [rules]);

	function handleSelectMode(policy: WlanMacFilterPolicy, mode: WlanMacFilterMode) {
		if (policy.mode === mode || updatingSsidId !== null) return;
		if (mode === "allow") {
			setPendingWhitelist(policy);
			return;
		}
		void onChangePolicy(policy.ssidId, mode);
	}

	function handleConfirmWhitelist() {
		if (!pendingWhitelist) return;
		const target = pendingWhitelist;
		setPendingWhitelist(null);
		void onChangePolicy(target.ssidId, "allow");
	}

	return (
		<Card className="gap-3 rounded-xl border-border bg-card p-4 shadow-none">
			<div className="flex flex-wrap items-center justify-between gap-2">
				<div className="min-w-0 space-y-0.5">
					<h2 className="text-sm font-semibold text-foreground">Per-SSID Filter Mode</h2>
					<p className="text-xs text-muted-foreground">
						Black List blocks matching MAC addresses from joining Wi-Fi; White List allows only
						listed MACs.
					</p>
				</div>
				{secondary.length > 0 ? (
					<Button
						type="button"
						variant="ghost"
						size="xs"
						aria-expanded={showSecondary}
						aria-controls={secondaryRegionId}
						onClick={() => setShowSecondary((prev) => !prev)}
						className="shrink-0 text-xs text-muted-foreground transition-colors duration-150 hover:text-foreground"
					>
						<span>
							{showSecondary
								? `Hide secondary ${secondary.length === 1 ? "SSID" : "SSIDs"}`
								: `Show ${secondary.length} secondary ${secondary.length === 1 ? "SSID" : "SSIDs"}`}
						</span>
						{showSecondary ? (
							<ChevronUpIcon className="size-3.5" aria-hidden="true" />
						) : (
							<ChevronDownIcon className="size-3.5" aria-hidden="true" />
						)}
					</Button>
				) : null}
			</div>

			{policies.length === 0 ? (
				<p className="rounded-lg border border-border bg-muted/25 px-3 py-2.5 text-xs text-muted-foreground">
					No configurable Wi-Fi SSID MAC filter policies were reported by your router.
				</p>
			) : (
				<div className="space-y-2.5">
					<div className="grid grid-cols-1 gap-2.5 xl:grid-cols-2">
						{primary.map((policy) => (
							<WlanMacPolicyRow
								key={policy.ssidId}
								policy={policy}
								essid={essidById.get(policy.ssidId)}
								ruleCount={ruleCountBySsid.get(policy.ssidId) ?? 0}
								isUpdating={updatingSsidId === policy.ssidId}
								onSelectMode={handleSelectMode}
							/>
						))}
					</div>
					{secondary.length > 0 ? (
						<div
							id={secondaryRegionId}
							hidden={!showSecondary}
							className="grid grid-cols-1 gap-2.5 border-t border-border pt-2.5 xl:grid-cols-2"
						>
							{secondary.map((policy) => (
								<WlanMacPolicyRow
									key={policy.ssidId}
									policy={policy}
									essid={essidById.get(policy.ssidId)}
									ruleCount={ruleCountBySsid.get(policy.ssidId) ?? 0}
									isUpdating={updatingSsidId === policy.ssidId}
									onSelectMode={handleSelectMode}
								/>
							))}
						</div>
					) : null}
				</div>
			)}

			<WlanMacWhitelistDialog
				policy={pendingWhitelist}
				ruleCount={pendingWhitelist ? (ruleCountBySsid.get(pendingWhitelist.ssidId) ?? 0) : 0}
				onCancel={() => setPendingWhitelist(null)}
				onConfirm={handleConfirmWhitelist}
			/>
		</Card>
	);
}
