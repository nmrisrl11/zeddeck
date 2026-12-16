import { AlertCircleIcon, CableIcon, LaptopIcon, RouterIcon, WifiIcon, XIcon } from "lucide-react";

import { Sidebar } from "@/components/layout/sidebar";
import { TopBar } from "@/components/layout/top-bar";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ScrollArea } from "@/components/ui/scroll-area";
import { formatGatewayHost, formatUptime, getRouterErrorGuidance } from "@/lib/formatters";
import { useRouterStore } from "@/stores/router-store";
import type { DashboardState } from "@/types/router";

function OverviewWorkspace({ dashboard }: { dashboard: DashboardState | null }) {
	const status = dashboard?.status ?? null;
	const info = dashboard?.info ?? null;

	const metrics = [
		{
			label: "Total Devices",
			value: status ? String(status.totalDevices) : "—",
			icon: LaptopIcon,
			accentClass: "text-foreground",
		},
		{
			label: "5 GHz Clients",
			value: status ? String(status.wifi5gCount) : "—",
			icon: WifiIcon,
			accentClass: "text-band-5g",
		},
		{
			label: "2.4 GHz Clients",
			value: status ? String(status.wifi24gCount) : "—",
			icon: WifiIcon,
			accentClass: "text-band-24g",
		},
		{
			label: "Wired LAN",
			value: status ? String(status.lanCount) : "—",
			icon: CableIcon,
			accentClass: "text-band-lan",
		},
	];

	return (
		<div className="space-y-6">
			<section
				aria-label="Connected client summary"
				className="grid grid-cols-2 gap-4 lg:grid-cols-4"
			>
				{metrics.map((metric) => {
					const Icon = metric.icon;
					return (
						<Card key={metric.label} className="rounded-xl border-border bg-card py-4">
							<CardContent className="space-y-2 px-4">
								<div className="flex items-center justify-between">
									<span className="text-xs font-medium text-muted-foreground">{metric.label}</span>
									<Icon className={`size-4 ${metric.accentClass}`} aria-hidden="true" />
								</div>
								<p className="font-mono text-2xl font-semibold tracking-tight text-foreground tabular-nums">
									{metric.value}
								</p>
							</CardContent>
						</Card>
					);
				})}
			</section>

			<Card className="rounded-xl border-border bg-card">
				<CardHeader>
					<CardTitle className="flex items-center gap-2 text-sm font-semibold">
						<RouterIcon className="size-4 text-primary" aria-hidden="true" />
						<span>Router Summary</span>
					</CardTitle>
					<CardDescription>
						Live hardware and session telemetry from your local gateway.
					</CardDescription>
				</CardHeader>
				<CardContent>
					<dl className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-3">
						<div className="space-y-1">
							<dt className="text-xs text-muted-foreground">Model</dt>
							<dd className="font-mono text-foreground">{info?.model || "ZTE F670L"}</dd>
						</div>
						<div className="space-y-1">
							<dt className="text-xs text-muted-foreground">Gateway</dt>
							<dd className="font-mono text-foreground tabular-nums">
								{info ? formatGatewayHost(info.gatewayUrl) : "—"}
							</dd>
						</div>
						<div className="space-y-1">
							<dt className="text-xs text-muted-foreground">Uptime</dt>
							<dd className="font-mono text-foreground tabular-nums">
								{formatUptime(status?.uptimeSeconds)}
							</dd>
						</div>
						<div className="space-y-1">
							<dt className="text-xs text-muted-foreground">Firmware</dt>
							<dd className="truncate font-mono text-foreground">{info?.firmwareVersion ?? "—"}</dd>
						</div>
						<div className="space-y-1">
							<dt className="text-xs text-muted-foreground">Hardware</dt>
							<dd className="truncate font-mono text-foreground">{info?.hardwareVersion ?? "—"}</dd>
						</div>
						<div className="space-y-1">
							<dt className="text-xs text-muted-foreground">Active Wi-Fi SSIDs</dt>
							<dd className="font-mono text-foreground tabular-nums">
								{dashboard ? dashboard.wifi.filter((net) => net.enabled).length : "—"}
							</dd>
						</div>
					</dl>
				</CardContent>
			</Card>
		</div>
	);
}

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

						{activeView === "overview" ? <OverviewWorkspace dashboard={dashboard} /> : null}

						{activeView === "devices" ? (
							<PreviewWorkspace
								title="Connected Devices"
								description="Live client counts reported by your ZTE F670L router."
								phaseNote="Full searchable device table, band filter pills, copy actions, and local MAC nicknames arrive in Phase 4."
								stats={[
									{ label: "Total Clients", value: String(dashboard?.devices.length ?? 0) },
									{ label: "5 GHz Wi-Fi", value: String(dashboard?.status.wifi5gCount ?? 0) },
									{ label: "2.4 GHz Wi-Fi", value: String(dashboard?.status.wifi24gCount ?? 0) },
									{ label: "Wired LAN", value: String(dashboard?.status.lanCount ?? 0) },
								]}
							/>
						) : null}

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
