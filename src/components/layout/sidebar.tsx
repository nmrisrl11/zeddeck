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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { formatCount } from "@/lib/formatters";
import { cn } from "@/lib/utils";
import { type NavView, useRouterStore } from "@/stores/router-store";

interface NavItemConfig {
	id: NavView;
	label: string;
	icon: LucideIcon;
}

const NAV_ITEMS: readonly NavItemConfig[] = [
	{ id: "overview", label: "Overview", icon: LayoutDashboardIcon },
	{ id: "devices", label: "Devices", icon: LaptopIcon },
	{ id: "wifi", label: "Wi-Fi", icon: WifiIcon },
	{ id: "parental", label: "Access Control", icon: ShieldBanIcon },
	{ id: "system", label: "System", icon: SettingsIcon },
];

export function Sidebar() {
	const activeView = useRouterStore((state) => state.activeView);
	const setActiveView = useRouterStore((state) => state.setActiveView);
	const disconnect = useRouterStore((state) => state.disconnect);
	const model = useRouterStore((state) => {
		if (state.dashboard?.info.model) {
			return state.dashboard.info.model;
		}
		if (state.connection.status === "connected" && state.connection.info.model) {
			return state.connection.info.model;
		}
		return "ZTE F670L";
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
			className="flex w-55 shrink-0 flex-col border-r border-sidebar-border bg-sidebar"
		>
			<div className="flex h-14 items-center gap-2.5 border-b border-sidebar-border px-4">
				<ZedDeckLogo size="sm" />
				<div className="min-w-0">
					<p className="truncate text-sm font-semibold tracking-tight text-foreground">ZedDeck</p>
					<p title={model} className="truncate font-mono text-xs text-muted-foreground">
						{model}
					</p>
				</div>
			</div>

			<nav aria-label="Primary navigation" className="flex-1 space-y-1 p-3">
				{NAV_ITEMS.map((item) => {
					const Icon = item.icon;
					const isActive = activeView === item.id;
					const badgeCount =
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
								"flex w-full items-center justify-between gap-2.5 rounded-lg border px-3 py-2 text-sm font-medium transition-[color,background-color,border-color,transform] duration-150 ease-out outline-none focus-visible:ring-2 focus-visible:ring-ring/50 active:scale-[0.98] motion-reduce:active:scale-100",
								isActive
									? "border-white/10 bg-muted text-foreground"
									: "border-transparent text-muted-foreground hover:bg-muted/50 hover:text-foreground",
							)}
						>
							<span className="flex min-w-0 items-center gap-2.5">
								<Icon className="size-4 shrink-0" aria-hidden="true" />
								<span className="truncate">{item.label}</span>
							</span>
							{badgeCount !== null ? (
								<Badge
									variant="secondary"
									className="h-5 shrink-0 rounded-md border border-border bg-background/60 px-1.5 font-mono text-xs text-foreground tabular-nums"
								>
									{formatCount(badgeCount)}
								</Badge>
							) : null}
						</button>
					);
				})}
			</nav>

			<div className="space-y-3 p-3">
				<Separator />
				<Button
					type="button"
					variant="ghost"
					size="sm"
					onClick={() => {
						void disconnect();
					}}
					className="w-full justify-start gap-2.5 text-muted-foreground transition-colors duration-150 hover:bg-destructive/10 hover:text-destructive"
				>
					<LogOutIcon className="size-4 shrink-0" aria-hidden="true" />
					<span>Disconnect</span>
				</Button>
			</div>
		</aside>
	);
}
