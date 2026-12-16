import { CheckIcon, CopyIcon, EthernetPortIcon, GlobeIcon } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useCopyToClipboard } from "@/hooks/use-copy-to-clipboard";
import { formatUptime } from "@/lib/formatters";
import { cn } from "@/lib/utils";
import type { LanPortStatus, NetworkTelemetry, WanConnectionStatus } from "@/types/router";

export interface WanLanTelemetryCardProps {
	telemetry: NetworkTelemetry | null;
}

const UNITS = ["B", "KB", "MB", "GB", "TB"] as const;
const PANEL = "rounded-lg border border-border bg-muted/35";
const HEADING = "flex items-center gap-2 text-sm leading-none font-semibold text-foreground";
const COPY_CLS = "size-5 shrink-0 text-muted-foreground transition-colors hover:text-foreground";
const PLACEHOLDER_PORTS = ["LAN1", "LAN2", "LAN3", "LAN4"] as const;
const isOnline = (s: string) => ["connected", "up", "online"].includes(s.trim().toLowerCase());
const dotCls = (on: boolean) =>
	cn("size-1.5 shrink-0 rounded-full", on ? "bg-primary" : "bg-muted-foreground/50");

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

export function WanLanTelemetryCard({ telemetry }: WanLanTelemetryCardProps) {
	const { copiedKey, copy } = useCopyToClipboard();
	const wanList = telemetry?.wanConnections ?? [];
	const ports = telemetry
		? telemetry.lanPorts.map((p) => {
				const traffic = `${formatBytes(p.rxBytes)} ↓ · ${formatBytes(p.txBytes)} ↑`;
				return [p.id, p.name, p.linked, formatLink(p), traffic] as const;
			})
		: PLACEHOLDER_PORTS.map((n) => [n, n, false, "—", "— ↓ · — ↑"] as const);

	return (
		<Card className="gap-0 rounded-xl border-border bg-card py-0 shadow-none">
			<div className="grid grid-cols-1 divide-y divide-border lg:grid-cols-2 lg:divide-x lg:divide-y-0">
				<section aria-label="WAN uplink telemetry" className="flex flex-col gap-4 p-5">
					<div className="space-y-1">
						<h2 className={HEADING}>
							<GlobeIcon className="size-4 text-primary" aria-hidden="true" />
							WAN / Internet Uplink
						</h2>
						<p className="text-xs text-muted-foreground">
							Active upstream IP, gateway, DNS, and link uptime.
						</p>
					</div>
					<div className="space-y-2.5">
						{!telemetry || wanList.length === 0 ? (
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
							wanList.map((c) => {
								const online = isOnline(c.status);
								const badgeCls = cn(
									"shrink-0 gap-1.5 rounded-md px-2 py-0.5 text-xs",
									online
										? "border-primary/30 bg-primary/10 text-primary"
										: "border-border bg-card text-muted-foreground",
								);
								return (
									<div key={c.id} className={cn("space-y-3 p-3.5", PANEL)}>
										<div className="flex min-w-0 items-center justify-between gap-2">
											<div className="flex min-w-0 items-center gap-2">
												<span
													title={c.name || "WAN Uplink"}
													className="truncate font-mono text-xs font-medium text-foreground"
												>
													{c.name || "WAN Uplink"}
												</span>
												{c.connectionType ? (
													<Badge
														variant="secondary"
														title={c.connectionType}
														className="max-w-32 min-w-0 shrink-0 justify-start rounded-md font-mono text-[11px]"
													>
														<span className="truncate">{c.connectionType}</span>
													</Badge>
												) : null}
											</div>
											<Badge variant="outline" className={badgeCls}>
												<span className={dotCls(online)} aria-hidden="true" />
												{online ? "Online" : "Offline"}
											</Badge>
										</div>
										<dl className="grid grid-cols-1 gap-x-4 gap-y-2.5 sm:grid-cols-2">
											{wanRows(c).map(([label, value, key, full]) => {
												const copied = key !== undefined && copiedKey === key;
												const Icon = copied ? CheckIcon : CopyIcon;
												const valCls = cn(
													"min-w-0 truncate font-mono text-xs tabular-nums",
													value ? "text-foreground" : "text-muted-foreground",
												);
												return (
													<div
														key={label}
														className={cn("min-w-0 space-y-0.5", full && "sm:col-span-2")}
													>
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
																	onClick={() => void copy(key, value)}
																	className={COPY_CLS}
																>
																	<Icon
																		className={cn("size-3", copied && "text-primary")}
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
							})
						)}
					</div>
				</section>

				<section aria-label="Ethernet LAN ports" className="flex flex-col gap-4 p-5">
					<div className="space-y-1">
						<h2 className={HEADING}>
							<EthernetPortIcon className="size-4 text-band-lan" aria-hidden="true" />
							Ethernet Ports
						</h2>
						<p className="text-xs text-muted-foreground">
							Physical LAN1–LAN4 link speed and cumulative traffic.
						</p>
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
									<div key={id} className={cn("min-w-0 space-y-1.5 px-3 py-2.5", PANEL)}>
										<div className="flex min-w-0 items-center justify-between gap-2">
											<span
												title={name}
												className="max-w-24 shrink-0 truncate font-mono text-xs font-medium text-foreground"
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
			<span className="sr-only" role="status" aria-live="polite">
				{copiedKey ? "IP address copied to clipboard." : ""}
			</span>
		</Card>
	);
}
