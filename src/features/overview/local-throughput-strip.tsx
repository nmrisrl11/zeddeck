import {
	ActivityIcon,
	ArrowDownIcon,
	ArrowUpIcon,
	EthernetPortIcon,
	WifiIcon,
	type LucideIcon,
} from "lucide-react";

import { Sparkline } from "@/components/sparkline";
import {
	formatThroughputRate,
	getLatestTelemetryValue,
	type TelemetryHistory,
} from "@/lib/telemetry-history";

export interface LocalThroughputStripProps {
	telemetryHistory: TelemetryHistory;
}

interface ThroughputChannelProps {
	readonly direction: "RX" | "TX";
	readonly directionName: "Download" | "Upload";
	readonly groupName: string;
	readonly series: readonly number[];
	readonly icon: LucideIcon;
}

function ThroughputChannel({
	direction,
	directionName,
	groupName,
	series,
	icon: DirectionIcon,
}: ThroughputChannelProps) {
	const latest = getLatestTelemetryValue(series);
	const rateLabel = latest !== null ? formatThroughputRate(latest) : "—";
	const ariaLabel =
		latest !== null
			? `${groupName} ${directionName} throughput history, currently ${rateLabel}`
			: `${groupName} ${directionName} throughput history, collecting samples`;

	return (
		<div className="min-w-0 space-y-1.5">
			<div className="flex min-w-0 items-center justify-between gap-2 text-xs">
				<span className="inline-flex shrink-0 items-center gap-1 text-muted-foreground">
					<DirectionIcon className="size-3 shrink-0" aria-hidden="true" />
					<span>{direction}</span>
				</span>
				<span
					title={rateLabel}
					className="truncate font-mono text-xs font-medium text-foreground tabular-nums"
				>
					{rateLabel}
				</span>
			</div>
			<div className="rounded-md border border-border/70 bg-card/70 px-1.5 py-1">
				<Sparkline
					data={series}
					min={0}
					height={26}
					tone="neutral"
					showEndDot={series.length >= 2}
					label={ariaLabel}
				/>
			</div>
		</div>
	);
}

interface ThroughputGroupCardProps {
	readonly title: string;
	readonly icon: LucideIcon;
	readonly rxSeries: readonly number[];
	readonly txSeries: readonly number[];
}

function ThroughputGroupCard({
	title,
	icon: GroupIcon,
	rxSeries,
	txSeries,
}: ThroughputGroupCardProps) {
	const sampleCount = Math.max(rxSeries.length, txSeries.length);

	return (
		<div className="min-w-0 space-y-3 rounded-lg border border-border bg-muted/35 p-3.5">
			<div className="flex min-w-0 items-center justify-between gap-2">
				<span className="inline-flex min-w-0 items-center gap-1.5 text-xs font-medium text-foreground">
					<GroupIcon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
					<span className="truncate">{title}</span>
				</span>
				<span className="shrink-0 font-mono text-[11px] text-muted-foreground tabular-nums">
					{sampleCount === 0
						? "Collecting samples…"
						: sampleCount === 1
							? "1 sample"
							: `${sampleCount} samples`}
				</span>
			</div>

			<div className="grid grid-cols-2 gap-3">
				<ThroughputChannel
					direction="RX"
					directionName="Download"
					groupName={title}
					series={rxSeries}
					icon={ArrowDownIcon}
				/>
				<ThroughputChannel
					direction="TX"
					directionName="Upload"
					groupName={title}
					series={txSeries}
					icon={ArrowUpIcon}
				/>
			</div>
		</div>
	);
}

export function LocalThroughputStrip({ telemetryHistory }: LocalThroughputStripProps) {
	const hasAnySamples =
		telemetryHistory.lanRxBpsHistory.length > 0 ||
		telemetryHistory.lanTxBpsHistory.length > 0 ||
		telemetryHistory.wifiRxBpsHistory.length > 0 ||
		telemetryHistory.wifiTxBpsHistory.length > 0;

	return (
		<section
			aria-label="Local network throughput"
			className="flex flex-col gap-3.5 border-t border-border p-5"
		>
			<div className="flex flex-wrap items-start justify-between gap-2">
				<div className="space-y-1">
					<h2 className="flex items-center gap-2 text-sm leading-none font-semibold text-foreground">
						<ActivityIcon className="size-4 text-muted-foreground" aria-hidden="true" />
						<span>Local Traffic Throughput</span>
					</h2>
					<p className="text-xs text-muted-foreground">
						Live LAN Ethernet and Wi-Fi RX / TX rates computed locally across polls.
					</p>
				</div>

				{!hasAnySamples ? (
					<span className="shrink-0 font-mono text-xs text-muted-foreground tabular-nums">
						Collecting samples…
					</span>
				) : null}
			</div>

			<div className="grid grid-cols-1 gap-3 md:grid-cols-2">
				<ThroughputGroupCard
					title="LAN Ethernet"
					icon={EthernetPortIcon}
					rxSeries={telemetryHistory.lanRxBpsHistory}
					txSeries={telemetryHistory.lanTxBpsHistory}
				/>
				<ThroughputGroupCard
					title="Wi-Fi Clients"
					icon={WifiIcon}
					rxSeries={telemetryHistory.wifiRxBpsHistory}
					txSeries={telemetryHistory.wifiTxBpsHistory}
				/>
			</div>
		</section>
	);
}
