import { useCallback, useDeferredValue, useMemo, useState } from "react";
import { LaptopIcon, SearchXIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { DeviceRow } from "@/features/devices/device-row";
import { type DeviceBandCounts, DevicesToolbar } from "@/features/devices/devices-toolbar";
import {
	buildActiveWlanBanRulesByMac,
	buildAllWlanRulesByMac,
	buildMacRuleMap,
	isDeviceBlockedByAny,
	QuickBlockDialog,
	type QuickBlockTarget,
} from "@/features/parental";
import { useCopyToClipboard } from "@/hooks/use-copy-to-clipboard";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { getDeviceLabel, normalizeMac, useDeviceLabels } from "@/lib/device-labels";
import { formatCount } from "@/lib/formatters";
import { useRouterStore } from "@/stores/router-store";
import type {
	ConnectedDevice,
	ParentalControlRule,
	WifiNetwork,
	WlanMacFilterPolicy,
	WlanMacFilterRule,
} from "@/types/router";

const EMPTY_DEVICES: readonly ConnectedDevice[] = [];
const EMPTY_RULES: readonly ParentalControlRule[] = [];
const EMPTY_WIFI: readonly WifiNetwork[] = [];
const EMPTY_POLICIES: readonly WlanMacFilterPolicy[] = [];
const EMPTY_WLAN_RULES: readonly WlanMacFilterRule[] = [];
const TABLE_COLUMNS = ["Device", "Interface", "IP Address", "MAC Address"] as const;

const formatDeviceCount = (count: number) =>
	count === 1 ? "1 device" : `${formatCount(count)} devices`;

export function DevicesView() {
	const devices = useRouterStore((s) => s.dashboard?.devices ?? EMPTY_DEVICES);
	const wifiNetworks = useRouterStore((s) => s.dashboard?.wifi ?? EMPTY_WIFI);
	const parentalControls = useRouterStore((s) => s.dashboard?.parentalControls ?? EMPTY_RULES);
	const wlanMacFilter = useRouterStore((s) => s.wlanMacFilter);
	const deviceBandFilter = useRouterStore((s) => s.deviceBandFilter);
	const setDeviceBandFilter = useRouterStore((s) => s.setDeviceBandFilter);
	const saveParentalControl = useRouterStore((s) => s.saveParentalControl);
	const saveWlanMacFilterRule = useRouterStore((s) => s.saveWlanMacFilterRule);
	const deleteWlanMacFilterRule = useRouterStore((s) => s.deleteWlanMacFilterRule);
	const setWlanMacFilterPolicy = useRouterStore((s) => s.setWlanMacFilterPolicy);

	const { labels, setLabel } = useDeviceLabels();
	const { copiedKey, copy } = useCopyToClipboard();
	const [searchQuery, setSearchQuery] = useState("");
	const [blockTarget, setBlockTarget] = useState<QuickBlockTarget | null>(null);
	const deferredQuery = useDeferredValue(useDebouncedValue(searchQuery, 180));

	const rulesByMac = useMemo(() => buildMacRuleMap(parentalControls), [parentalControls]);
	const activeWlanBanByMac = useMemo(
		() => buildActiveWlanBanRulesByMac(wlanMacFilter),
		[wlanMacFilter],
	);
	const allWlanRulesByMac = useMemo(() => buildAllWlanRulesByMac(wlanMacFilter), [wlanMacFilter]);

	const handleToggleBlock = useCallback(
		(
			device: ConnectedDevice,
			parentalRule: ParentalControlRule | undefined,
			wlanBanRules: readonly WlanMacFilterRule[] | undefined,
		) => {
			const mac = normalizeMac(device.macAddress);
			setBlockTarget({
				device,
				nickname: getDeviceLabel(labels, device.macAddress),
				existingParentalRule: parentalRule,
				existingWlanRules: allWlanRulesByMac.get(mac) ?? EMPTY_WLAN_RULES,
				activeWlanBanRules: wlanBanRules ?? EMPTY_WLAN_RULES,
				mode: isDeviceBlockedByAny(parentalRule, wlanBanRules) ? "unblock" : "block",
			});
		},
		[labels, allWlanRulesByMac],
	);

	const bandCounts = useMemo<DeviceBandCounts>(() => {
		const counts = { all: devices.length, wifi_5g: 0, wifi_24g: 0, lan: 0 };
		for (const d of devices) counts[d.interface] += 1;
		return counts;
	}, [devices]);

	const filteredDevices = useMemo(() => {
		const q = deferredQuery.trim().toLowerCase();
		return devices.filter((device) => {
			if (deviceBandFilter !== "all" && device.interface !== deviceBandFilter) return false;
			if (!q) return true;
			const nickname = getDeviceLabel(labels, device.macAddress);
			return (
				(nickname !== undefined && nickname.toLowerCase().includes(q)) ||
				device.hostname.toLowerCase().includes(q) ||
				device.ipAddress.toLowerCase().includes(q) ||
				device.macAddress.toLowerCase().includes(q)
			);
		});
	}, [devices, deviceBandFilter, deferredQuery, labels]);

	const hasActiveFilters = searchQuery.trim().length > 0 || deviceBandFilter !== "all";
	const hasDevices = devices.length > 0;

	return (
		<section aria-label="Connected devices" className="space-y-4">
			<DevicesToolbar
				searchQuery={searchQuery}
				onSearchChange={setSearchQuery}
				activeBand={deviceBandFilter}
				onBandChange={setDeviceBandFilter}
				counts={bandCounts}
			/>

			{filteredDevices.length === 0 ? (
				<Card className="flex flex-col items-center justify-center rounded-xl border-border bg-card px-6 py-12 text-center shadow-none">
					<div className="mb-3 flex size-10 items-center justify-center rounded-lg border border-border bg-muted text-muted-foreground">
						{hasDevices ? (
							<SearchXIcon className="size-5" aria-hidden="true" />
						) : (
							<LaptopIcon className="size-5" aria-hidden="true" />
						)}
					</div>
					<h2 className="text-sm font-semibold text-foreground">
						{hasDevices ? "No matching devices" : "No connected devices"}
					</h2>
					<p className="mt-1 max-w-sm text-xs text-muted-foreground">
						{hasDevices
							? "No connected clients match your current search or band filter."
							: "Your router is not reporting any active Wi-Fi or wired LAN clients right now."}
					</p>
					{hasDevices && hasActiveFilters ? (
						<Button
							type="button"
							variant="outline"
							size="sm"
							onClick={() => {
								setSearchQuery("");
								setDeviceBandFilter("all");
							}}
							className="mt-4 rounded-lg border-border"
						>
							Clear filters
						</Button>
					) : null}
				</Card>
			) : (
				<Card className="gap-0 overflow-hidden rounded-xl border-border bg-card py-0 shadow-none">
					<Table>
						<TableHeader>
							<TableRow className="border-border hover:bg-transparent">
								{TABLE_COLUMNS.map((col) => (
									<TableHead key={col} className="px-3 text-xs font-medium text-muted-foreground">
										{col}
									</TableHead>
								))}
								<TableHead className="px-3 text-right text-xs font-medium text-muted-foreground">
									Access
								</TableHead>
							</TableRow>
						</TableHeader>
						<TableBody>
							{filteredDevices.map((device) => {
								const normalized = normalizeMac(device.macAddress);
								return (
									<DeviceRow
										key={device.id}
										device={device}
										nickname={getDeviceLabel(labels, device.macAddress)}
										parentalRule={rulesByMac.get(normalized)}
										wlanBanRules={activeWlanBanByMac.get(normalized)}
										isIpCopied={copiedKey === `ip:${device.id}`}
										isMacCopied={copiedKey === `mac:${device.id}`}
										onSaveNickname={setLabel}
										onCopy={copy}
										onToggleBlock={handleToggleBlock}
									/>
								);
							})}
						</TableBody>
					</Table>
					<div
						role="status"
						aria-live="polite"
						className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-muted/25 px-4 py-2 text-xs text-muted-foreground"
					>
						<span className="font-mono tabular-nums">
							{filteredDevices.length === devices.length
								? `Showing ${formatDeviceCount(devices.length)}`
								: `Showing ${formatCount(filteredDevices.length)} of ${formatDeviceCount(devices.length)}`}
						</span>
						<span>Nicknames are stored locally by MAC address.</span>
					</div>
				</Card>
			)}

			<span className="sr-only" role="status" aria-live="polite">
				{copiedKey?.startsWith("ip:")
					? "IP address copied to clipboard."
					: copiedKey?.startsWith("mac:")
						? "MAC address copied to clipboard."
						: ""}
			</span>

			<QuickBlockDialog
				target={blockTarget}
				wlanPolicies={wlanMacFilter?.policies ?? EMPTY_POLICIES}
				wifiNetworks={wifiNetworks}
				onOpenChange={(nextOpen) => !nextOpen && setBlockTarget(null)}
				onSaveParentalRule={saveParentalControl}
				onSaveWlanRule={saveWlanMacFilterRule}
				onDeleteWlanRule={deleteWlanMacFilterRule}
				onSetWlanPolicy={setWlanMacFilterPolicy}
			/>
		</section>
	);
}
