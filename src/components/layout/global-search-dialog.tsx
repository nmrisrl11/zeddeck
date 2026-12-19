import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import {
	ActivityIcon,
	ArrowDownToLineIcon,
	ArrowLeftRightIcon,
	BellIcon,
	CableIcon,
	CheckIcon,
	ClockIcon,
	CompassIcon,
	CopyIcon,
	FileTextIcon,
	LaptopIcon,
	LayoutDashboardIcon,
	Link2Icon,
	LogOutIcon,
	type LucideIcon,
	NetworkIcon,
	RadarIcon,
	RadioIcon,
	RefreshCwIcon,
	SettingsIcon,
	ShieldBanIcon,
	ShieldIcon,
	SlidersHorizontalIcon,
	SunMoonIcon,
	WifiIcon,
} from "lucide-react";

import {
	CommandDialog,
	CommandEmpty,
	CommandGroup,
	CommandInput,
	CommandItem,
	CommandList,
	CommandShortcut,
} from "@/components/ui/command";
import { useCopyToClipboard } from "@/hooks/use-copy-to-clipboard";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useTheme } from "@/hooks/use-theme";
import { getDeviceInterfaceMeta } from "@/lib/device-display";
import { normalizeMac, useDeviceLabels } from "@/lib/device-labels";
import {
	type GlobalSearchActionId,
	type GlobalSearchActionResult,
	type GlobalSearchDeviceResult,
	type GlobalSearchResultGroup,
	type GlobalSearchSectionResult,
	type GlobalSearchWifiResult,
	searchGlobalIndex,
} from "@/lib/global-search";
import { detectPlatform } from "@/lib/platform";
import { getRouterModelLabel, resolveRouterCapabilities } from "@/lib/router-capabilities";
import { cn } from "@/lib/utils";
import { useRouterStore } from "@/stores/router-store";
import type { ConnectedDevice, DeviceInterface, WifiNetwork } from "@/types/router";

export interface GlobalSearchDialogProps {
	onOpenNotifications: () => void;
}

const EMPTY_DEVICES: readonly ConnectedDevice[] = [];
const EMPTY_WIFI: readonly WifiNetwork[] = [];

const SECTION_ICONS: Readonly<Record<string, LucideIcon>> = {
	"section-overview": LayoutDashboardIcon,
	"section-overview-pon": RadioIcon,
	"section-devices-connected": LaptopIcon,
	"section-devices-dhcp": NetworkIcon,
	"section-wifi-networks": WifiIcon,
	"section-wifi-advanced": SlidersHorizontalIcon,
	"section-wifi-scanner": RadarIcon,
	"section-parental-wlan-mac": ShieldBanIcon,
	"section-parental-scheduled": ClockIcon,
	"section-parental-port-forwarding": ArrowLeftRightIcon,
	"section-parental-url-filter": Link2Icon,
	"section-parental-security-upnp": ShieldIcon,
	"section-system-general": SettingsIcon,
	"section-system-diagnostics": ActivityIcon,
	"section-system-logs": FileTextIcon,
	"section-system-updates-backup": ArrowDownToLineIcon,
};

const ACTION_ICONS: Readonly<Record<GlobalSearchActionId, LucideIcon>> = {
	refresh: RefreshCwIcon,
	toggle_theme: SunMoonIcon,
	copy_wan_ip: CopyIcon,
	open_notifications: BellIcon,
	check_updates: ArrowDownToLineIcon,
	disconnect: LogOutIcon,
};

function getDeviceIcon(iface: DeviceInterface): LucideIcon {
	switch (iface) {
		case "lan":
			return CableIcon;
		case "wifi_5g":
		case "wifi_24g":
			return WifiIcon;
	}
}

function formatDeviceMetaLine(device: ConnectedDevice): string {
	const parts: string[] = [];
	const ip = device.ipAddress.trim();
	const mac = normalizeMac(device.macAddress);
	if (ip) {
		parts.push(ip);
	}
	if (mac) {
		parts.push(mac);
	}
	return parts.join(" · ");
}

interface GlobalSearchPaletteBodyProps {
	onClose: () => void;
	onOpenNotifications: () => void;
}

function GlobalSearchPaletteBody({ onClose, onOpenNotifications }: GlobalSearchPaletteBodyProps) {
	const routerInfo = useRouterStore(
		(state) =>
			state.dashboard?.info ??
			(state.connection.status === "connected" ? state.connection.info : null),
	);
	const devices = useRouterStore((state) => state.dashboard?.devices ?? EMPTY_DEVICES);
	const wifiNetworks = useRouterStore((state) => state.dashboard?.wifi ?? EMPTY_WIFI);
	const wanIp = useRouterStore((state) => {
		const connections = state.networkTelemetry?.wanConnections;
		if (!connections || connections.length === 0) {
			return null;
		}
		const active =
			connections.find(
				(conn) =>
					conn.status.trim().toLowerCase() === "connected" && Boolean(conn.ipAddress?.trim()),
			) ?? connections.find((conn) => Boolean(conn.ipAddress?.trim()));
		return active?.ipAddress?.trim() ?? null;
	});
	const isSuperadmin = useRouterStore(
		(state) =>
			state.ponOpticalStatus === "ready" ||
			state.dhcpStatus === "ready" ||
			state.portForwardingStatus === "ready" ||
			state.securityStatus === "ready" ||
			state.urlFilterStatus === "ready" ||
			state.routerLogsStatus === "ready",
	);
	const navigateToTarget = useRouterStore((state) => state.navigateToTarget);
	const refreshDashboard = useRouterStore((state) => state.refreshDashboard);
	const checkForAppUpdate = useRouterStore((state) => state.checkForAppUpdate);
	const disconnect = useRouterStore((state) => state.disconnect);

	const { labels } = useDeviceLabels();
	const { toggleTheme } = useTheme();
	const { copiedKey, copy } = useCopyToClipboard(1_200);

	const [query, setQuery] = useState("");
	const deferredQuery = useDeferredValue(useDebouncedValue(query, 80));
	const closeTimerRef = useRef<number | null>(null);
	const mountedRef = useRef(true);
	const isMac = useMemo(() => detectPlatform() === "macos", []);

	useEffect(() => {
		mountedRef.current = true;
		return () => {
			mountedRef.current = false;
			if (closeTimerRef.current !== null) {
				window.clearTimeout(closeTimerRef.current);
				closeTimerRef.current = null;
			}
		};
	}, []);

	const capabilities = useMemo(() => resolveRouterCapabilities(routerInfo), [routerInfo]);
	const routerModel = useMemo(() => getRouterModelLabel(routerInfo), [routerInfo]);

	const groups = useMemo<readonly GlobalSearchResultGroup[]>(
		() =>
			searchGlobalIndex(deferredQuery, {
				devices,
				wifiNetworks,
				deviceLabels: labels,
				wanIp,
				capabilities,
				routerModel,
			}),
		[deferredQuery, devices, wifiNetworks, labels, wanIp, capabilities, routerModel],
	);

	const hasResults = groups.length > 0;

	const handleSelectDevice = useCallback(
		(item: GlobalSearchDeviceResult) => {
			onClose();
			navigateToTarget({
				view: "devices",
				tab: "connected",
				deviceMac: item.device.macAddress,
			});
		},
		[navigateToTarget, onClose],
	);

	const handleSelectSection = useCallback(
		(item: GlobalSearchSectionResult) => {
			onClose();
			navigateToTarget(item.section.target);
		},
		[navigateToTarget, onClose],
	);

	const handleSelectWifi = useCallback(
		(item: GlobalSearchWifiResult) => {
			onClose();
			navigateToTarget(item.target);
		},
		[navigateToTarget, onClose],
	);

	const handleSelectAction = useCallback(
		(item: GlobalSearchActionResult) => {
			switch (item.actionId) {
				case "refresh":
					onClose();
					void refreshDashboard({ force: true });
					return;
				case "toggle_theme":
					toggleTheme();
					onClose();
					return;
				case "copy_wan_ip":
					if (!wanIp) {
						return;
					}
					void copy("wan-ip", wanIp).then((ok) => {
						if (!ok || !mountedRef.current) {
							return;
						}
						if (closeTimerRef.current !== null) {
							window.clearTimeout(closeTimerRef.current);
						}
						closeTimerRef.current = window.setTimeout(() => {
							closeTimerRef.current = null;
							if (mountedRef.current) {
								onClose();
							}
						}, 500);
					});
					return;
				case "open_notifications":
					onClose();
					onOpenNotifications();
					return;
				case "check_updates":
					onClose();
					navigateToTarget({ view: "system", tab: "updates-backup" });
					void checkForAppUpdate();
					return;
				case "disconnect":
					onClose();
					void disconnect();
					return;
			}
		},
		[
			checkForAppUpdate,
			copy,
			disconnect,
			navigateToTarget,
			onClose,
			onOpenNotifications,
			refreshDashboard,
			toggleTheme,
			wanIp,
		],
	);

	const isWanCopied = copiedKey === "wan-ip";

	return (
		<>
			<CommandInput
				value={query}
				onValueChange={setQuery}
				placeholder="Search devices, views, Wi-Fi networks, or actions…"
				aria-label="Search devices, views, Wi-Fi networks, or actions"
			/>

			<div className="mx-2.5 mb-2.5 overflow-hidden rounded-xl bg-background ring-1 ring-border">
				<CommandList className="max-h-[min(60dvh,22rem)] p-1">
					{!hasResults ? (
						<CommandEmpty className="py-8 text-xs text-muted-foreground">
							No matching devices, sections, or actions.
						</CommandEmpty>
					) : null}

					{groups.map((group) => (
						<CommandGroup key={group.key} heading={group.label}>
							{group.items.map((item) => {
								switch (item.kind) {
									case "device": {
										const DeviceIcon = getDeviceIcon(item.device.interface);
										const bandMeta = getDeviceInterfaceMeta(item.device.interface);
										const metaLine = formatDeviceMetaLine(item.device);
										return (
											<CommandItem
												key={item.id}
												value={item.id}
												onSelect={() => handleSelectDevice(item)}
												className="rounded-lg px-2.5 py-2"
											>
												<DeviceIcon className="size-4 shrink-0" aria-hidden="true" />
												<div className="min-w-0 flex-1">
													<p className="truncate text-sm leading-snug font-medium text-foreground">
														{item.title}
													</p>
													{metaLine ? (
														<p className="truncate font-mono text-[11px] text-muted-foreground tabular-nums">
															{metaLine}
														</p>
													) : null}
												</div>
												<span
													className={cn(
														"shrink-0 rounded-md border px-1.5 py-0.5 font-mono text-[11px] leading-none font-medium",
														bandMeta.badgeClass,
													)}
												>
													{bandMeta.label}
												</span>
											</CommandItem>
										);
									}

									case "section": {
										const SectionIcon = SECTION_ICONS[item.section.id] ?? CompassIcon;
										const showSuperadminTag =
											Boolean(item.section.requiresSuperadmin) && !isSuperadmin;
										return (
											<CommandItem
												key={item.id}
												value={item.id}
												onSelect={() => handleSelectSection(item)}
												className="rounded-lg px-2.5 py-2"
											>
												<SectionIcon className="size-4 shrink-0" aria-hidden="true" />
												<div className="min-w-0 flex-1">
													<p className="truncate text-sm leading-snug font-medium text-foreground">
														{item.title}
													</p>
													<p className="truncate text-xs text-muted-foreground">{item.subtitle}</p>
												</div>
												{showSuperadminTag ? (
													<span className="shrink-0 rounded-md border border-border bg-muted/60 px-1.5 py-0.5 text-[11px] leading-none font-medium text-muted-foreground">
														Superadmin
													</span>
												) : null}
											</CommandItem>
										);
									}

									case "wifi": {
										const bandLabel = item.network.band === "5G" ? "5 GHz" : "2.4 GHz";
										return (
											<CommandItem
												key={item.id}
												value={item.id}
												onSelect={() => handleSelectWifi(item)}
												className="rounded-lg px-2.5 py-2"
											>
												<WifiIcon className="size-4 shrink-0" aria-hidden="true" />
												<div className="min-w-0 flex-1">
													<p className="truncate font-mono text-sm leading-snug font-medium text-foreground">
														{item.title}
													</p>
													<p className="truncate text-xs text-muted-foreground">{bandLabel}</p>
												</div>
												{!item.network.enabled ? (
													<span className="shrink-0 rounded-md border border-border bg-muted/60 px-1.5 py-0.5 text-[11px] leading-none font-medium text-muted-foreground">
														Disabled
													</span>
												) : null}
											</CommandItem>
										);
									}

									case "action": {
										const isCopyAction = item.actionId === "copy_wan_ip";
										const ActionIcon =
											isCopyAction && isWanCopied ? CheckIcon : ACTION_ICONS[item.actionId];
										const shortcutLabel =
											item.actionId === "refresh" ? (isMac ? "⌘R" : "Ctrl R") : item.shortcut;
										return (
											<CommandItem
												key={item.id}
												value={item.id}
												onSelect={() => handleSelectAction(item)}
												className="rounded-lg px-2.5 py-2"
											>
												<ActionIcon
													className={cn(
														"size-4 shrink-0",
														isCopyAction && isWanCopied && "text-status-online",
													)}
													aria-hidden="true"
												/>
												<div className="min-w-0 flex-1">
													<p className="truncate text-sm leading-snug font-medium text-foreground">
														{isCopyAction && isWanCopied ? "WAN IP copied" : item.title}
													</p>
													<p className="truncate text-xs text-muted-foreground">{item.subtitle}</p>
												</div>
												{shortcutLabel ? (
													<CommandShortcut className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[10px] leading-none font-medium tracking-normal text-muted-foreground">
														{shortcutLabel}
													</CommandShortcut>
												) : null}
											</CommandItem>
										);
									}
								}
							})}
						</CommandGroup>
					))}
				</CommandList>
			</div>

			<div className="flex items-center justify-between gap-3 border-t border-border bg-muted/25 px-3.5 py-2 text-[11px] text-muted-foreground">
				<div className="flex flex-wrap items-center gap-3">
					<span className="inline-flex items-center gap-1">
						<kbd className="rounded border border-border bg-card px-1.5 py-0.5 font-mono text-[10px] leading-none font-medium text-foreground">
							↑↓
						</kbd>
						<span>Navigate</span>
					</span>
					<span className="inline-flex items-center gap-1">
						<kbd className="rounded border border-border bg-card px-1.5 py-0.5 font-mono text-[10px] leading-none font-medium text-foreground">
							↵
						</kbd>
						<span>Open</span>
					</span>
					<span className="inline-flex items-center gap-1">
						<kbd className="rounded border border-border bg-card px-1.5 py-0.5 font-mono text-[10px] leading-none font-medium text-foreground">
							Esc
						</kbd>
						<span>Close</span>
					</span>
				</div>
				<span className="sr-only" role="status" aria-live="polite">
					{isWanCopied ? "WAN IP address copied to clipboard." : ""}
				</span>
			</div>
		</>
	);
}

export function GlobalSearchDialog({ onOpenNotifications }: GlobalSearchDialogProps) {
	const open = useRouterStore((state) => state.globalSearchOpen);
	const setOpen = useRouterStore((state) => state.setGlobalSearchOpen);

	const handleClose = useCallback(() => {
		setOpen(false);
	}, [setOpen]);

	return (
		<CommandDialog
			open={open}
			onOpenChange={setOpen}
			title="Global Search"
			description="Search connected devices, views, Wi-Fi networks, and quick actions."
			shouldFilter={false}
			showCloseButton={false}
			className="gap-0 border-border bg-popover p-0 **:data-[slot=command-input-wrapper]:border-b-0 **:data-[slot=command-input-wrapper]:px-3.5 sm:max-w-xl"
		>
			{open ? (
				<GlobalSearchPaletteBody onClose={handleClose} onOpenNotifications={onOpenNotifications} />
			) : null}
		</CommandDialog>
	);
}
