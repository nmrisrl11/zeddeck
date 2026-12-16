import { RadarIcon, SlidersHorizontalIcon, WifiIcon } from "lucide-react";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { WifiAdvancedControls } from "@/features/wifi/wifi-advanced-controls";
import { WifiNetworksTab } from "@/features/wifi/wifi-networks-tab";
import { WifiScannerPanel } from "@/features/wifi/wifi-scanner-panel";

export function WifiView() {
	return (
		<section aria-label="Wi-Fi management" className="space-y-4">
			<Tabs defaultValue="networks" className="gap-4">
				<TabsList className="h-auto flex-wrap gap-1 rounded-xl border border-border bg-muted/60 p-1">
					<TabsTrigger
						value="networks"
						className="rounded-lg px-3 py-1.5 text-xs font-medium transition-colors duration-150 data-[state=active]:border-white/10 data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-none"
					>
						<WifiIcon className="size-3.5" aria-hidden="true" />
						<span>Networks</span>
					</TabsTrigger>
					<TabsTrigger
						value="advanced"
						className="rounded-lg px-3 py-1.5 text-xs font-medium transition-colors duration-150 data-[state=active]:border-white/10 data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-none"
					>
						<SlidersHorizontalIcon className="size-3.5" aria-hidden="true" />
						<span>Radio &amp; Advanced</span>
					</TabsTrigger>
					<TabsTrigger
						value="scanner"
						className="rounded-lg px-3 py-1.5 text-xs font-medium transition-colors duration-150 data-[state=active]:border-white/10 data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-none"
					>
						<RadarIcon className="size-3.5" aria-hidden="true" />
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
