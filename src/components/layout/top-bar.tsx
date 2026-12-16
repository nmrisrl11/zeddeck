import { ThemeToggle } from "@/components/theme-toggle";
import { type NavView, useRouterStore } from "@/stores/router-store";

const VIEW_TITLES: Readonly<Record<NavView, string>> = {
	overview: "Overview",
	devices: "Connected Devices",
	wifi: "Wi-Fi Networks",
	parental: "Access Control",
	system: "System",
};

export function TopBar() {
	const activeView = useRouterStore((state) => state.activeView);

	return (
		<header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-border bg-background/95 px-6">
			<h1 className="min-w-0 truncate text-base font-semibold tracking-tight text-foreground">
				{VIEW_TITLES[activeView]}
			</h1>

			<div className="flex shrink-0 items-center">
				<ThemeToggle variant="segmented" size="sm" />
			</div>
		</header>
	);
}
