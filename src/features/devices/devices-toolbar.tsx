import { useRef } from "react";
import { DownloadIcon, SearchIcon, XIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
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
	canExport?: boolean;
	onExportCsv?: () => void;
	onExportJson?: () => void;
}

interface BandFilterOption {
	readonly value: DeviceBandFilter;
	readonly label: string;
}

const BAND_FILTER_OPTIONS: readonly BandFilterOption[] = [
	{ value: "all", label: "All" },
	{ value: "wifi_5g", label: DEVICE_INTERFACE_META.wifi_5g.label },
	{ value: "wifi_24g", label: DEVICE_INTERFACE_META.wifi_24g.label },
	{ value: "lan", label: DEVICE_INTERFACE_META.lan.label },
];

export function DevicesToolbar({
	searchQuery,
	onSearchChange,
	activeBand,
	onBandChange,
	counts,
	canExport = false,
	onExportCsv,
	onExportJson,
}: DevicesToolbarProps) {
	const searchInputRef = useRef<HTMLInputElement>(null);

	function handleClearSearch() {
		onSearchChange("");
		searchInputRef.current?.focus();
	}

	const showExport = Boolean(onExportCsv || onExportJson);

	return (
		<div className="flex flex-wrap items-center justify-between gap-2.5">
			<div className="relative min-w-48 flex-1 sm:max-w-sm">
				<SearchIcon
					className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
					aria-hidden="true"
				/>
				<Input
					ref={searchInputRef}
					type="text"
					role="searchbox"
					data-shortcut-search=""
					autoComplete="off"
					spellCheck={false}
					value={searchQuery}
					onChange={(event) => onSearchChange(event.target.value)}
					aria-label="Search connected devices"
					placeholder="Search name, hostname, IP, or MAC..."
					className="h-9 rounded-lg bg-card pr-8 pl-9 text-sm"
				/>
				{searchQuery.length > 0 ? (
					<Button
						type="button"
						variant="ghost"
						size="icon-xs"
						aria-label="Clear search"
						onClick={handleClearSearch}
						className="absolute top-1/2 right-1.5 -translate-y-1/2"
					>
						<XIcon className="size-3.5" aria-hidden="true" />
					</Button>
				) : (
					<kbd
						aria-hidden="true"
						className="pointer-events-none absolute top-1/2 right-2.5 hidden -translate-y-1/2 rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[10px] leading-none text-muted-foreground sm:inline-block"
					>
						/
					</kbd>
				)}
			</div>

			<div className="flex flex-wrap items-center gap-2">
				<div
					role="group"
					aria-label="Filter devices by network band"
					className="inline-flex w-fit shrink-0 flex-wrap items-center gap-0.5 rounded-xl border border-border bg-muted/60 p-1"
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
									"inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition-[color,background-color,border-color,transform,box-shadow] duration-150 ease-out outline-none focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:ring-offset-1 focus-visible:ring-offset-background active:scale-[0.98] motion-reduce:active:scale-100",
									isActive
										? "border-border bg-card text-foreground shadow-2xs"
										: "border-transparent text-muted-foreground hover:text-foreground",
								)}
							>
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

				{showExport ? (
					<div
						role="group"
						aria-label="Export connected devices"
						className="inline-flex shrink-0 items-center gap-1"
					>
						{onExportCsv ? (
							<Tooltip>
								<TooltipTrigger asChild>
									<Button
										type="button"
										variant="outline"
										size="sm"
										disabled={!canExport}
										aria-label="Export devices as CSV"
										onClick={onExportCsv}
										className="h-9 px-2.5 font-mono text-xs"
									>
										<DownloadIcon className="size-3.5" aria-hidden="true" />
										<span>CSV</span>
									</Button>
								</TooltipTrigger>
								<TooltipContent side="top">Export visible devices as CSV</TooltipContent>
							</Tooltip>
						) : null}
						{onExportJson ? (
							<Tooltip>
								<TooltipTrigger asChild>
									<Button
										type="button"
										variant="outline"
										size="sm"
										disabled={!canExport}
										aria-label="Export devices as JSON"
										onClick={onExportJson}
										className="h-9 px-2.5 font-mono text-xs"
									>
										<DownloadIcon className="size-3.5" aria-hidden="true" />
										<span>JSON</span>
									</Button>
								</TooltipTrigger>
								<TooltipContent side="top">Export visible devices as JSON</TooltipContent>
							</Tooltip>
						) : null}
					</div>
				) : null}
			</div>
		</div>
	);
}
