import { useState } from "react";
import { AlertTriangleIcon, InfoIcon, PowerIcon } from "lucide-react";

import { UnsupportedCapabilityAlert } from "@/components/unsupported-capability-alert";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { APP_CONFIG } from "@/config/app";
import { RebootConfirmDialog } from "@/features/overview";
import { resolveRouterCapabilities } from "@/lib/router-capabilities";
import { useRouterStore } from "@/stores/router-store";

export interface PowerActionsCardProps {
	gatewayHost?: string;
}

export function PowerActionsCard({ gatewayHost }: PowerActionsCardProps) {
	const routerInfo = useRouterStore((state) =>
		state.dashboard?.info
			? state.dashboard.info
			: state.connection.status === "connected"
				? state.connection.info
				: null,
	);
	const [rebootDialogOpen, setRebootDialogOpen] = useState(false);
	const capabilities = resolveRouterCapabilities(routerInfo);

	return (
		<>
			<Card className="gap-0 overflow-hidden rounded-xl border-border bg-card py-0 shadow-none">
				<CardHeader className="gap-1 px-5 pt-4 pb-3">
					<CardTitle>
						<h2 className="flex items-center gap-2 text-sm leading-none font-semibold text-foreground">
							<PowerIcon className="size-4 text-muted-foreground" aria-hidden="true" />
							<span>Power Control</span>
						</h2>
					</CardTitle>
					<CardDescription className="text-xs text-muted-foreground">
						Restart your router safely when resolving local network issues.
					</CardDescription>
				</CardHeader>

				{!capabilities.reboot ? (
					<CardContent className="px-5 pb-4">
						<UnsupportedCapabilityAlert
							feature="Router Reboot"
							adapterLabel={capabilities.adapterLabel}
						/>
					</CardContent>
				) : (
					<>
						<CardContent className="px-5 pb-4">
							<div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
								<Alert variant="caution" className="h-full px-3.5 py-2.5">
									<AlertTriangleIcon aria-hidden="true" />
									<AlertDescription>
										Rebooting interrupts Wi-Fi and internet for all connected devices for 1–2
										minutes. {APP_CONFIG.name} will disconnect cleanly while your router restarts.
									</AlertDescription>
								</Alert>

								<div
									role="note"
									className="flex h-full items-start gap-2.5 rounded-r-md border-l-2 border-l-border bg-muted/40 px-3.5 py-2.5"
								>
									<InfoIcon
										className="mt-0.5 size-3.5 shrink-0 text-muted-foreground"
										aria-hidden="true"
									/>
									<p className="text-xs leading-relaxed text-muted-foreground">
										ISP-managed standard{" "}
										<code className="rounded border border-border bg-card px-1 py-0.5 font-mono text-xs text-foreground">
											{APP_CONFIG.defaults.username}
										</code>{" "}
										accounts may restrict remote reboot. If the router declines this command,
										restart the unit manually or sign in with an elevated administrator account.
									</p>
								</div>
							</div>
						</CardContent>

						<div className="flex flex-wrap items-center justify-between gap-3 border-t border-border bg-muted/25 px-5 py-3">
							<p className="min-w-0 truncate text-xs text-muted-foreground">
								{gatewayHost ? (
									<>
										Target:{" "}
										<span className="font-mono text-foreground tabular-nums">{gatewayHost}</span>
									</>
								) : (
									"Confirmation required before restarting."
								)}
							</p>

							<Button
								type="button"
								variant="destructive"
								size="sm"
								onClick={() => setRebootDialogOpen(true)}
								className="shrink-0"
							>
								<PowerIcon className="size-3.5" aria-hidden="true" />
								<span>Reboot Router</span>
							</Button>
						</div>
					</>
				)}
			</Card>

			{capabilities.reboot ? (
				<RebootConfirmDialog
					open={rebootDialogOpen}
					onOpenChange={setRebootDialogOpen}
					gatewayHost={gatewayHost}
				/>
			) : null}
		</>
	);
}
