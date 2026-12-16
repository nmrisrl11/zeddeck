import { AlertCircleIcon, XIcon } from "lucide-react";

import { Sidebar } from "@/components/layout/sidebar";
import { TopBar } from "@/components/layout/top-bar";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { DevicesView } from "@/features/devices";
import { OverviewView } from "@/features/overview";
import { ParentalView } from "@/features/parental";
import { SystemView } from "@/features/system";
import { WifiView } from "@/features/wifi";
import { getRouterErrorGuidance } from "@/lib/formatters";
import { useRouterStore } from "@/stores/router-store";

export function AppShell() {
	const activeView = useRouterStore((state) => state.activeView);
	const refreshError = useRouterStore((state) => state.refreshError);
	const clearError = useRouterStore((state) => state.clearError);

	const errorGuidance = refreshError ? getRouterErrorGuidance(refreshError) : null;

	return (
		<div className="flex h-dvh w-full overflow-hidden bg-background text-foreground">
			<Sidebar />

			<div className="flex min-w-0 flex-1 flex-col">
				<TopBar />

				<ScrollArea className="min-h-0 flex-1">
					<main className="mx-auto w-full max-w-5xl space-y-6 p-6">
						{errorGuidance ? (
							<Alert
								variant="destructive"
								className="rounded-xl border-destructive/40 bg-card pr-10"
							>
								<AlertCircleIcon className="size-4" aria-hidden="true" />
								<AlertTitle>{errorGuidance.title}</AlertTitle>
								<AlertDescription>{errorGuidance.description}</AlertDescription>
								<Button
									type="button"
									variant="ghost"
									size="icon-xs"
									aria-label="Dismiss refresh error"
									onClick={clearError}
									className="absolute top-2.5 right-2.5 text-muted-foreground transition-colors duration-150 hover:text-foreground"
								>
									<XIcon className="size-3.5" aria-hidden="true" />
								</Button>
							</Alert>
						) : null}

						{activeView === "overview" ? <OverviewView /> : null}
						{activeView === "devices" ? <DevicesView /> : null}
						{activeView === "wifi" ? <WifiView /> : null}
						{activeView === "parental" ? <ParentalView /> : null}
						{activeView === "system" ? <SystemView /> : null}

						<footer className="border-t border-border pt-4 text-xs text-muted-foreground">
							Open-source local tool for ZTE F670L routers. Not affiliated with ZTE Corporation or
							PLDT.
						</footer>
					</main>
				</ScrollArea>
			</div>
		</div>
	);
}
