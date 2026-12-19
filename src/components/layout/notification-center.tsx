import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
	AlertCircleIcon,
	ArrowDownLeftIcon,
	ArrowDownToLineIcon,
	ArrowLeftRightIcon,
	ArrowUpRightIcon,
	BellIcon,
	CheckCheckIcon,
	GlobeIcon,
	type LucideIcon,
	RadioIcon,
	SettingsIcon,
	ShieldAlertIcon,
	Trash2Icon,
	Volume2Icon,
	VolumeXIcon,
	WifiOffIcon,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useDeviceLabels } from "@/lib/device-labels";
import { formatLastSynced } from "@/lib/formatters";
import {
	resolveNotificationDescription,
	type AppNotification,
	type NotificationType,
} from "@/lib/notifications";
import { cn } from "@/lib/utils";
import { useRouterStore } from "@/stores/router-store";

export interface NotificationCenterProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
}

const NOTIFICATION_ICONS: Readonly<Record<NotificationType, LucideIcon>> = {
	unknown_device: ShieldAlertIcon,
	wan_offline: WifiOffIcon,
	wan_restored: GlobeIcon,
	device_joined: ArrowDownLeftIcon,
	device_left: ArrowUpRightIcon,
	device_ip_changed: ArrowLeftRightIcon,
	app_update: ArrowDownToLineIcon,
	pon_los: RadioIcon,
	sync_error: AlertCircleIcon,
};

interface NotificationRowProps {
	notification: AppNotification;
	description: string;
	nowMs: number;
	onSelect: (notification: AppNotification) => void;
}

const NotificationRow = memo(function NotificationRow({
	notification,
	description,
	nowMs,
	onSelect,
}: NotificationRowProps) {
	const Icon = NOTIFICATION_ICONS[notification.type];
	const effectiveNowMs = Math.max(nowMs, notification.timestamp);
	const timestampLabel = formatLastSynced(
		Math.floor(notification.timestamp / 1000),
		effectiveNowMs,
	);

	return (
		<li>
			<button
				type="button"
				onClick={() => onSelect(notification)}
				className={cn(
					"flex w-full items-start gap-3 px-3.5 py-3 text-left transition-[background-color,color] duration-150 ease-out outline-none hover:bg-accent/60 focus-visible:bg-accent/75 focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:ring-inset",
					!notification.read && "bg-muted/35",
				)}
			>
				<span
					className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg border border-border bg-muted/50 text-muted-foreground"
					aria-hidden="true"
				>
					<Icon className="size-4" />
				</span>

				<span className="min-w-0 flex-1">
					<span className="flex items-center justify-between gap-2">
						<span
							className={cn(
								"min-w-0 truncate text-xs leading-snug",
								notification.read
									? "font-medium text-foreground/85"
									: "font-semibold text-foreground",
							)}
						>
							{notification.title}
						</span>
						<span className="flex shrink-0 items-center gap-1.5">
							<span className="font-mono text-[11px] leading-none text-muted-foreground tabular-nums">
								{timestampLabel}
							</span>
							{!notification.read ? (
								<>
									<span className="size-1.5 rounded-full bg-foreground" aria-hidden="true" />
									<span className="sr-only">Unread</span>
								</>
							) : null}
						</span>
					</span>

					{description ? (
						<span className="mt-0.5 line-clamp-2 block text-xs leading-relaxed text-muted-foreground">
							{description}
						</span>
					) : null}

					{notification.detail ? (
						<span className="mt-1 block truncate font-mono text-[11px] text-muted-foreground tabular-nums">
							{notification.detail}
						</span>
					) : null}
				</span>
			</button>
		</li>
	);
});

export function NotificationCenter({ open, onOpenChange }: NotificationCenterProps) {
	const notifications = useRouterStore((state) => state.notifications);
	const soundEnabled = useRouterStore((state) => state.notificationPrefs.soundEnabled);
	const markNotificationRead = useRouterStore((state) => state.markNotificationRead);
	const markAllNotificationsRead = useRouterStore((state) => state.markAllNotificationsRead);
	const clearNotifications = useRouterStore((state) => state.clearNotifications);
	const updateNotificationPrefs = useRouterStore((state) => state.updateNotificationPrefs);
	const navigateToTarget = useRouterStore((state) => state.navigateToTarget);
	const { labels: deviceLabels } = useDeviceLabels();

	const [nowMs, setNowMs] = useState(() => Date.now());
	const contentRef = useRef<HTMLDivElement>(null);

	useEffect(() => {
		if (!open) {
			return;
		}
		const immediateId = window.setTimeout(() => {
			setNowMs(Date.now());
		}, 0);
		const intervalId = window.setInterval(() => {
			setNowMs(Date.now());
		}, 15_000);
		return () => {
			window.clearTimeout(immediateId);
			window.clearInterval(intervalId);
		};
	}, [open]);

	const unreadCount = useMemo(
		() => notifications.reduce((count, item) => (item.read ? count : count + 1), 0),
		[notifications],
	);

	const unreadBadgeLabel = unreadCount > 99 ? "99+" : String(unreadCount);

	const handleOpenChange = useCallback(
		(nextOpen: boolean) => {
			if (nextOpen) {
				setNowMs(Date.now());
			}
			onOpenChange(nextOpen);
		},
		[onOpenChange],
	);

	const handleToggleSound = useCallback(() => {
		updateNotificationPrefs({ soundEnabled: !soundEnabled });
	}, [soundEnabled, updateNotificationPrefs]);

	const handleSelectNotification = useCallback(
		(notification: AppNotification) => {
			markNotificationRead(notification.id);
			if (notification.target) {
				onOpenChange(false);
				navigateToTarget(notification.target);
			}
		},
		[markNotificationRead, navigateToTarget, onOpenChange],
	);

	const handleOpenSettings = useCallback(() => {
		onOpenChange(false);
		navigateToTarget({ view: "system", tab: "general" });
	}, [navigateToTarget, onOpenChange]);

	return (
		<Popover open={open} onOpenChange={handleOpenChange}>
			<Tooltip>
				<TooltipTrigger asChild>
					<PopoverTrigger asChild>
						<Button
							type="button"
							variant="outline"
							size="icon-sm"
							aria-label={
								unreadCount > 0 ? `Notifications (${unreadCount} unread)` : "Notifications"
							}
							className="relative text-muted-foreground hover:text-foreground"
						>
							<BellIcon className="size-4" aria-hidden="true" />
							{unreadCount > 0 ? (
								<span
									aria-hidden="true"
									className="pointer-events-none absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-foreground px-1 font-mono text-[10px] leading-none font-semibold text-background tabular-nums ring-2 ring-background"
								>
									{unreadBadgeLabel}
								</span>
							) : null}
						</Button>
					</PopoverTrigger>
				</TooltipTrigger>
				<TooltipContent side="bottom" sideOffset={6}>
					{unreadCount > 0 ? `Notifications (${unreadCount} unread)` : "Notifications"}
				</TooltipContent>
			</Tooltip>

			<PopoverContent
				ref={contentRef}
				tabIndex={-1}
				align="end"
				sideOffset={8}
				onOpenAutoFocus={(event) => {
					event.preventDefault();
					contentRef.current?.focus();
				}}
				className="w-96 max-w-[calc(100vw-2rem)] overflow-hidden p-0"
			>
				<div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
					<div className="flex min-w-0 items-center gap-2">
						<h2 className="truncate text-sm font-semibold tracking-tight text-foreground">
							Notifications
						</h2>
						{unreadCount > 0 ? (
							<span className="shrink-0 rounded-md border border-border bg-muted px-1.5 py-0.5 font-mono text-[11px] leading-none font-medium text-foreground tabular-nums">
								{unreadBadgeLabel}
							</span>
						) : null}
					</div>

					<div className="flex shrink-0 items-center gap-1">
						<Tooltip>
							<TooltipTrigger asChild>
								<Button
									type="button"
									variant="ghost"
									size="icon-xs"
									aria-label={
										soundEnabled ? "Mute notification sounds" : "Unmute notification sounds"
									}
									aria-pressed={!soundEnabled}
									onClick={handleToggleSound}
								>
									{soundEnabled ? (
										<Volume2Icon className="size-3.5" aria-hidden="true" />
									) : (
										<VolumeXIcon className="size-3.5" aria-hidden="true" />
									)}
								</Button>
							</TooltipTrigger>
							<TooltipContent side="bottom" sideOffset={6}>
								{soundEnabled ? "Mute notification sounds" : "Unmute notification sounds"}
							</TooltipContent>
						</Tooltip>

						<Tooltip>
							<TooltipTrigger asChild>
								<Button
									type="button"
									variant="ghost"
									size="icon-xs"
									disabled={unreadCount === 0}
									aria-label="Mark all read"
									onClick={markAllNotificationsRead}
								>
									<CheckCheckIcon className="size-3.5" aria-hidden="true" />
								</Button>
							</TooltipTrigger>
							<TooltipContent side="bottom" sideOffset={6}>
								Mark all read
							</TooltipContent>
						</Tooltip>

						<Tooltip>
							<TooltipTrigger asChild>
								<Button
									type="button"
									variant="ghost"
									size="icon-xs"
									disabled={notifications.length === 0}
									aria-label="Clear all"
									onClick={clearNotifications}
								>
									<Trash2Icon className="size-3.5" aria-hidden="true" />
								</Button>
							</TooltipTrigger>
							<TooltipContent side="bottom" sideOffset={6}>
								Clear all
							</TooltipContent>
						</Tooltip>
					</div>
				</div>

				<Separator />

				{notifications.length === 0 ? (
					<div className="flex flex-col items-center justify-center gap-2 px-6 py-10 text-center">
						<span
							className="flex size-9 items-center justify-center rounded-lg border border-border bg-muted/50 text-muted-foreground"
							aria-hidden="true"
						>
							<BellIcon className="size-4" />
						</span>
						<p className="text-xs text-muted-foreground">All caught up — no notifications yet.</p>
					</div>
				) : (
					<ScrollArea className="max-h-[min(60dvh,24rem)] **:data-[slot=scroll-area-viewport]:max-h-[min(60dvh,24rem)]">
						<ul className="divide-y divide-border" aria-label="Notification list">
							{notifications.map((notification) => (
								<NotificationRow
									key={notification.id}
									notification={notification}
									description={resolveNotificationDescription(notification, deviceLabels)}
									nowMs={nowMs}
									onSelect={handleSelectNotification}
								/>
							))}
						</ul>
					</ScrollArea>
				)}

				<Separator />

				<div className="flex items-center justify-between bg-muted/25 px-3 py-2">
					<Button
						type="button"
						variant="ghost"
						size="xs"
						onClick={handleOpenSettings}
						className="gap-1.5 text-muted-foreground hover:text-foreground"
					>
						<SettingsIcon className="size-3.5" aria-hidden="true" />
						<span>Notification settings</span>
					</Button>
					<span className="font-mono text-[11px] text-muted-foreground tabular-nums">
						{soundEnabled ? "Sound on" : "Muted"}
					</span>
				</div>
			</PopoverContent>
		</Popover>
	);
}
