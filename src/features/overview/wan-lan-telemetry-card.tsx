import { useId, useState } from "react";
import { CheckIcon, ChevronDownIcon, CopyIcon, EthernetPortIcon, GlobeIcon } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { LocalThroughputStrip } from "@/features/overview/local-throughput-strip";
import { useCopyToClipboard } from "@/hooks/use-copy-to-clipboard";
import { formatUptime } from "@/lib/formatters";
import type { TelemetryHistory } from "@/lib/telemetry-history";
import { cn } from "@/lib/utils";
import type { LanPortStatus, NetworkTelemetry, WanConnectionStatus } from "@/types/router";

export interface WanLanTelemetryCardProps {
	telemetry: NetworkTelemetry | null;
	telemetryHistory?: TelemetryHistory;
}

const UNITS = ["B", "KB", "MB", "GB", "TB"] as const;
const PANEL = "rounded-lg border border-border bg-muted/35";
const HEADING = "flex items-center gap-2 text-sm leading-none font-semibold text-foreground";
const COPY_CLS = "size-5 shrink-0";
const PLACEHOLDER_PORTS = ["LAN1", "LAN2", "LAN3", "LAN4"] as const;

const isOnline = (status: string) =>
	["connected", "up", "online"].includes(status.trim().toLowerCase());

const dotCls = (on: boolean) =>
	cn("size-1.5 shrink-0 rounded-full", on ? "bg-status-online" : "bg-muted-foreground/45");

function formatBytes(bytes: number): string {
	if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
	const exp = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), UNITS.length - 1);
	const val = bytes / 1024 ** exp;
	return exp === 0
		? `${Math.round(val)} B`
		: `${val >= 100 ? val.toFixed(0) : val.toFixed(1)} ${UNITS[exp]}`;
}

function formatLink(port: LanPortStatus): string {
	if (!port.linked) return "Unplugged";
	const m = port.speedMbps ?? 0;
	const g = m / 1000;
	const speed =
		m >= 1000 ? `${Number.isInteger(g) ? g : g.toFixed(1)} Gbps` : m > 0 ? `${m} Mbps` : "Linked";
	const d = port.duplex?.trim();
	return d && d.toLowerCase() !== "auto" ? `${speed} ${d}` : speed;
}

function wanRows(c: WanConnectionStatus): [string, string | null, string?, boolean?][] {
	const dns = c.dnsServers.filter((e) => e.trim()).join(", ") || null;
	const v6: [string, string | null, string?, boolean?][] = c.ipv6Address
		? [["IPv6 Address", c.ipv6Address, `v6-${c.id}`, true]]
		: [];
	return [
		["IPv4 Address", c.ipAddress, `v4-${c.id}`],
		["Gateway", c.gateway],
		...v6,
		["DNS Servers", dns],
		["WAN Uptime", formatUptime(c.uptimeSeconds)],
	];
}

function partitionWanConnections(connections: readonly WanConnectionStatus[]): {
	primary: WanConnectionStatus | null;
	secondary: readonly WanConnectionStatus[];
} {
	if (connections.length <= 1) {
		return { primary: connections[0] ?? null, secondary: [] };
	}

	const onlineInternet = connections.findIndex(
		(c) => isOnline(c.status) && /internet/i.test(c.name),
	);
	const anyInternet = connections.findIndex((c) => /internet/i.test(c.name));
	const firstOnline = connections.findIndex((c) => isOnline(c.status));
	const primaryIndex =
		onlineInternet !== -1
			? onlineInternet
			: anyInternet !== -1
				? anyInternet
				: firstOnline !== -1
					? firstOnline
					: 0;

	return {
		primary: connections[primaryIndex] ?? null,
		secondary: connections.filter((_, idx) => idx !== primaryIndex),
	};
}

interface WanConnectionPanelProps {
	connection: WanConnectionStatus;
	copiedKey: string | null;
	onCopy: (key: string, text: string) => Promise<boolean>;
}

function WanConnectionPanel({ connection, copiedKey, onCopy }: WanConnectionPanelProps) {
	const online = isOnline(connection.status);

	return (
		<div className={cn("space-y-3 p-3.5", PANEL)}>
			<div className="flex min-w-0 items-center justify-between gap-2">
				<div className="flex min-w-0 items-center gap-2">
					<span
						title={connection.name || "WAN Uplink"}
						className="truncate font-mono text-xs font-medium text-foreground"
					>
						{connection.name || "WAN Uplink"}
					</span>
					{connection.connectionType ? (
						<Badge
							variant="secondary"
							title={connection.connectionType}
							className="max-w-32 min-w-0 shrink-0 justify-start font-mono text-[11px]"
						>
							<span className="truncate">{connection.connectionType}</span>
						</Badge>
					) : null}
				</div>
				<Badge variant={online ? "status" : "outline"} className="shrink-0 gap-1.5">
					<span className={dotCls(online)} aria-hidden="true" />
					<span>{online ? "Online" : "Offline"}</span>
				</Badge>
			</div>

			<dl className="grid grid-cols-1 gap-x-4 gap-y-2.5 sm:grid-cols-2">
				{wanRows(connection).map(([label, value, key, full]) => {
					const copied = key !== undefined && copiedKey === key;
					const Icon = copied ? CheckIcon : CopyIcon;
					const valCls = cn(
						"min-w-0 truncate font-mono text-xs tabular-nums",
						value ? "text-foreground" : "text-muted-foreground",
					);
					return (
						<div key={label} className={cn("min-w-0 space-y-0.5", full && "sm:col-span-2")}>
							<dt className="text-xs text-muted-foreground">{label}</dt>
							<dd className="flex min-w-0 items-center gap-1.5">
								<span title={value ?? undefined} className={valCls}>
									{value || "—"}
								</span>
								{value && key ? (
									<Button
										type="button"
										variant="ghost"
										size="icon-xs"
										aria-label={`Copy ${label}`}
										title={copied ? `Copied ${label}` : `Copy ${label}`}
										onClick={() => void onCopy(key, value)}
										className={COPY_CLS}
									>
										<Icon
											className={cn("size-3", copied && "text-status-online")}
											aria-hidden="true"
										/>
									</Button>
								) : null}
							</dd>
						</div>
					);
				})}
			</dl>
		</div>
	);
}

export function WanLanTelemetryCard({ telemetry, telemetryHistory }: WanLanTelemetryCardProps) {
	const { copiedKey, copy } = useCopyToClipboard();
	const [showSecondaryWan, setShowSecondaryWan] = useState(false);
	const secondaryWanId = useId();

	const wanList = telemetry?.wanConnections ?? [];
	const { primary: primaryWan, secondary: secondaryWans } = partitionWanConnections(wanList);

	const ports = telemetry
		? telemetry.lanPorts.map((p) => {
				const traffic = `${formatBytes(p.rxBytes)} ↓ · ${formatBytes(p.txBytes)} ↑`;
				return [p.id, p.name, p.linked, formatLink(p), traffic] as const;
			})
		: PLACEHOLDER_PORTS.map((n) => [n, n, false, "—", "— ↓ · — ↑"] as const);

	const activePortCount = telemetry ? telemetry.lanPorts.filter((p) => p.linked).length : 0;
	const secondaryNames = secondaryWans
		.map((c) => c.name || "WAN")
		.filter(Boolean)
		.join(", ");

	return (
		<Card className="gap-0 rounded-xl border-border bg-card py-0 shadow-none">
			<div className="grid grid-cols-1 divide-y divide-border lg:grid-cols-2 lg:divide-x lg:divide-y-0">
				<section aria-label="WAN uplink telemetry" className="flex flex-col gap-4 p-5">
					<div className="space-y-1">
						<h2 className={HEADING}>
							<GlobeIcon className="size-4 text-muted-foreground" aria-hidden="true" />
							<span>WAN / Internet Uplink</span>
						</h2>
						<p className="text-xs text-muted-foreground">
							Active upstream IP, gateway, DNS, and link uptime.
						</p>
					</div>

					<div className="space-y-2.5">
						{!telemetry || !primaryWan ? (
							<div
								className={cn(
									"p-3.5 text-xs text-muted-foreground",
									!telemetry && "min-h-32",
									PANEL,
								)}
							>
								{telemetry
									? "No WAN uplink interfaces reported by router."
									: "Loading WAN uplink telemetry…"}
							</div>
						) : (
							<>
								<WanConnectionPanel connection={primaryWan} copiedKey={copiedKey} onCopy={copy} />

								{secondaryWans.length > 0 ? (
									<div className="space-y-2">
										<button
											type="button"
											aria-expanded={showSecondaryWan}
											aria-controls={secondaryWanId}
											onClick={() => setShowSecondaryWan((prev) => !prev)}
											className="flex w-full min-w-0 items-center justify-between gap-2 rounded-lg border border-border bg-muted/20 px-3 py-2 text-left text-xs text-muted-foreground transition-[color,background-color,border-color,transform] duration-150 ease-out hover:border-foreground/20 hover:bg-muted/40 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none active:scale-[0.99] motion-reduce:active:scale-100"
										>
											<span className="flex min-w-0 items-center gap-2">
												<span className="shrink-0 font-medium text-foreground">
													{secondaryWans.length}{" "}
													{secondaryWans.length === 1
														? "secondary interface"
														: "secondary interfaces"}
												</span>
												{secondaryNames ? (
													<span className="truncate font-mono text-[11px] text-muted-foreground">
														{secondaryNames}
													</span>
												) : null}
											</span>
											<ChevronDownIcon
												className={cn(
													"size-3.5 shrink-0 transition-transform duration-150 ease-out",
													showSecondaryWan && "rotate-180",
												)}
												aria-hidden="true"
											/>
										</button>

										{showSecondaryWan ? (
											<div id={secondaryWanId} className="space-y-2">
												{secondaryWans.map((connection) => (
													<WanConnectionPanel
														key={connection.id}
														connection={connection}
														copiedKey={copiedKey}
														onCopy={copy}
													/>
												))}
											</div>
										) : null}
									</div>
								) : null}
							</>
						)}
					</div>
				</section>

				<section aria-label="Ethernet LAN ports" className="flex flex-col gap-4 p-5">
					<div className="flex items-start justify-between gap-3">
						<div className="space-y-1">
							<h2 className={HEADING}>
								<EthernetPortIcon className="size-4 text-muted-foreground" aria-hidden="true" />
								<span>Ethernet Ports</span>
							</h2>
							<p className="text-xs text-muted-foreground">
								Physical LAN1–LAN4 link speed and cumulative traffic.
							</p>
						</div>

						{telemetry && telemetry.lanPorts.length > 0 ? (
							<span className="shrink-0 font-mono text-xs text-muted-foreground tabular-nums">
								{activePortCount}/{telemetry.lanPorts.length} active
							</span>
						) : null}
					</div>

					<div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
						{ports.length === 0 ? (
							<div className={cn("px-3.5 py-3 text-xs text-muted-foreground sm:col-span-2", PANEL)}>
								No Ethernet port telemetry reported by router.
							</div>
						) : (
							ports.map(([id, name, linked, link, traffic]) => {
								const linkCls = cn(
									"inline-flex min-w-0 items-center gap-1.5 truncate text-xs",
									linked ? "text-foreground" : "text-muted-foreground",
								);
								return (
									<div
										key={id}
										className={cn(
											"min-w-0 space-y-1.5 rounded-lg border px-3 py-2.5",
											linked ? "border-border bg-muted/45" : "border-border/75 bg-muted/20",
										)}
									>
										<div className="flex min-w-0 items-center justify-between gap-2">
											<span
												title={name}
												className={cn(
													"max-w-24 shrink-0 truncate font-mono text-xs font-medium",
													linked ? "text-foreground" : "text-muted-foreground",
												)}
											>
												{name}
											</span>
											<span title={link} className={linkCls}>
												<span className={dotCls(linked)} aria-hidden="true" />
												<span className="truncate font-mono tabular-nums">{link}</span>
											</span>
										</div>
										<p
											title={traffic}
											className="truncate font-mono text-xs text-muted-foreground tabular-nums"
										>
											{traffic}
										</p>
									</div>
								);
							})
						)}
					</div>
				</section>
			</div>
			{telemetryHistory ? <LocalThroughputStrip telemetryHistory={telemetryHistory} /> : null}
			<span className="sr-only" role="status" aria-live="polite">
				{copiedKey ? "IP address copied to clipboard." : ""}
			</span>
		</Card>
	);
}
