import { useCallback, useDeferredValue, useMemo, useState } from "react";
import { LaptopIcon, SearchXIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { DeviceRow } from "@/features/devices/device-row";
import { type DeviceBandCounts, DevicesToolbar } from "@/features/devices/devices-toolbar";
import { buildMacRuleMap, QuickBlockDialog, type QuickBlockTarget } from "@/features/parental";
import { useCopyToClipboard } from "@/hooks/use-copy-to-clipboard";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { getDeviceLabel, normalizeMac, useDeviceLabels } from "@/lib/device-labels";
import { useRouterStore } from "@/stores/router-store";
import type { ConnectedDevice, ParentalControlRule } from "@/types/router";

const EMPTY_DEVICES: readonly ConnectedDevice[] = [];
const EMPTY_RULES: readonly ParentalControlRule[] = [];

function formatDeviceCount(count: number): string {
	return count === 1 ? "1 device" : `${count} devices`;
}

export function DevicesView() {
	const devices = useRouterStore((state) => state.dashboard?.devices ?? EMPTY_DEVICES);
	const parentalControls = useRouterStore(
		(state) => state.dashboard?.parentalControls ?? EMPTY_RULES,
	);
	const saveParentalControl = useRouterStore((state) => state.saveParentalControl);
	const deviceBandFilter = useRouterStore((state) => state.deviceBandFilter);
	const setDeviceBandFilter = useRouterStore((state) => state.setDeviceBandFilter);

	const { labels, setLabel } = useDeviceLabels();
	const { copiedKey, copy } = useCopyToClipboard();

	const [searchQuery, setSearchQuery] = useState("");
	const [blockTarget, setBlockTarget] = useState<QuickBlockTarget | null>(null);
	const debouncedQuery = useDebouncedValue(searchQuery, 180);
	const deferredQuery = useDeferredValue(debouncedQuery);

	const rulesByMac = useMemo(() => buildMacRuleMap(parentalControls), [parentalControls]);

	const handleToggleBlock = useCallback(
		(device: ConnectedDevice, rule: ParentalControlRule | undefined) => {
			setBlockTarget({
				device,
				nickname: getDeviceLabel(labels, device.macAddress),
				existingRule: rule,
				mode: rule?.enabled ? "unblock" : "block",
			});
		},
		[labels],
	);

	const bandCounts = useMemo<DeviceBandCounts>(() => {
		let wifi5g = 0;
		let wifi24g = 0;
		let lan = 0;

		for (const device of devices) {
			if (device.interface === "wifi_5g") {
				wifi5g += 1;
			} else if (device.interface === "wifi_24g") {
				wifi24g += 1;
			} else {
				lan += 1;
			}
		}

		return {
			all: devices.length,
			wifi_5g: wifi5g,
			wifi_24g: wifi24g,
			lan,
		};
	}, [devices]);

	const filteredDevices = useMemo(() => {
		const normalizedQuery = deferredQuery.trim().toLowerCase();
		const hasQuery = normalizedQuery.length > 0;

		return devices.filter((device) => {
			if (deviceBandFilter !== "all" && device.interface !== deviceBandFilter) {
				return false;
			}
			if (!hasQuery) {
				return true;
			}

			const nickname = getDeviceLabel(labels, device.macAddress);
			return (
				(nickname !== undefined && nickname.toLowerCase().includes(normalizedQuery)) ||
				device.hostname.toLowerCase().includes(normalizedQuery) ||
				device.ipAddress.toLowerCase().includes(normalizedQuery) ||
				device.macAddress.toLowerCase().includes(normalizedQuery)
			);
		});
	}, [devices, deviceBandFilter, deferredQuery, labels]);

	const hasActiveFilters = searchQuery.trim().length > 0 || deviceBandFilter !== "all";

	function handleClearFilters() {
		setSearchQuery("");
		setDeviceBandFilter("all");
	}

	return (
		<section aria-label="Connected devices" className="space-y-4">
			<DevicesToolbar
				searchQuery={searchQuery}
				onSearchChange={setSearchQuery}
				activeBand={deviceBandFilter}
				onBandChange={setDeviceBandFilter}
				counts={bandCounts}
			/>

			{devices.length === 0 ? (
				<Card className="flex flex-col items-center justify-center rounded-xl border-border bg-card px-6 py-12 text-center">
					<div className="mb-3 flex size-10 items-center justify-center rounded-lg border border-border bg-muted text-muted-foreground">
						<LaptopIcon className="size-5" aria-hidden="true" />
					</div>
					<h2 className="text-sm font-semibold text-foreground">No connected devices</h2>
					<p className="mt-1 max-w-sm text-xs text-muted-foreground">
						Your router is not reporting any active Wi-Fi or wired LAN clients right now.
					</p>
				</Card>
			) : filteredDevices.length === 0 ? (
				<Card className="flex flex-col items-center justify-center rounded-xl border-border bg-card px-6 py-12 text-center">
					<div className="mb-3 flex size-10 items-center justify-center rounded-lg border border-border bg-muted text-muted-foreground">
						<SearchXIcon className="size-5" aria-hidden="true" />
					</div>
					<h2 className="text-sm font-semibold text-foreground">No matching devices</h2>
					<p className="mt-1 max-w-sm text-xs text-muted-foreground">
						No connected clients match your current search or band filter.
					</p>
					{hasActiveFilters ? (
						<Button
							type="button"
							variant="outline"
							size="sm"
							onClick={handleClearFilters}
							className="mt-4 rounded-lg border-border"
						>
							Clear filters
						</Button>
					) : null}
				</Card>
			) : (
				<Card className="gap-0 overflow-hidden rounded-xl border-border bg-card py-0">
					<Table>
						<TableHeader>
							<TableRow className="border-border hover:bg-transparent">
								<TableHead className="px-4 text-xs font-medium text-muted-foreground">
									Device
								</TableHead>
								<TableHead className="px-4 text-xs font-medium text-muted-foreground">
									Interface
								</TableHead>
								<TableHead className="px-4 text-xs font-medium text-muted-foreground">
									IP Address
								</TableHead>
								<TableHead className="px-4 text-xs font-medium text-muted-foreground">
									MAC Address
								</TableHead>
								<TableHead className="px-4 text-right text-xs font-medium text-muted-foreground">
									Access
								</TableHead>
							</TableRow>
						</TableHeader>
						<TableBody>
							{filteredDevices.map((device) => (
								<DeviceRow
									key={device.id}
									device={device}
									nickname={getDeviceLabel(labels, device.macAddress)}
									parentalRule={rulesByMac.get(normalizeMac(device.macAddress))}
									isIpCopied={copiedKey === `ip:${device.id}`}
									isMacCopied={copiedKey === `mac:${device.id}`}
									onSaveNickname={setLabel}
									onCopy={copy}
									onToggleBlock={handleToggleBlock}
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
							{filteredDevices.length === devices.length
								? `Showing ${formatDeviceCount(devices.length)}`
								: `Showing ${filteredDevices.length} of ${formatDeviceCount(devices.length)}`}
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
				onOpenChange={(nextOpen) => {
					if (!nextOpen) setBlockTarget(null);
				}}
				onSaveRule={saveParentalControl}
			/>
		</section>
	);
}
