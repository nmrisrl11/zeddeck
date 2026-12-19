import { useId, useMemo, useState } from "react";
import { ChevronDownIcon, ChevronUpIcon, InfoIcon, WifiIcon } from "lucide-react";

import { UnsupportedCapabilityAlert } from "@/components/unsupported-capability-alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { parseWifiApIndex, partitionWifiNetworks } from "@/features/wifi/networks/wifi-diff";
import { WifiNetworkCard } from "@/features/wifi/networks/wifi-network-card";
import { resolveRouterCapabilities } from "@/lib/router-capabilities";
import { useRouterStore } from "@/stores/router-store";
import type { ConnectedDevice, WifiNetwork } from "@/types/router";

const EMPTY_WIFI: readonly WifiNetwork[] = [];
const EMPTY_DEVICES: readonly ConnectedDevice[] = [];

function buildClientCounts(
	networks: readonly WifiNetwork[],
	devices: readonly ConnectedDevice[],
	primaryNetworks: readonly WifiNetwork[],
): ReadonlyMap<string, number> {
	const counts = new Map<string, number>();
	const byApIndex = new Map<number, string>();
	const byBandAndSsid = new Map<string, string>();
	const primaryByBand = new Map<WifiNetwork["band"], string>();

	for (const network of networks) {
		const apIndex = parseWifiApIndex(network.id);
		if (apIndex !== null) {
			byApIndex.set(apIndex, network.id);
		}
		const trimmedSsid = network.ssid.trim();
		if (trimmedSsid.length > 0 && !byBandAndSsid.has(`${network.band}:${trimmedSsid}`)) {
			byBandAndSsid.set(`${network.band}:${trimmedSsid}`, network.id);
		}
	}

	for (const network of primaryNetworks) {
		if (!primaryByBand.has(network.band)) {
			primaryByBand.set(network.band, network.id);
		}
	}

	for (const device of devices) {
		if (device.interface === "lan") {
			continue;
		}
		const band: WifiNetwork["band"] = device.interface === "wifi_5g" ? "5G" : "2.4G";
		const trimmedSsid = device.ssidName?.trim() ?? "";
		const targetId =
			(device.ssidIndex !== null ? byApIndex.get(device.ssidIndex) : undefined) ??
			(trimmedSsid.length > 0 ? byBandAndSsid.get(`${band}:${trimmedSsid}`) : undefined) ??
			primaryByBand.get(band);

		if (targetId) {
			counts.set(targetId, (counts.get(targetId) ?? 0) + 1);
		}
	}

	return counts;
}

export function WifiNetworksTab() {
	const dashboard = useRouterStore((state) => state.dashboard);
	const routerInfo = useRouterStore((state) =>
		state.dashboard?.info
			? state.dashboard.info
			: state.connection.status === "connected"
				? state.connection.info
				: null,
	);
	const updateWifiNetwork = useRouterStore((state) => state.updateWifiNetwork);

	const [showAdditional, setShowAdditional] = useState(false);
	const additionalSectionId = useId();

	const capabilities = resolveRouterCapabilities(routerInfo);
	const canEditWifi = capabilities.wifiNetworks;
	const networks = dashboard?.wifi ?? EMPTY_WIFI;
	const devices = dashboard?.devices ?? EMPTY_DEVICES;

	const { primary, additional, sharedPrimarySsid } = useMemo(
		() => partitionWifiNetworks(networks),
		[networks],
	);

	const clientCounts = useMemo(
		() => buildClientCounts(networks, devices, primary),
		[networks, devices, primary],
	);

	if (dashboard === null) {
		return (
			<Card className="flex flex-col items-center justify-center rounded-xl border-border bg-card px-6 py-12 text-center shadow-none">
				<div className="mb-3 flex size-10 items-center justify-center rounded-lg border border-border bg-muted text-muted-foreground">
					<WifiIcon className="size-5" aria-hidden="true" />
				</div>
				<h2 className="text-sm font-semibold text-foreground">Loading wireless networks…</h2>
				<p className="mt-1 max-w-sm text-xs text-muted-foreground">
					Fetching 2.4 GHz and 5 GHz SSID settings from your local gateway.
				</p>
			</Card>
		);
	}

	if (networks.length === 0) {
		if (!canEditWifi) {
			return (
				<UnsupportedCapabilityAlert
					feature="Wi-Fi Network Configuration"
					adapterLabel={capabilities.adapterLabel}
				/>
			);
		}
		return (
			<Card className="flex flex-col items-center justify-center rounded-xl border-border bg-card px-6 py-12 text-center shadow-none">
				<div className="mb-3 flex size-10 items-center justify-center rounded-lg border border-border bg-muted text-muted-foreground">
					<WifiIcon className="size-5" aria-hidden="true" />
				</div>
				<h2 className="text-sm font-semibold text-foreground">No Wi-Fi networks detected</h2>
				<p className="mt-1 max-w-sm text-xs text-muted-foreground">
					Your router did not return any configurable wireless SSID slots. Try refreshing to check
					again.
				</p>
			</Card>
		);
	}

	const additionalNoun = additional.length === 1 ? "slot" : "slots";

	return (
		<div className="space-y-4">
			{!canEditWifi ? (
				<UnsupportedCapabilityAlert
					feature="Wi-Fi Network Configuration"
					adapterLabel={capabilities.adapterLabel}
					description="Wireless network settings are displayed read-only because editing SSIDs is not supported on this router model or ISP firmware."
				/>
			) : null}

			{sharedPrimarySsid ? (
				<div
					role="note"
					className="flex items-start gap-2.5 rounded-xl border border-border bg-muted/40 px-4 py-3 text-xs"
				>
					<InfoIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
					<p className="min-w-0 leading-relaxed text-muted-foreground">
						<span className="font-medium text-foreground">Band Steering may be active.</span>{" "}
						Primary 2.4 GHz and 5 GHz networks share{" "}
						<span className="font-mono wrap-anywhere text-foreground">{sharedPrimarySsid}</span>.
						Editing one band will split them into separate network names.
					</p>
				</div>
			) : null}

			<div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
				{primary.map((network) => (
					<WifiNetworkCard
						key={network.id}
						network={network}
						clientCount={clientCounts.get(network.id) ?? 0}
						readOnly={!canEditWifi}
						onUpdateWifi={updateWifiNetwork}
					/>
				))}
			</div>

			{additional.length > 0 ? (
				<div className="space-y-4 pt-1">
					<div className="flex items-center gap-3">
						<Button
							type="button"
							variant="outline"
							size="sm"
							aria-expanded={showAdditional}
							aria-controls={showAdditional ? additionalSectionId : undefined}
							onClick={() => setShowAdditional((prev) => !prev)}
						>
							{showAdditional ? (
								<>
									<ChevronUpIcon className="size-4" aria-hidden="true" />
									<span>Hide additional SSID {additionalNoun}</span>
								</>
							) : (
								<>
									<ChevronDownIcon className="size-4" aria-hidden="true" />
									<span>
										Show {additional.length} additional SSID {additionalNoun}
									</span>
								</>
							)}
						</Button>
						<div className="h-px flex-1 bg-border" aria-hidden="true" />
					</div>

					{showAdditional ? (
						<div id={additionalSectionId} className="grid grid-cols-1 gap-4 lg:grid-cols-2">
							{additional.map((network) => (
								<WifiNetworkCard
									key={network.id}
									network={network}
									clientCount={clientCounts.get(network.id) ?? 0}
									readOnly={!canEditWifi}
									onUpdateWifi={updateWifiNetwork}
								/>
							))}
						</div>
					) : null}
				</div>
			) : null}
		</div>
	);
}
