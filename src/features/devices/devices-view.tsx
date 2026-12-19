import { useCallback, useDeferredValue, useEffect, useMemo, useState } from "react";
import { AlertCircleIcon, LaptopIcon, NetworkIcon } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DeviceActivityPanel } from "@/features/devices/activity/device-activity-panel";
import { DeviceDetailsDialog } from "@/features/devices/details/device-details-dialog";
import { useQuickWakeOnLan } from "@/features/devices/details/use-quick-wake-on-lan";
import { DeviceRow } from "@/features/devices/device-row";
import { DevicesEmptyState } from "@/features/devices/devices-empty-state";
import { type DeviceBandCounts, DevicesToolbar } from "@/features/devices/devices-toolbar";
import type { DhcpLeasePrefill } from "@/features/devices/dhcp/dhcp-helpers";
import { DhcpLeaseDialog } from "@/features/devices/dhcp/dhcp-lease-dialog";
import { DhcpPanel } from "@/features/devices/dhcp/dhcp-panel";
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
import { exportDevicesToCsv, exportDevicesToJson } from "@/lib/device-events";
import { getDeviceLabel, normalizeMac, useDeviceLabels } from "@/lib/device-labels";
import { formatCount, getRouterErrorGuidance } from "@/lib/formatters";
import { downloadLocalTextFile, formatLocalDateStamp } from "@/lib/local-download";
import { resolveRouterCapabilities } from "@/lib/router-capabilities";
import { type DevicesSubTab, useRouterStore } from "@/stores/router-store";
import type {
	ConnectedDevice,
	DhcpStaticLease,
	ParentalControlRule,
	WifiNetwork,
	WlanMacFilterPolicy,
	WlanMacFilterRule,
} from "@/types/router";

const EMPTY_DEVICES: readonly ConnectedDevice[] = [];
const EMPTY_LEASES: readonly DhcpStaticLease[] = [];
const EMPTY_RULES: readonly ParentalControlRule[] = [];
const EMPTY_WIFI: readonly WifiNetwork[] = [];
const EMPTY_POLICIES: readonly WlanMacFilterPolicy[] = [];
const EMPTY_WLAN_RULES: readonly WlanMacFilterRule[] = [];
const TABLE_COLUMNS = ["Device", "Interface", "IP Address", "MAC Address"] as const;

const formatDeviceCount = (count: number) =>
	count === 1 ? "1 device" : `${formatCount(count)} devices`;

export function DevicesView() {
	const connection = useRouterStore((s) => s.connection);
	const routerInfo = useRouterStore((s) =>
		s.dashboard?.info
			? s.dashboard.info
			: s.connection.status === "connected"
				? s.connection.info
				: null,
	);
	const devices = useRouterStore((s) => s.dashboard?.devices ?? EMPTY_DEVICES);
	const wifiNetworks = useRouterStore((s) => s.dashboard?.wifi ?? EMPTY_WIFI);
	const parentalControls = useRouterStore((s) => s.dashboard?.parentalControls ?? EMPTY_RULES);
	const wlanMacFilter = useRouterStore((s) => s.wlanMacFilter);
	const deviceEvents = useRouterStore((s) => s.deviceEvents);
	const deviceBandFilter = useRouterStore((s) => s.deviceBandFilter);
	const setDeviceBandFilter = useRouterStore((s) => s.setDeviceBandFilter);
	const saveParentalControl = useRouterStore((s) => s.saveParentalControl);
	const saveWlanMacFilterRule = useRouterStore((s) => s.saveWlanMacFilterRule);
	const deleteWlanMacFilterRule = useRouterStore((s) => s.deleteWlanMacFilterRule);
	const setWlanMacFilterPolicy = useRouterStore((s) => s.setWlanMacFilterPolicy);
	const sendWakeOnLan = useRouterStore((s) => s.sendWakeOnLan);
	const clearDeviceActivityEvents = useRouterStore((s) => s.clearDeviceActivityEvents);
	const dhcpState = useRouterStore((s) => s.dhcpState);
	const dhcpStatus = useRouterStore((s) => s.dhcpStatus);
	const refreshDhcpState = useRouterStore((s) => s.refreshDhcpState);
	const saveDhcpStaticLease = useRouterStore((s) => s.saveDhcpStaticLease);
	const devicesTab = useRouterStore((s) => s.devicesTab);
	const setDevicesTab = useRouterStore((s) => s.setDevicesTab);
	const inspectedDeviceMac = useRouterStore((s) => s.inspectedDeviceMac);
	const setInspectedDeviceMac = useRouterStore((s) => s.setInspectedDeviceMac);

	const { labels, setLabel } = useDeviceLabels();
	const { copiedKey, copy } = useCopyToClipboard();
	const [searchQuery, setSearchQuery] = useState("");
	const [blockTarget, setBlockTarget] = useState<QuickBlockTarget | null>(null);
	const [inspectedDeviceId, setInspectedDeviceId] = useState<string | null>(null);
	const [reservePrefill, setReservePrefill] = useState<DhcpLeasePrefill | null>(null);
	const [reserveSession, setReserveSession] = useState(0);
	const [statusAnnouncement, setStatusAnnouncement] = useState("");
	const deferredQuery = useDeferredValue(useDebouncedValue(searchQuery, 180));
	const capabilities = resolveRouterCapabilities(routerInfo);
	const canUseDhcp = capabilities.dhcpStaticLeases;
	const canQuickBlock = capabilities.wlanMacFilter || capabilities.scheduledBlocking;

	useEffect(() => {
		if (connection.status !== "connected" || !canUseDhcp) {
			return;
		}
		if (dhcpStatus === "idle") {
			void refreshDhcpState();
		}
	}, [connection.status, canUseDhcp, dhcpStatus, refreshDhcpState]);

	const { wolPendingId, wolSentId, wolError, triggerQuickWol } = useQuickWakeOnLan({
		sendWakeOnLan,
		onSent: setStatusAnnouncement,
	});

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

	const handleInspectDevice = useCallback(
		(deviceId: string) => {
			setInspectedDeviceMac(null);
			setInspectedDeviceId(deviceId);
		},
		[setInspectedDeviceMac],
	);

	const handleReserveDeviceIp = useCallback(
		(device: ConnectedDevice, nickname: string | undefined) => {
			setReservePrefill({
				name: nickname || device.hostname.trim() || "LAN Device",
				macAddress: device.macAddress,
				ipAddress: device.ipAddress,
			});
			setReserveSession((prev) => prev + 1);
		},
		[],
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

	const handleExportCsv = useCallback(() => {
		if (filteredDevices.length === 0) return;
		downloadLocalTextFile(
			`zeddeck-devices-${formatLocalDateStamp()}.csv`,
			exportDevicesToCsv(filteredDevices, labels),
			"text/csv;charset=utf-8",
		);
		setStatusAnnouncement(`Exported ${formatDeviceCount(filteredDevices.length)} as CSV.`);
	}, [filteredDevices, labels]);

	const handleExportJson = useCallback(() => {
		if (filteredDevices.length === 0) return;
		downloadLocalTextFile(
			`zeddeck-devices-${formatLocalDateStamp()}.json`,
			exportDevicesToJson(filteredDevices, labels),
			"application/json;charset=utf-8",
		);
		setStatusAnnouncement(`Exported ${formatDeviceCount(filteredDevices.length)} as JSON.`);
	}, [filteredDevices, labels]);

	const inspectedDevice = useMemo(() => {
		if (inspectedDeviceMac) {
			const targetMac = normalizeMac(inspectedDeviceMac);
			const matched = devices.find((d) => normalizeMac(d.macAddress) === targetMac);
			if (matched) {
				return matched;
			}
		}
		return inspectedDeviceId ? (devices.find((d) => d.id === inspectedDeviceId) ?? null) : null;
	}, [devices, inspectedDeviceId, inspectedDeviceMac]);
	const inspectedNormalizedMac = inspectedDevice ? normalizeMac(inspectedDevice.macAddress) : "";
	const wolErrorGuidance = wolError ? getRouterErrorGuidance(wolError) : null;
	const hasActiveFilters = searchQuery.trim().length > 0 || deviceBandFilter !== "all";
	const hasDevices = devices.length > 0;

	const dhcpLeaseCount = dhcpState?.staticLeases.length ?? 0;

	return (
		<section aria-label="Devices" className="space-y-4">
			<Tabs
				value={devicesTab}
				onValueChange={(value) => setDevicesTab(value as DevicesSubTab)}
				className="gap-4"
			>
				<TabsList className="w-fit max-w-full flex-wrap justify-start gap-1 rounded-xl p-1">
					<TabsTrigger value="connected" className="rounded-lg px-3 py-1.5 text-xs">
						<LaptopIcon className="size-3.5 shrink-0" aria-hidden="true" />
						<span>Connected Devices</span>
						<span className="ml-0.5 shrink-0 font-mono text-[11px] text-muted-foreground tabular-nums">
							{formatCount(devices.length)}
						</span>
					</TabsTrigger>
					<TabsTrigger value="dhcp" className="rounded-lg px-3 py-1.5 text-xs">
						<NetworkIcon className="size-3.5 shrink-0" aria-hidden="true" />
						<span>DHCP &amp; Static Leases</span>
						{canUseDhcp && dhcpStatus === "ready" ? (
							<span className="ml-0.5 shrink-0 font-mono text-[11px] text-muted-foreground tabular-nums">
								{formatCount(dhcpLeaseCount)}
							</span>
						) : null}
					</TabsTrigger>
				</TabsList>

				<TabsContent value="connected" className="mt-0 space-y-4">
					<DevicesToolbar
						searchQuery={searchQuery}
						onSearchChange={setSearchQuery}
						activeBand={deviceBandFilter}
						onBandChange={setDeviceBandFilter}
						counts={bandCounts}
						canExport={filteredDevices.length > 0}
						onExportCsv={handleExportCsv}
						onExportJson={handleExportJson}
					/>

					{wolErrorGuidance ? (
						<Alert variant="destructive">
							<AlertCircleIcon aria-hidden="true" />
							<AlertTitle>{wolErrorGuidance.title}</AlertTitle>
							<AlertDescription>{wolErrorGuidance.description}</AlertDescription>
						</Alert>
					) : null}

					{filteredDevices.length === 0 ? (
						<DevicesEmptyState
							hasDevices={hasDevices}
							hasActiveFilters={hasActiveFilters}
							onClearFilters={() => {
								setSearchQuery("");
								setDeviceBandFilter("all");
							}}
						/>
					) : (
						<Card className="gap-0 overflow-hidden rounded-xl border-border bg-card py-0 shadow-none">
							<Table>
								<TableHeader>
									<TableRow className="border-border bg-muted/35 hover:bg-muted/35">
										{TABLE_COLUMNS.map((col) => (
											<TableHead
												key={col}
												className="px-3 text-xs font-medium text-muted-foreground"
											>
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
												isWolPending={wolPendingId === device.id}
												isWolSent={wolSentId === device.id}
												onSaveNickname={setLabel}
												onCopy={copy}
												onInspect={handleInspectDevice}
												onWakeOnLan={triggerQuickWol}
												onToggleBlock={canQuickBlock ? handleToggleBlock : undefined}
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

					<DeviceActivityPanel
						events={deviceEvents}
						labels={labels}
						onClear={clearDeviceActivityEvents}
					/>
				</TabsContent>

				<TabsContent value="dhcp" className="mt-0">
					<DhcpPanel />
				</TabsContent>
			</Tabs>

			<span className="sr-only" role="status" aria-live="polite">
				{copiedKey?.startsWith("ip:")
					? "IP address copied to clipboard."
					: copiedKey?.startsWith("mac:")
						? "MAC address copied to clipboard."
						: statusAnnouncement}
			</span>

			<DeviceDetailsDialog
				device={inspectedDevice}
				nickname={inspectedDevice ? getDeviceLabel(labels, inspectedDevice.macAddress) : undefined}
				parentalRule={inspectedDevice ? rulesByMac.get(inspectedNormalizedMac) : undefined}
				wlanBanRules={inspectedDevice ? activeWlanBanByMac.get(inspectedNormalizedMac) : undefined}
				onOpenChange={(nextOpen) => {
					if (!nextOpen) {
						setInspectedDeviceId(null);
						if (inspectedDeviceMac !== null) {
							setInspectedDeviceMac(null);
						}
					}
				}}
				onToggleBlock={canQuickBlock ? handleToggleBlock : undefined}
				onSendWakeOnLan={sendWakeOnLan}
				onReserveIp={canUseDhcp && dhcpStatus !== "unsupported" ? handleReserveDeviceIp : undefined}
			/>

			<DhcpLeaseDialog
				key={`reserve-${reserveSession}`}
				open={canUseDhcp && reservePrefill !== null}
				onOpenChange={(nextOpen) => !nextOpen && setReservePrefill(null)}
				lease={null}
				prefill={reservePrefill}
				existingLeases={dhcpState?.staticLeases ?? EMPTY_LEASES}
				devices={devices}
				deviceLabels={labels}
				onSave={saveDhcpStaticLease}
			/>

			<QuickBlockDialog
				target={blockTarget}
				wlanPolicies={wlanMacFilter?.policies ?? EMPTY_POLICIES}
				wifiNetworks={wifiNetworks}
				canUseWlanMacFilter={capabilities.wlanMacFilter}
				canUseScheduledBlocking={capabilities.scheduledBlocking}
				adapterLabel={capabilities.adapterLabel}
				onOpenChange={(nextOpen) => !nextOpen && setBlockTarget(null)}
				onSaveParentalRule={saveParentalControl}
				onSaveWlanRule={saveWlanMacFilterRule}
				onDeleteWlanRule={deleteWlanMacFilterRule}
				onSetWlanPolicy={setWlanMacFilterPolicy}
			/>
		</section>
	);
}
