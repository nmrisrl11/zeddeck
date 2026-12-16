import { useId, useState } from "react";
import { ChevronDownIcon, HistoryIcon, Trash2Icon } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { getDeviceInterfaceMeta } from "@/lib/device-display";
import type { DeviceActivityEvent, DeviceEventType } from "@/lib/device-events";
import { getDeviceLabel } from "@/lib/device-labels";
import { formatCount, formatLastSynced } from "@/lib/formatters";
import { cn } from "@/lib/utils";

export interface DeviceActivityPanelProps {
	events: readonly DeviceActivityEvent[];
	labels: Readonly<Record<string, string>>;
	onClear: () => void;
}

const EVENT_META: Readonly<Record<DeviceEventType, { label: string; dotClass: string }>> = {
	joined: {
		label: "Joined",
		dotClass: "bg-status-online",
	},
	left: {
		label: "Left",
		dotClass: "bg-muted-foreground/55",
	},
	ip_changed: {
		label: "IP Changed",
		dotClass: "bg-status-warning",
	},
};

export function DeviceActivityPanel({ events, labels, onClear }: DeviceActivityPanelProps) {
	const [isExpanded, setIsExpanded] = useState(false);
	const panelId = useId();

	return (
		<Card className="gap-0 overflow-hidden rounded-xl border-border bg-card py-0 shadow-none">
			<div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
				<button
					type="button"
					aria-expanded={isExpanded}
					aria-controls={panelId}
					onClick={() => setIsExpanded((prev) => !prev)}
					className="flex min-w-0 flex-1 items-center gap-2.5 rounded-md text-left transition-colors duration-150 ease-out outline-none focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:ring-offset-2 focus-visible:ring-offset-card"
				>
					<HistoryIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
					<div className="flex min-w-0 flex-wrap items-center gap-2">
						<h2 className="text-sm leading-none font-semibold text-foreground">Recent Activity</h2>
						<Badge variant="secondary" className="shrink-0 font-mono text-[11px] tabular-nums">
							{formatCount(events.length)}
						</Badge>
						<span className="hidden truncate text-xs text-muted-foreground sm:inline">
							Local join, leave, and IP change log
						</span>
					</div>
					<ChevronDownIcon
						className={cn(
							"ml-auto size-4 shrink-0 text-muted-foreground transition-transform duration-150 ease-out",
							isExpanded && "rotate-180",
						)}
						aria-hidden="true"
					/>
				</button>

				{events.length > 0 ? (
					<Button
						type="button"
						variant="ghost"
						size="xs"
						aria-label="Clear device activity log"
						onClick={onClear}
						className="shrink-0"
					>
						<Trash2Icon className="size-3" aria-hidden="true" />
						<span>Clear</span>
					</Button>
				) : null}
			</div>

			{isExpanded ? (
				<div id={panelId} className="border-t border-border">
					{events.length === 0 ? (
						<p className="px-4 py-4 text-xs text-muted-foreground">
							No join, leave, or IP change events recorded yet. Activity is tracked locally during
							router syncs.
						</p>
					) : (
						<ul
							aria-label="Device activity events"
							className="max-h-64 divide-y divide-border overflow-y-auto"
						>
							{events.map((event) => {
								const meta = EVENT_META[event.type];
								const ifaceMeta = getDeviceInterfaceMeta(event.interface);
								const nickname = getDeviceLabel(labels as Record<string, string>, event.macAddress);
								const displayName = nickname || event.hostname || event.macAddress;
								const timestampLabel = formatLastSynced(Math.floor(event.timestamp / 1000));
								const fullTimestamp = new Date(event.timestamp).toLocaleString();
								const addressDetail =
									event.type === "ip_changed" && event.previousIp
										? `${event.previousIp} → ${event.ipAddress}`
										: event.ipAddress || event.macAddress;

								return (
									<li
										key={event.id}
										className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs"
									>
										<div className="flex min-w-0 flex-1 items-center gap-2.5">
											<span className="inline-flex w-22 shrink-0 items-center gap-1.5 font-medium text-foreground">
												<span
													className={cn("size-1.5 shrink-0 rounded-full", meta.dotClass)}
													aria-hidden="true"
												/>
												<span>{meta.label}</span>
											</span>
											<span
												title={displayName}
												className="min-w-0 truncate font-medium text-foreground"
											>
												{displayName}
											</span>
											<span
												title={addressDetail}
												className="hidden min-w-0 truncate font-mono text-muted-foreground tabular-nums sm:inline"
											>
												{addressDetail}
											</span>
										</div>

										<div className="flex shrink-0 items-center gap-2">
											<Badge
												variant="outline"
												className={cn(
													"shrink-0 font-mono text-[11px] font-medium",
													ifaceMeta.badgeClass,
												)}
											>
												{ifaceMeta.label}
											</Badge>
											<span
												title={fullTimestamp}
												className="w-16 shrink-0 text-right font-mono text-muted-foreground tabular-nums"
											>
												{timestampLabel}
											</span>
										</div>
									</li>
								);
							})}
						</ul>
					)}
				</div>
			) : null}
		</Card>
	);
}
