import { useEffect, useId, useRef, useState } from "react";
import { AlertCircleIcon, ShieldAlertIcon, SlidersHorizontalIcon } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { WifiBandSteeringCard } from "@/features/wifi/advanced/wifi-band-steering-card";
import { WifiChannelScanCard } from "@/features/wifi/advanced/wifi-channel-scan-card";
import { WifiRadioCard } from "@/features/wifi/advanced/wifi-radio-card";
import { WifiRadioConfirmDialog } from "@/features/wifi/advanced/wifi-radio-confirm-dialog";
import { WifiRadioScheduleCard } from "@/features/wifi/advanced/wifi-radio-schedule-card";
import { WifiRfSection } from "@/features/wifi/advanced/wifi-rf-section";
import { getRouterErrorGuidance } from "@/lib/formatters";
import { cn } from "@/lib/utils";
import { useRouterStore } from "@/stores/router-store";
import type { RouterErrorPayload, WifiRadioState } from "@/types/router";

interface FeatureToggleRow {
	key: string;
	label: string;
	description: string;
	tip?: string;
	value: boolean | null | undefined;
	onToggle: (next: boolean) => Promise<RouterErrorPayload | null>;
}

export function WifiAdvancedControls() {
	const wifiAdvanced = useRouterStore((state) => state.wifiAdvanced);
	const wifiAdvancedLoading = useRouterStore((state) => state.wifiAdvancedLoading);
	const refreshWifiAdvanced = useRouterStore((state) => state.refreshWifiAdvanced);
	const setWifiRadioEnabled = useRouterStore((state) => state.setWifiRadioEnabled);
	const setBandSteeringEnabled = useRouterStore((state) => state.setBandSteeringEnabled);
	const setIsolateAllSsid = useRouterStore((state) => state.setIsolateAllSsid);
	const setWpsEnabled = useRouterStore((state) => state.setWpsEnabled);
	const triggerChannelRefresh = useRouterStore((state) => state.triggerChannelRefresh);

	const [busyAction, setBusyAction] = useState<string | null>(null);
	const [actionError, setActionError] = useState<RouterErrorPayload | null>(null);
	const [channelStatus, setChannelStatus] = useState<string | null>(null);
	const [radioToDisable, setRadioToDisable] = useState<WifiRadioState | null>(null);
	const hasRequestedRef = useRef(false);
	const idPrefix = useId();

	useEffect(() => {
		if (wifiAdvanced !== null || wifiAdvancedLoading || hasRequestedRef.current) {
			return;
		}
		hasRequestedRef.current = true;
		void refreshWifiAdvanced().then((err) => {
			if (err) {
				setActionError(err);
			}
		});
	}, [wifiAdvanced, wifiAdvancedLoading, refreshWifiAdvanced]);

	async function runAction(
		actionKey: string,
		fn: () => Promise<RouterErrorPayload | null>,
	): Promise<RouterErrorPayload | null> {
		setBusyAction(actionKey);
		setActionError(null);
		const err = await fn();
		if (err) {
			setActionError(err);
		}
		setBusyAction(null);
		return err;
	}

	async function handleChannelRefresh() {
		setChannelStatus(null);
		const err = await runAction("channel-refresh", () => triggerChannelRefresh());
		if (!err) {
			setChannelStatus(
				"Automatic channel scan triggered. Wireless clients may reconnect briefly while channels settle.",
			);
		}
	}

	const isBusy = busyAction !== null || wifiAdvancedLoading;
	const errorGuidance = actionError ? getRouterErrorGuidance(actionError) : null;
	const isInitialLoading = wifiAdvanced === null && wifiAdvancedLoading;

	const featureRows: readonly FeatureToggleRow[] = [
		{
			key: "band-steering",
			label: "WLAN Band Steering",
			description:
				"Unifies 2.4 GHz and 5 GHz roaming so dual-band clients automatically move to the faster band.",
			value: wifiAdvanced?.bandSteeringEnabled,
			onToggle: (next) => runAction("band-steering", () => setBandSteeringEnabled(next)),
		},
		{
			key: "isolate-ssid",
			label: "Isolate All SSID (AP Isolation)",
			description:
				"Prevents wireless clients from discovering or communicating directly with each other.",
			value: wifiAdvanced?.isolateAllSsid,
			onToggle: (next) => runAction("isolate-ssid", () => setIsolateAllSsid(next)),
		},
		{
			key: "wps",
			label: "WPS (Wi-Fi Protected Setup)",
			description: "Enables push-button Wi-Fi pairing without entering the full passphrase.",
			tip: "Security tip: keeping WPS turned off is recommended to reduce brute-force PIN exposure.",
			value: wifiAdvanced?.wpsEnabled,
			onToggle: (next) => runAction("wps", () => setWpsEnabled(next)),
		},
	];

	return (
		<div className="space-y-4">
			{errorGuidance ? (
				<Alert variant="destructive" className="rounded-xl">
					<AlertCircleIcon className="size-4" aria-hidden="true" />
					<AlertTitle>{errorGuidance.title}</AlertTitle>
					<AlertDescription>{errorGuidance.description}</AlertDescription>
				</Alert>
			) : null}

			<div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
				<WifiRadioCard
					idPrefix={idPrefix}
					radios={wifiAdvanced?.radios ?? []}
					isInitialLoading={isInitialLoading}
					isReloading={wifiAdvancedLoading || busyAction === "refresh-adv"}
					disabled={isBusy}
					onReload={() => void runAction("refresh-adv", () => refreshWifiAdvanced())}
					onEnableRadio={(radioId) =>
						void runAction(`radio-${radioId}`, () => setWifiRadioEnabled(radioId, true))
					}
					onRequestDisableRadio={setRadioToDisable}
				/>

				<WifiRadioScheduleCard disabled={isBusy} />
			</div>

			<div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
				<Card className="gap-0 rounded-xl border-border bg-card py-0 shadow-none">
					<CardHeader className="border-b border-border px-5 py-4">
						<CardTitle>
							<h2 className="flex items-center gap-2 text-sm leading-none font-semibold text-foreground">
								<SlidersHorizontalIcon
									className="size-4 shrink-0 text-muted-foreground"
									aria-hidden="true"
								/>
								<span>Wireless Features</span>
							</h2>
						</CardTitle>
						<CardDescription className="text-xs text-muted-foreground">
							Roaming, client isolation, and pairing options reported by your router.
						</CardDescription>
					</CardHeader>
					<CardContent className="px-5 py-4">
						<div className="divide-y divide-border rounded-lg border border-border bg-muted/30">
							{featureRows.map((row) => {
								const switchId = `${idPrefix}-${row.key}`;
								const descId = `${switchId}-desc`;
								const available = row.value !== null && row.value !== undefined;
								return (
									<div key={row.key} className="flex items-start justify-between gap-4 px-3.5 py-3">
										<div className="min-w-0 space-y-1">
											<Label
												htmlFor={available ? switchId : undefined}
												className={cn(
													"text-sm font-medium text-foreground",
													available && "cursor-pointer",
												)}
											>
												{row.label}
											</Label>
											<p id={descId} className="text-xs text-muted-foreground">
												{row.description}
											</p>
											{row.tip ? (
												<p className="flex items-start gap-1.5 pt-0.5 text-xs text-muted-foreground">
													<ShieldAlertIcon
														className="mt-0.5 size-3.5 shrink-0 text-status-warning"
														aria-hidden="true"
													/>
													<span>{row.tip}</span>
												</p>
											) : null}
										</div>
										{available ? (
											<Switch
												id={switchId}
												checked={Boolean(row.value)}
												disabled={isBusy}
												aria-describedby={descId}
												onCheckedChange={(checked) => void row.onToggle(checked)}
												className="mt-0.5 shrink-0"
											/>
										) : (
											<Badge
												variant="outline"
												className="mt-0.5 shrink-0 rounded-md border-border text-xs text-muted-foreground"
											>
												{isInitialLoading ? "Loading…" : "Unavailable"}
											</Badge>
										)}
									</div>
								);
							})}
						</div>
					</CardContent>
				</Card>

				<WifiBandSteeringCard disabled={isBusy} />
			</div>

			<WifiRfSection disabled={isBusy} />

			<WifiChannelScanCard
				isScanning={busyAction === "channel-refresh"}
				disabled={isBusy}
				statusMessage={channelStatus}
				onTriggerScan={() => void handleChannelRefresh()}
				onDismissStatus={() => setChannelStatus(null)}
			/>

			<WifiRadioConfirmDialog
				radio={radioToDisable}
				onClose={() => setRadioToDisable(null)}
				onConfirmDisable={(radioId) => setWifiRadioEnabled(radioId, false)}
			/>
		</div>
	);
}
