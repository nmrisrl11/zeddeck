import { LaptopIcon, SearchXIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export interface DevicesEmptyStateProps {
	hasDevices: boolean;
	hasActiveFilters: boolean;
	onClearFilters: () => void;
}

export function DevicesEmptyState({
	hasDevices,
	hasActiveFilters,
	onClearFilters,
}: DevicesEmptyStateProps) {
	return (
		<Card className="flex flex-col items-center justify-center rounded-xl border-border bg-card px-6 py-12 text-center shadow-none">
			<div className="mb-3 flex size-10 items-center justify-center rounded-lg border border-border bg-muted text-muted-foreground">
				{hasDevices ? (
					<SearchXIcon className="size-5" aria-hidden="true" />
				) : (
					<LaptopIcon className="size-5" aria-hidden="true" />
				)}
			</div>
			<h2 className="text-sm font-semibold text-foreground">
				{hasDevices ? "No matching devices" : "No connected devices"}
			</h2>
			<p className="mt-1 max-w-sm text-xs text-muted-foreground">
				{hasDevices
					? "No connected clients match your current search or band filter."
					: "Your router is not reporting any active Wi-Fi or wired LAN clients right now."}
			</p>
			{hasDevices && hasActiveFilters ? (
				<Button type="button" variant="outline" size="sm" onClick={onClearFilters} className="mt-4">
					Clear filters
				</Button>
			) : null}
		</Card>
	);
}
