import { RadarIcon, SlidersHorizontalIcon, WifiIcon } from "lucide-react";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { WifiAdvancedControls } from "@/features/wifi/advanced/wifi-advanced-controls";
import { WifiNetworksTab } from "@/features/wifi/networks/wifi-networks-tab";
import { WifiScannerPanel } from "@/features/wifi/scanner/wifi-scanner-panel";
import { useRouterStore, type WifiSubTab } from "@/stores/router-store";

export function WifiView() {
	const wifiTab = useRouterStore((state) => state.wifiTab);
	const setWifiTab = useRouterStore((state) => state.setWifiTab);

	return (
		<section aria-label="Wi-Fi management" className="space-y-4">
			<Tabs
				value={wifiTab}
				onValueChange={(value) => setWifiTab(value as WifiSubTab)}
				className="gap-4"
			>
				<TabsList className="w-fit max-w-full flex-wrap justify-start gap-1 rounded-xl p-1">
					<TabsTrigger value="networks" className="rounded-lg px-3 py-1.5 text-xs">
						<WifiIcon className="size-3.5 shrink-0" aria-hidden="true" />
						<span>Networks</span>
					</TabsTrigger>
					<TabsTrigger value="advanced" className="rounded-lg px-3 py-1.5 text-xs">
						<SlidersHorizontalIcon className="size-3.5 shrink-0" aria-hidden="true" />
						<span>Radio &amp; Advanced</span>
					</TabsTrigger>
					<TabsTrigger value="scanner" className="rounded-lg px-3 py-1.5 text-xs">
						<RadarIcon className="size-3.5 shrink-0" aria-hidden="true" />
						<span>Nearby Scan</span>
					</TabsTrigger>
				</TabsList>

				<TabsContent value="networks" className="mt-0">
					<WifiNetworksTab />
				</TabsContent>

				<TabsContent value="advanced" className="mt-0">
					<WifiAdvancedControls />
				</TabsContent>

				<TabsContent value="scanner" className="mt-0">
					<WifiScannerPanel />
				</TabsContent>
			</Tabs>
		</section>
	);
}
