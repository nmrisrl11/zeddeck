import { useRef } from "react";
import { SearchIcon, XIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DEVICE_INTERFACE_META } from "@/lib/device-display";
import { formatCount } from "@/lib/formatters";
import { cn } from "@/lib/utils";
import type { DeviceBandFilter } from "@/stores/router-store";

export interface DeviceBandCounts {
	readonly all: number;
	readonly wifi_5g: number;
	readonly wifi_24g: number;
	readonly lan: number;
}

export interface DevicesToolbarProps {
	searchQuery: string;
	onSearchChange: (value: string) => void;
	activeBand: DeviceBandFilter;
	onBandChange: (band: DeviceBandFilter) => void;
	counts: DeviceBandCounts;
}

interface BandFilterOption {
	readonly value: DeviceBandFilter;
	readonly label: string;
	readonly dotClass?: string;
}

const BAND_FILTER_OPTIONS: readonly BandFilterOption[] = [
	{ value: "all", label: "All" },
	{ value: "wifi_5g", label: DEVICE_INTERFACE_META.wifi_5g.label, dotClass: "bg-band-5g" },
	{ value: "wifi_24g", label: DEVICE_INTERFACE_META.wifi_24g.label, dotClass: "bg-band-24g" },
	{ value: "lan", label: DEVICE_INTERFACE_META.lan.label, dotClass: "bg-band-lan" },
];

export function DevicesToolbar({
	searchQuery,
	onSearchChange,
	activeBand,
	onBandChange,
	counts,
}: DevicesToolbarProps) {
	const searchInputRef = useRef<HTMLInputElement>(null);

	function handleClearSearch() {
		onSearchChange("");
		searchInputRef.current?.focus();
	}

	return (
		<div className="flex flex-wrap items-center justify-between gap-3">
			<div className="relative min-w-52 flex-1 sm:max-w-sm">
				<SearchIcon
					className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
					aria-hidden="true"
				/>
				<Input
					ref={searchInputRef}
					type="text"
					role="searchbox"
					autoComplete="off"
					spellCheck={false}
					value={searchQuery}
					onChange={(event) => onSearchChange(event.target.value)}
					aria-label="Search connected devices"
					placeholder="Search name, hostname, IP, or MAC..."
					className={cn(
						"h-9 rounded-lg border-border bg-card pl-9 text-sm text-foreground placeholder:text-muted-foreground",
						searchQuery.length > 0 && "pr-8",
					)}
				/>
				{searchQuery.length > 0 ? (
					<Button
						type="button"
						variant="ghost"
						size="icon-xs"
						aria-label="Clear search"
						onClick={handleClearSearch}
						className="absolute top-1/2 right-1.5 -translate-y-1/2 text-muted-foreground transition-colors duration-150 hover:text-foreground"
					>
						<XIcon className="size-3.5" aria-hidden="true" />
					</Button>
				) : null}
			</div>

			<div
				role="group"
				aria-label="Filter devices by network band"
				className="inline-flex w-fit shrink-0 flex-wrap items-center gap-1 rounded-xl border border-border bg-card p-1"
			>
				{BAND_FILTER_OPTIONS.map((option) => {
					const isActive = activeBand === option.value;
					const count = counts[option.value];

					return (
						<button
							key={option.value}
							type="button"
							aria-pressed={isActive}
							onClick={() => onBandChange(option.value)}
							className={cn(
								"inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition-[color,background-color,border-color,transform] duration-150 outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 active:scale-[0.98] motion-reduce:active:scale-100",
								isActive
									? "border-white/10 bg-muted text-foreground"
									: "border-transparent text-muted-foreground hover:text-foreground",
							)}
						>
							{option.dotClass ? (
								<span
									className={cn("size-1.5 shrink-0 rounded-full", option.dotClass)}
									aria-hidden="true"
								/>
							) : null}
							<span>{option.label}</span>
							<span
								className={cn(
									"font-mono text-[11px] tabular-nums",
									isActive ? "text-foreground" : "text-muted-foreground",
								)}
							>
								{formatCount(count)}
							</span>
						</button>
					);
				})}
			</div>
		</div>
	);
}
