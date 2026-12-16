import { RadioIcon, RefreshCwIcon } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { getWifiBandMeta } from "@/lib/device-display";
import { cn } from "@/lib/utils";
import type { WifiRadioState } from "@/types/router";

export interface WifiRadioCardProps {
	idPrefix: string;
	radios: readonly WifiRadioState[];
	isInitialLoading: boolean;
	isReloading: boolean;
	disabled: boolean;
	onReload: () => void;
	onEnableRadio: (radioId: string) => void;
	onRequestDisableRadio: (radio: WifiRadioState) => void;
}

export function WifiRadioCard({
	idPrefix,
	radios,
	isInitialLoading,
	isReloading,
	disabled,
	onReload,
	onEnableRadio,
	onRequestDisableRadio,
}: WifiRadioCardProps) {
	return (
		<Card className="gap-0 rounded-xl border-border bg-card py-0 shadow-none">
			<CardHeader className="flex flex-row items-start justify-between gap-3 border-b border-border px-5 py-4">
				<div className="min-w-0 space-y-1">
					<CardTitle>
						<h2 className="flex items-center gap-2 text-sm leading-none font-semibold text-foreground">
							<RadioIcon className="size-4 shrink-0 text-primary" aria-hidden="true" />
							<span>Master Radio Power</span>
						</h2>
					</CardTitle>
					<CardDescription className="text-xs text-muted-foreground">
						Control physical 2.4 GHz and 5 GHz wireless transmitters on your router.
					</CardDescription>
				</div>
				<Button
					type="button"
					variant="outline"
					size="sm"
					disabled={disabled}
					onClick={onReload}
					className="shrink-0 transition-colors duration-150"
				>
					<RefreshCwIcon
						className={cn("size-3.5", isReloading && "motion-safe:animate-spin")}
						aria-hidden="true"
					/>
					<span>Reload</span>
				</Button>
			</CardHeader>

			<CardContent className="px-5 py-4">
				{isInitialLoading ? (
					<p className="py-4 text-xs text-muted-foreground">Loading radio power state…</p>
				) : radios.length === 0 ? (
					<p className="py-4 text-xs text-muted-foreground">
						Master radio switches are not exposed by this router firmware.
					</p>
				) : (
					<div className="divide-y divide-border rounded-lg border border-border bg-muted/30">
						{radios.map((radio) => {
							const bandMeta = getWifiBandMeta(radio.band);
							const switchId = `${idPrefix}-radio-${radio.id}`;
							const descId = `${switchId}-desc`;
							return (
								<div key={radio.id} className="flex items-center justify-between gap-4 px-3.5 py-3">
									<div className="min-w-0 space-y-1">
										<div className="flex items-center gap-2">
											<Badge
												variant="outline"
												className={cn("shrink-0 rounded-md font-mono text-xs", bandMeta.badgeClass)}
											>
												{bandMeta.label}
											</Badge>
											<Label
												htmlFor={switchId}
												className="cursor-pointer truncate text-sm font-medium text-foreground"
											>
												{bandMeta.longLabel} Radio
											</Label>
										</div>
										<p id={descId} className="text-xs text-muted-foreground">
											{radio.enabled
												? "Radio active and broadcasting enabled SSIDs."
												: "Radio powered off — all SSIDs on this band are offline."}
										</p>
									</div>
									<Switch
										id={switchId}
										checked={radio.enabled}
										disabled={disabled}
										aria-describedby={descId}
										onCheckedChange={(checked) => {
											if (!checked) {
												onRequestDisableRadio(radio);
												return;
											}
											onEnableRadio(radio.id);
										}}
										className="shrink-0"
									/>
								</div>
							);
						})}
					</div>
				)}
			</CardContent>
		</Card>
	);
}
