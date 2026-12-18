import { useMemo } from "react";
import { SearchIcon } from "lucide-react";

import { NotificationCenter } from "@/components/layout/notification-center";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { detectPlatform } from "@/lib/platform";
import { type NavView, useRouterStore } from "@/stores/router-store";

export interface TopBarProps {
	notificationsOpen: boolean;
	onNotificationsOpenChange: (open: boolean) => void;
}

const VIEW_TITLES: Readonly<Record<NavView, string>> = {
	overview: "Overview",
	devices: "Connected Devices",
	wifi: "Wi-Fi Networks",
	parental: "Access Control",
	system: "System",
};

export function TopBar({ notificationsOpen, onNotificationsOpenChange }: TopBarProps) {
	const activeView = useRouterStore((state) => state.activeView);
	const setGlobalSearchOpen = useRouterStore((state) => state.setGlobalSearchOpen);
	const searchShortcutLabel = useMemo(() => (detectPlatform() === "macos" ? "⌘K" : "Ctrl K"), []);

	return (
		<header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-border bg-background/95 px-6">
			<h1 className="min-w-0 truncate text-base font-semibold tracking-tight text-foreground">
				{VIEW_TITLES[activeView]}
			</h1>

			<div className="flex shrink-0 items-center gap-2">
				<Button
					type="button"
					variant="outline"
					size="sm"
					aria-label="Open global search"
					onClick={() => setGlobalSearchOpen(true)}
					className="gap-2 px-2.5 text-muted-foreground hover:text-foreground"
				>
					<SearchIcon className="size-3.5 shrink-0" aria-hidden="true" />
					<span className="hidden font-normal sm:inline">Search…</span>
					<kbd
						aria-hidden="true"
						className="hidden rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[10px] leading-none font-medium text-muted-foreground sm:inline-flex"
					>
						{searchShortcutLabel}
					</kbd>
				</Button>

				<NotificationCenter open={notificationsOpen} onOpenChange={onNotificationsOpenChange} />

				<ThemeToggle variant="segmented" size="sm" />
			</div>
		</header>
	);
}
