import { AlertCircleIcon, BellRingIcon, XIcon } from "lucide-react";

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

const MAX_VISIBLE_UNKNOWN_DEVICES = 3;

export function AppShell() {
	const activeView = useRouterStore((state) => state.activeView);
	const refreshError = useRouterStore((state) => state.refreshError);
	const clearError = useRouterStore((state) => state.clearError);
	const recentUnknownDevices = useRouterStore((state) => state.recentUnknownDevices);
	const dismissUnknownDevices = useRouterStore((state) => state.dismissUnknownDevices);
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

			<div className="flex min-w-0 flex-1 flex-col">
				<TopBar />

				<ScrollArea className="min-h-0 flex-1">
					<main className="mx-auto w-full max-w-5xl space-y-6 p-6">
						{recentUnknownDevices.length > 0 ? (
							<Alert className="rounded-xl border-band-24g/40 bg-card pr-10">
								<BellRingIcon className="size-4 text-band-24g" aria-hidden="true" />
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
											className="shrink-0 border-band-24g/35 bg-band-24g/10 text-foreground transition-colors duration-150 hover:bg-band-24g/20"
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
									className="absolute top-2.5 right-2.5 text-muted-foreground transition-colors duration-150 hover:text-foreground"
								>
									<XIcon className="size-3.5" aria-hidden="true" />
								</Button>
							</Alert>
						) : null}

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
