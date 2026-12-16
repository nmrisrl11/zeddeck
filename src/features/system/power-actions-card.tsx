import { useState } from "react";
import { AlertTriangleIcon, InfoIcon, PowerIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { RebootConfirmDialog } from "@/features/overview";

export interface PowerActionsCardProps {
	gatewayHost?: string;
}

export function PowerActionsCard({ gatewayHost }: PowerActionsCardProps) {
	const [rebootDialogOpen, setRebootDialogOpen] = useState(false);

	return (
		<>
			<Card className="flex flex-col gap-0 rounded-xl border-border bg-card py-0 shadow-none">
				<CardHeader className="gap-1 px-5 pt-5 pb-4">
					<CardTitle>
						<h2 className="flex items-center gap-2 text-sm leading-none font-semibold text-foreground">
							<PowerIcon className="size-4 text-destructive" aria-hidden="true" />
							<span>Power Control</span>
						</h2>
					</CardTitle>
					<CardDescription className="text-xs text-muted-foreground">
						Restart your router safely when resolving local network issues.
					</CardDescription>
				</CardHeader>

				<CardContent className="flex flex-1 flex-col justify-between gap-4 px-5 pb-5">
					<div className="space-y-3">
						<div className="flex items-start gap-2.5 rounded-lg border border-band-24g/25 bg-band-24g/10 p-3.5">
							<AlertTriangleIcon
								className="mt-0.5 size-4 shrink-0 text-band-24g"
								aria-hidden="true"
							/>
							<p className="text-xs leading-relaxed text-foreground">
								Rebooting interrupts Wi-Fi and internet for all connected devices for 1–2 minutes.
								ZedDeck will disconnect cleanly while your router restarts.
							</p>
						</div>

						<div className="flex items-start gap-2.5 rounded-lg border border-border bg-muted/35 p-3.5">
							<InfoIcon
								className="mt-0.5 size-4 shrink-0 text-muted-foreground"
								aria-hidden="true"
							/>
							<p className="text-xs leading-relaxed text-muted-foreground">
								ISP-managed standard{" "}
								<code className="rounded bg-card px-1 py-0.5 font-mono text-xs text-foreground">
									admin
								</code>{" "}
								accounts may restrict remote reboot. If the router declines this command, restart
								the unit manually or sign in with an elevated administrator account.
							</p>
						</div>
					</div>

					<div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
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
							className="shrink-0 transition-colors duration-150"
						>
							<PowerIcon className="size-3.5" aria-hidden="true" />
							<span>Reboot Router</span>
						</Button>
					</div>
				</CardContent>
			</Card>

			<RebootConfirmDialog
				open={rebootDialogOpen}
				onOpenChange={setRebootDialogOpen}
				gatewayHost={gatewayHost}
			/>
		</>
	);
}
