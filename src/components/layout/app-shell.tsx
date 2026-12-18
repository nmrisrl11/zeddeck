import { lazy, Suspense, useCallback, useState } from "react";
import { ShieldCheckIcon } from "lucide-react";

import { Sidebar } from "@/components/layout/sidebar";
import { TopBar } from "@/components/layout/top-bar";
import { ProjectLinks } from "@/components/project-links";
import { ScrollArea } from "@/components/ui/scroll-area";
import { APP_CONFIG } from "@/config/app";
import { OverviewView } from "@/features/overview";
import { useRouterStore } from "@/stores/router-store";

const DevicesView = lazy(() =>
	import("@/features/devices").then((module) => ({ default: module.DevicesView })),
);
const WifiView = lazy(() =>
	import("@/features/wifi").then((module) => ({ default: module.WifiView })),
);
const ParentalView = lazy(() =>
	import("@/features/parental").then((module) => ({ default: module.ParentalView })),
);
const SystemView = lazy(() =>
	import("@/features/system").then((module) => ({ default: module.SystemView })),
);
const GlobalSearchDialog = lazy(() =>
	import("@/components/layout/global-search-dialog").then((module) => ({
		default: module.GlobalSearchDialog,
	})),
);

function LazyGlobalSearchMount({ onOpenNotifications }: { onOpenNotifications: () => void }) {
	const globalSearchOpen = useRouterStore((state) => state.globalSearchOpen);
	const [hasOpened, setHasOpened] = useState(globalSearchOpen);

	if (globalSearchOpen && !hasOpened) {
		setHasOpened(true);
	}

	if (!hasOpened && !globalSearchOpen) {
		return null;
	}

	return (
		<Suspense fallback={null}>
			<GlobalSearchDialog onOpenNotifications={onOpenNotifications} />
		</Suspense>
	);
}

export function AppShell() {
	const activeView = useRouterStore((state) => state.activeView);
	const [notificationsOpen, setNotificationsOpen] = useState(false);

	const handleOpenNotifications = useCallback(() => {
		setNotificationsOpen(true);
	}, []);

	return (
		<div className="flex h-dvh w-full overflow-hidden bg-background text-foreground">
			<Sidebar />

			<div className="flex min-w-0 flex-1 flex-col overflow-hidden">
				<TopBar
					notificationsOpen={notificationsOpen}
					onNotificationsOpenChange={setNotificationsOpen}
				/>

				<ScrollArea className="min-h-0 flex-1 overflow-hidden">
					<main className="mx-auto w-full max-w-5xl space-y-6 p-6">
						{activeView === "overview" ? <OverviewView /> : null}
						{activeView !== "overview" ? (
							<Suspense fallback={<div className="min-h-48" aria-busy="true" />}>
								{activeView === "devices" ? <DevicesView /> : null}
								{activeView === "wifi" ? <WifiView /> : null}
								{activeView === "parental" ? <ParentalView /> : null}
								{activeView === "system" ? <SystemView /> : null}
							</Suspense>
						) : null}
					</main>
				</ScrollArea>

				<footer className="flex shrink-0 items-center justify-between gap-4 border-t border-border bg-background/95 px-6 py-2 text-xs text-muted-foreground">
					<p className="min-w-0 truncate">{APP_CONFIG.compatibility.disclaimer}</p>
					<div className="flex shrink-0 items-center gap-3">
						<span className="hidden shrink-0 items-center gap-1.5 font-mono text-[11px] lg:inline-flex">
							<ShieldCheckIcon className="size-3.5 shrink-0" aria-hidden="true" />
							<span>{APP_CONFIG.compatibility.localOnlyLabel}</span>
						</span>
						<span className="hidden h-3 w-px bg-border lg:block" aria-hidden="true" />
						<ProjectLinks variant="footer" />
					</div>
				</footer>
			</div>

			<LazyGlobalSearchMount onOpenNotifications={handleOpenNotifications} />
		</div>
	);
}
