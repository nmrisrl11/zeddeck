import { AlertCircleIcon, XIcon } from "lucide-react";

import { Sidebar } from "@/components/layout/sidebar";
import { TopBar } from "@/components/layout/top-bar";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ScrollArea } from "@/components/ui/scroll-area";
import { DevicesView } from "@/features/devices";
import { OverviewView } from "@/features/overview";
import { formatUptime, getRouterErrorGuidance } from "@/lib/formatters";
import { useRouterStore } from "@/stores/router-store";

function PreviewWorkspace({
	title,
	description,
	phaseNote,
	stats,
}: {
	title: string;
	description: string;
	phaseNote: string;
	stats: readonly { label: string; value: string }[];
}) {
	return (
		<Card className="rounded-xl border-border bg-card">
			<CardHeader>
				<div className="flex items-center justify-between gap-3">
					<CardTitle className="text-base font-semibold">{title}</CardTitle>
					<Badge variant="secondary" className="rounded-md font-mono text-xs">
						Live Preview
					</Badge>
				</div>
				<CardDescription>{description}</CardDescription>
			</CardHeader>
			<CardContent className="space-y-4">
				<dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
					{stats.map((item) => (
						<div
							key={item.label}
							className="space-y-1 rounded-lg border border-border bg-muted/40 p-3"
						>
							<dt className="text-xs text-muted-foreground">{item.label}</dt>
							<dd className="truncate font-mono text-sm font-medium text-foreground tabular-nums">
								{item.value}
							</dd>
						</div>
					))}
				</dl>
				<p className="text-xs text-muted-foreground">{phaseNote}</p>
			</CardContent>
		</Card>
	);
}

export function AppShell() {
	const activeView = useRouterStore((state) => state.activeView);
	const dashboard = useRouterStore((state) => state.dashboard);
	const savedProfile = useRouterStore((state) => state.savedProfile);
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

						{activeView === "wifi" ? (
							<PreviewWorkspace
								title="Wi-Fi Networks"
								description="Live wireless SSID inventory fetched from your router."
								phaseNote="Interactive 2.4 GHz / 5 GHz SSID and passphrase editing with safety confirmation arrives in Phase 5."
								stats={
									dashboard && dashboard.wifi.length > 0
										? dashboard.wifi.map((net) => ({
												label: `${net.band} · ${net.enabled ? "Enabled" : "Disabled"}`,
												value: net.ssid || "Unnamed SSID",
											}))
										: [{ label: "Detected Networks", value: "0" }]
								}
							/>
						) : null}

						{activeView === "system" ? (
							<PreviewWorkspace
								title="System & Session"
								description="Hardware details and Windows Credential Manager status."
								phaseNote="Router reboot confirmation and saved-credential management controls arrive in Phase 5."
								stats={[
									{ label: "Router Model", value: dashboard?.info.model ?? "ZTE F670L" },
									{ label: "Uptime", value: formatUptime(dashboard?.status.uptimeSeconds) },
									{
										label: "Saved Credentials",
										value: savedProfile?.hasSavedPassword
											? "Stored in Credential Manager"
											: "Not saved",
									},
								]}
							/>
						) : null}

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
