import {
	AlertCircleIcon,
	AlertTriangleIcon,
	BellRingIcon,
	CheckCircle2Icon,
	ShieldCheckIcon,
	XIcon,
} from "lucide-react";

import { Sidebar } from "@/components/layout/sidebar";
import { TopBar } from "@/components/layout/top-bar";
import { ProjectLinks } from "@/components/project-links";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { APP_CONFIG } from "@/config/app";
import { DevicesView } from "@/features/devices";
import { OverviewView } from "@/features/overview";
import { ParentalView } from "@/features/parental";
import { SystemView } from "@/features/system";
import { WifiView } from "@/features/wifi";
import { getRouterErrorGuidance } from "@/lib/formatters";
import { useRouterStore } from "@/stores/router-store";

const MAX_VISIBLE_UNKNOWN_DEVICES = 3;

export function AppShell() {
	const activeView = useRouterStore((state) => state.activeView);
	const refreshError = useRouterStore((state) => state.refreshError);
	const clearError = useRouterStore((state) => state.clearError);
	const recentUnknownDevices = useRouterStore((state) => state.recentUnknownDevices);
	const dismissUnknownDevices = useRouterStore((state) => state.dismissUnknownDevices);
	const wanAlert = useRouterStore((state) => state.wanAlert);
	const dismissWanAlert = useRouterStore((state) => state.dismissWanAlert);
	const openDevicesWithBand = useRouterStore((state) => state.openDevicesWithBand);

	const errorGuidance = refreshError ? getRouterErrorGuidance(refreshError) : null;
	const visibleUnknownDevices = recentUnknownDevices.slice(0, MAX_VISIBLE_UNKNOWN_DEVICES);
	const remainingUnknownCount = Math.max(
		0,
		recentUnknownDevices.length - visibleUnknownDevices.length,
	);

	return (
		<div className="flex h-dvh w-full overflow-hidden bg-background text-foreground">
			<Sidebar />

			<div className="flex min-w-0 flex-1 flex-col overflow-hidden">
				<TopBar />

				<ScrollArea className="min-h-0 flex-1 overflow-hidden">
					<main className="mx-auto w-full max-w-5xl space-y-6 p-6">
						{wanAlert ? (
							wanAlert.status === "offline" ? (
								<Alert variant="warning" className="rounded-xl pr-10">
									<AlertTriangleIcon className="size-4" aria-hidden="true" />
									<AlertTitle className="text-foreground">WAN internet disconnected</AlertTitle>
									<AlertDescription className="text-muted-foreground">
										<span className="font-mono text-foreground">{wanAlert.wanName}</span> lost its
										internet connection. Local LAN router controls remain available.
									</AlertDescription>
									<Button
										type="button"
										variant="ghost"
										size="icon-xs"
										aria-label="Dismiss WAN status alert"
										onClick={dismissWanAlert}
										className="absolute top-2.5 right-2.5 text-muted-foreground hover:text-foreground"
									>
										<XIcon className="size-3.5" aria-hidden="true" />
									</Button>
								</Alert>
							) : (
								<div
									role="status"
									aria-live="polite"
									className="relative flex items-start gap-3 rounded-xl border border-status-online/25 bg-status-online/10 px-4 py-3 pr-10 text-sm text-foreground"
								>
									<CheckCircle2Icon
										className="mt-0.5 size-4 shrink-0 text-status-online"
										aria-hidden="true"
									/>
									<div className="min-w-0 space-y-0.5">
										<p className="leading-snug font-medium text-foreground">
											WAN internet restored
										</p>
										<p className="text-xs text-muted-foreground">
											<span className="font-mono text-foreground">{wanAlert.wanName}</span> is back
											online.
										</p>
									</div>
									<Button
										type="button"
										variant="ghost"
										size="icon-xs"
										aria-label="Dismiss WAN status alert"
										onClick={dismissWanAlert}
										className="absolute top-2.5 right-2.5 text-muted-foreground hover:text-foreground"
									>
										<XIcon className="size-3.5" aria-hidden="true" />
									</Button>
								</div>
							)
						) : null}

						{recentUnknownDevices.length > 0 ? (
							<Alert variant="warning" className="rounded-xl pr-10">
								<BellRingIcon className="size-4" aria-hidden="true" />
								<AlertTitle className="text-foreground">
									{recentUnknownDevices.length === 1
										? "New device detected on your network"
										: `${recentUnknownDevices.length} new devices detected on your network`}
								</AlertTitle>
								<AlertDescription className="mt-1 justify-items-stretch text-muted-foreground">
									<div className="flex w-full flex-wrap items-center justify-between gap-3">
										<div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
											{visibleUnknownDevices.map((device) => {
												const host = device.hostname.trim();
												return (
													<span
														key={device.macAddress}
														className="inline-flex min-w-0 items-center gap-1.5"
													>
														{host ? (
															<span
																title={host}
																className="max-w-44 truncate font-medium text-foreground"
															>
																{host}
															</span>
														) : null}
														<span className="font-mono text-xs text-foreground tabular-nums">
															{device.macAddress}
														</span>
													</span>
												);
											})}
											{remainingUnknownCount > 0 ? (
												<span className="font-mono text-xs text-muted-foreground tabular-nums">
													+{remainingUnknownCount} more
												</span>
											) : null}
										</div>
										<Button
											type="button"
											variant="outline"
											size="xs"
											onClick={() => openDevicesWithBand("all")}
											className="shrink-0"
										>
											View Devices
										</Button>
									</div>
								</AlertDescription>
								<Button
									type="button"
									variant="ghost"
									size="icon-xs"
									aria-label="Dismiss unknown device alert"
									onClick={dismissUnknownDevices}
									className="absolute top-2.5 right-2.5 text-muted-foreground hover:text-foreground"
								>
									<XIcon className="size-3.5" aria-hidden="true" />
								</Button>
							</Alert>
						) : null}

						{errorGuidance ? (
							<Alert variant="destructive" className="rounded-xl pr-10">
								<AlertCircleIcon className="size-4" aria-hidden="true" />
								<AlertTitle>{errorGuidance.title}</AlertTitle>
								<AlertDescription>{errorGuidance.description}</AlertDescription>
								<Button
									type="button"
									variant="ghost"
									size="icon-xs"
									aria-label="Dismiss refresh error"
									onClick={clearError}
									className="absolute top-2.5 right-2.5 text-muted-foreground hover:text-foreground"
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
		</div>
	);
}
