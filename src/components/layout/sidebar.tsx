import { useId } from "react";
import {
	LaptopIcon,
	LayoutDashboardIcon,
	LogOutIcon,
	type LucideIcon,
	SettingsIcon,
	ShieldBanIcon,
	WifiIcon,
} from "lucide-react";

import { ZedDeckLogo } from "@/components/brand/zeddeck-logo";
import { StatusPill } from "@/components/layout/status-pill";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { formatCount } from "@/lib/formatters";
import { cn } from "@/lib/utils";
import { type NavView, useRouterStore } from "@/stores/router-store";

interface NavItemConfig {
	id: NavView;
	label: string;
	icon: LucideIcon;
}

interface NavGroupConfig {
	id: string;
	label: string;
	items: readonly NavItemConfig[];
}

const NAV_GROUPS: readonly NavGroupConfig[] = [
	{
		id: "monitor",
		label: "Monitor",
		items: [
			{ id: "overview", label: "Overview", icon: LayoutDashboardIcon },
			{ id: "devices", label: "Devices", icon: LaptopIcon },
		],
	},
	{
		id: "network",
		label: "Network",
		items: [
			{ id: "wifi", label: "Wi-Fi", icon: WifiIcon },
			{ id: "parental", label: "Access Control", icon: ShieldBanIcon },
		],
	},
	{
		id: "system",
		label: "System",
		items: [{ id: "system", label: "System", icon: SettingsIcon }],
	},
];

export function Sidebar() {
	const groupPrefixId = useId();
	const activeView = useRouterStore((state) => state.activeView);
	const setActiveView = useRouterStore((state) => state.setActiveView);
	const disconnect = useRouterStore((state) => state.disconnect);
	const isRefreshing = useRouterStore((state) => state.isRefreshing);
	const hasRefreshError = useRouterStore((state) => state.refreshError !== null);
	const model = useRouterStore((state) => {
		if (state.dashboard?.info.model) {
			return state.dashboard.info.model;
		}
		if (state.connection.status === "connected" && state.connection.info.model) {
			return state.connection.info.model;
		}
		return "ZTE F670L";
	});
	const gatewayUrl = useRouterStore((state) => {
		if (state.dashboard?.info.gatewayUrl) {
			return state.dashboard.info.gatewayUrl;
		}
		if (state.connection.status === "connected") {
			return state.connection.info.gatewayUrl;
		}
		return "";
	});
	const totalDevices = useRouterStore((state) => state.dashboard?.status.totalDevices ?? null);
	const activeAccessRules = useRouterStore((state) => {
		let count = 0;

		const parentalRules = state.dashboard?.parentalControls;
		if (parentalRules) {
			for (const rule of parentalRules) {
				if (rule.enabled) {
					count += 1;
				}
			}
		}

		const macFilter = state.wlanMacFilter;
		if (macFilter && macFilter.rules.length > 0) {
			const enforcedSsidIds = new Set<string>();
			for (const policy of macFilter.policies) {
				if (policy.mode === "ban" || policy.mode === "allow") {
					enforcedSsidIds.add(policy.ssidId);
				}
			}
			for (const rule of macFilter.rules) {
				if (enforcedSsidIds.has(rule.ssidId)) {
					count += 1;
				}
			}
		}

		return count;
	});

	return (
		<aside
			aria-label="Router navigation"
			className="flex w-56 shrink-0 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground"
		>
			<div className="flex h-14 shrink-0 items-center gap-2.5 border-b border-sidebar-border px-3.5">
				<ZedDeckLogo size="sm" />
				<div className="min-w-0 flex-1">
					<p className="truncate text-sm leading-tight font-semibold tracking-tight text-sidebar-foreground">
						ZedDeck
					</p>
					<p
						title={model}
						className="mt-0.5 truncate font-mono text-[11px] leading-tight text-muted-foreground"
					>
						{model}
					</p>
				</div>
			</div>

			<nav
				aria-label="Primary navigation"
				className="min-h-0 flex-1 space-y-5 overflow-y-auto px-2.5 py-3.5"
			>
				{NAV_GROUPS.map((group) => {
					const groupLabelId = `${groupPrefixId}-${group.id}`;
					return (
						<div key={group.id} role="group" aria-labelledby={groupLabelId} className="space-y-0.5">
							<p
								id={groupLabelId}
								className="px-2.5 pb-1 text-[11px] font-medium tracking-wider text-muted-foreground uppercase select-none"
							>
								{group.label}
							</p>

							{group.items.map((item) => {
								const Icon = item.icon;
								const isActive = activeView === item.id;
								const countValue =
									item.id === "devices"
										? totalDevices
										: item.id === "parental" && activeAccessRules > 0
											? activeAccessRules
											: null;

								return (
									<button
										key={item.id}
										type="button"
										aria-current={isActive ? "page" : undefined}
										onClick={() => setActiveView(item.id)}
										className={cn(
											"flex w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-sm transition-[color,background-color,border-color,transform] duration-150 ease-out outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring/60 active:scale-[0.98] motion-reduce:active:scale-100",
											isActive
												? "border-sidebar-border bg-sidebar-accent font-medium text-sidebar-accent-foreground shadow-2xs"
												: "border-transparent font-normal text-muted-foreground hover:bg-sidebar-accent/60 hover:text-sidebar-foreground",
										)}
									>
										<span className="flex min-w-0 items-center gap-2.5">
											<Icon
												className={cn(
													"size-4 shrink-0",
													isActive ? "text-sidebar-accent-foreground" : "text-muted-foreground",
												)}
												aria-hidden="true"
											/>
											<span className="truncate">{item.label}</span>
										</span>
										{countValue !== null ? (
											<span
												className={cn(
													"shrink-0 font-mono text-xs tabular-nums",
													isActive ? "text-sidebar-accent-foreground" : "text-muted-foreground",
												)}
											>
												{formatCount(countValue)}
											</span>
										) : null}
									</button>
								);
							})}
						</div>
					);
				})}
			</nav>

			<div className="shrink-0 space-y-2 border-t border-sidebar-border p-2.5">
				<StatusPill
					gatewayUrl={gatewayUrl}
					isRefreshing={isRefreshing}
					hasError={hasRefreshError}
				/>

				<ThemeToggle variant="segmented" size="sm" className="w-full" />

				<Button
					type="button"
					variant="ghost"
					size="sm"
					onClick={() => {
						void disconnect();
					}}
					className="w-full justify-start gap-2.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive-text"
				>
					<LogOutIcon className="size-4 shrink-0" aria-hidden="true" />
					<span>Disconnect</span>
				</Button>
			</div>
		</aside>
	);
}
