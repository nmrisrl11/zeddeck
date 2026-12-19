import { type FormEvent, useId, useState } from "react";
import {
	ActivityIcon,
	AlertCircleIcon,
	AlertTriangleIcon,
	Loader2Icon,
	PlayIcon,
} from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { APP_CONFIG } from "@/config/app";
import { DiagnosticResultPanel } from "@/features/system/diagnostics/diagnostic-result-panel";
import { RouterDiagnosticsPanel } from "@/features/system/diagnostics/router-diagnostics-panel";
import { formatGatewayHost, getRouterErrorGuidance } from "@/lib/formatters";
import { getRouterModelLabel } from "@/lib/router-capabilities";
import { cn } from "@/lib/utils";
import {
	MAX_DIAGNOSTIC_TARGET_LENGTH,
	normalizeGatewayUrlInput,
	stripControlChars,
	validateDiagnosticTarget,
} from "@/lib/validators";
import { useRouterStore } from "@/stores/router-store";
import type { DiagnosticKind } from "@/types/router";

export interface DiagnosticsCardProps {
	gatewayUrl?: string;
}

const DIAGNOSTIC_TOOLS: readonly { kind: DiagnosticKind; label: string; placeholder: string }[] = [
	{ kind: "gatewayLatency", label: "Gateway Latency", placeholder: "https://192.168.1.1" },
	{ kind: "ping", label: "Ping", placeholder: "192.168.1.1 or 1.1.1.1" },
	{ kind: "dnsLookup", label: "DNS Lookup", placeholder: "cloudflare.com or 1.1.1.1" },
	{ kind: "traceroute", label: "Traceroute", placeholder: "1.1.1.1" },
];

const IPV4_REGEX = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;

function extractGatewayHostname(gatewayUrl: string): string {
	const trimmed = gatewayUrl.trim();
	if (!trimmed) return APP_CONFIG.defaults.gatewayHost;
	try {
		return new URL(trimmed).hostname;
	} catch {
		return formatGatewayHost(trimmed).split(":")[0] || APP_CONFIG.defaults.gatewayHost;
	}
}

function isRfc1918OrLoopback(host: string): boolean {
	const lower = host.trim().toLowerCase();
	if (lower === "localhost" || lower === "::1") return true;
	const match = IPV4_REGEX.exec(lower);
	if (!match) return false;
	const [a, b, c, d] = [Number(match[1]), Number(match[2]), Number(match[3]), Number(match[4])];
	if (a > 255 || b > 255 || c > 255 || d > 255) return false;
	return (
		(a === 192 && b === 168) ||
		a === 10 ||
		(a === 172 && b >= 16 && b <= 31) ||
		(a === 127 && b === 0 && c === 0 && d === 1)
	);
}

export function DiagnosticsCard({ gatewayUrl }: DiagnosticsCardProps) {
	const routerInfo = useRouterStore((state) =>
		state.dashboard?.info
			? state.dashboard.info
			: state.connection.status === "connected"
				? state.connection.info
				: null,
	);
	const diagnosticResult = useRouterStore((state) => state.diagnosticResult);
	const isRunningDiagnostic = useRouterStore((state) => state.isRunningDiagnostic);
	const diagnosticError = useRouterStore((state) => state.diagnosticError);
	const runLocalDiagnostic = useRouterStore((state) => state.runLocalDiagnostic);
	const clearDiagnosticResult = useRouterStore((state) => state.clearDiagnosticResult);

	const activeGatewayUrl = gatewayUrl?.trim() || APP_CONFIG.defaults.gatewayUrl;
	const activeGatewayIp = extractGatewayHostname(activeGatewayUrl);
	const routerModelLabel = getRouterModelLabel(routerInfo);
	const routerSourceLabel =
		routerModelLabel === "Router" ? "Router" : `Router (${routerModelLabel})`;
	const routerDescription =
		routerModelLabel === "Router"
			? "Read-only Ping and Traceroute probes executed directly on your router."
			: `Read-only Ping and Traceroute probes executed directly on your ${routerModelLabel} router.`;

	const [probeSource, setProbeSource] = useState<"local" | "router">("local");
	const [kind, setKind] = useState<DiagnosticKind>("gatewayLatency");
	const [target, setTarget] = useState(activeGatewayUrl);
	const [touched, setTouched] = useState(false);
	const [submitted, setSubmitted] = useState(false);

	const baseId = useId();
	const candidateTarget = kind === "gatewayLatency" ? normalizeGatewayUrlInput(target) : target;
	const validation = validateDiagnosticTarget(kind, candidateTarget);
	const targetError = (touched || submitted) && !validation.valid ? validation.error : null;
	const isOutsideLan =
		kind !== "gatewayLatency" && validation.valid && !isRfc1918OrLoopback(validation.value);
	const activeTool = DIAGNOSTIC_TOOLS.find((t) => t.kind === kind) ?? DIAGNOSTIC_TOOLS[0];
	const errorGuidance = diagnosticError ? getRouterErrorGuidance(diagnosticError) : null;

	function handleSelectKind(nextKind: DiagnosticKind) {
		setKind(nextKind);
		setSubmitted(false);
		setTouched(false);
		if (nextKind === "gatewayLatency") {
			const normalized = normalizeGatewayUrlInput(target);
			const check = validateDiagnosticTarget("gatewayLatency", normalized);
			setTarget(check.valid ? check.value : activeGatewayUrl);
		} else if (/^https?:\/\//i.test(target.trim())) {
			setTarget(extractGatewayHostname(target));
		}
	}

	function handleQuickFill(nextTarget: string) {
		setTarget(nextTarget);
		setTouched(true);
		setSubmitted(false);
	}

	async function handleRun(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		setSubmitted(true);
		setTouched(true);
		if (kind === "gatewayLatency" && candidateTarget !== target) {
			setTarget(candidateTarget);
		}
		if (!validation.valid) return;
		await runLocalDiagnostic({ kind, target: validation.value });
	}

	return (
		<Card className="flex flex-col gap-0 rounded-xl border-border bg-card py-0 shadow-none">
			<CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 px-5 pt-5 pb-4">
				<div className="min-w-0 space-y-1">
					<CardTitle>
						<h2 className="flex items-center gap-2 text-sm leading-none font-semibold text-foreground">
							<ActivityIcon className="size-4 text-muted-foreground" aria-hidden="true" />
							<span>Network Diagnostics</span>
						</h2>
					</CardTitle>
					<CardDescription className="text-xs text-muted-foreground">
						{probeSource === "local"
							? "Read-only probes executed locally on this PC to test gateway latency, ping, DNS, and routes."
							: routerDescription}
					</CardDescription>
				</div>

				<div
					role="group"
					aria-label="Probe source"
					className="inline-flex shrink-0 items-center rounded-lg border border-border bg-muted p-0.5"
				>
					{(
						[
							{ value: "local", label: "This PC" },
							{ value: "router", label: routerSourceLabel },
						] as const
					).map((opt) => {
						const active = probeSource === opt.value;
						return (
							<button
								key={opt.value}
								type="button"
								aria-pressed={active}
								onClick={() => setProbeSource(opt.value)}
								className={cn(
									"shrink-0 rounded-md border px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-[color,background-color,border-color,box-shadow,transform] duration-150 ease-out focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none active:scale-[0.98] motion-reduce:active:scale-100",
									active
										? "border-border bg-card text-foreground shadow-2xs"
										: "border-transparent text-muted-foreground hover:text-foreground",
								)}
							>
								{opt.label}
							</button>
						);
					})}
				</div>
			</CardHeader>

			<CardContent className="space-y-4 px-5 pb-5">
				{probeSource === "router" ? (
					<RouterDiagnosticsPanel />
				) : (
					<>
						<form onSubmit={(event) => void handleRun(event)} noValidate className="space-y-3.5">
							<div className="space-y-1.5">
								<p className="text-xs font-medium text-foreground">Diagnostic Tool</p>
								<div
									role="group"
									aria-label="Diagnostic tool"
									className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-border bg-muted p-1"
								>
									{DIAGNOSTIC_TOOLS.map((tool) => {
										const selected = tool.kind === kind;
										return (
											<button
												key={tool.kind}
												type="button"
												disabled={isRunningDiagnostic}
												aria-pressed={selected}
												onClick={() => handleSelectKind(tool.kind)}
												className={cn(
													"shrink-0 rounded-lg border px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-[color,background-color,border-color,box-shadow,transform] duration-150 ease-out outline-none focus-visible:ring-2 focus-visible:ring-ring/60 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50 motion-reduce:active:scale-100",
													selected
														? "border-border bg-card text-foreground shadow-2xs"
														: "border-transparent text-muted-foreground hover:text-foreground",
												)}
											>
												{tool.label}
											</button>
										);
									})}
								</div>
							</div>

							<div className="space-y-1.5">
								<div className="flex flex-wrap items-center justify-between gap-2">
									<Label
										htmlFor={`${baseId}-target`}
										className="text-xs font-medium text-foreground"
									>
										Target Host
									</Label>
									<div className="flex flex-wrap items-center gap-1.5">
										<span className="text-[11px] text-muted-foreground">Quick fill:</span>
										<Button
											type="button"
											variant="outline"
											size="xs"
											disabled={isRunningDiagnostic}
											onClick={() =>
												handleQuickFill(
													kind === "gatewayLatency" ? activeGatewayUrl : activeGatewayIp,
												)
											}
											className="font-mono text-[11px] tabular-nums"
										>
											{activeGatewayIp}
										</Button>
										{(["1.1.1.1", "8.8.8.8"] as const).map((preset) => (
											<Button
												key={preset}
												type="button"
												variant="outline"
												size="xs"
												disabled={isRunningDiagnostic || kind === "gatewayLatency"}
												onClick={() => handleQuickFill(preset)}
												className="font-mono text-[11px] tabular-nums"
											>
												{preset}
											</Button>
										))}
									</div>
								</div>

								<div className="flex flex-wrap items-start gap-2 sm:flex-nowrap">
									<div className="min-w-0 flex-1 space-y-1.5">
										<Input
											id={`${baseId}-target`}
											type="text"
											value={target}
											maxLength={MAX_DIAGNOSTIC_TARGET_LENGTH}
											placeholder={activeTool.placeholder}
											spellCheck={false}
											disabled={isRunningDiagnostic}
											aria-required="true"
											aria-invalid={targetError !== null}
											aria-describedby={targetError ? `${baseId}-target-err` : undefined}
											onBlur={() => setTouched(true)}
											onChange={(event) =>
												setTarget(
													stripControlChars(event.target.value).slice(
														0,
														MAX_DIAGNOSTIC_TARGET_LENGTH,
													),
												)
											}
											className="font-mono text-sm tabular-nums"
										/>
										{targetError ? (
											<p
												id={`${baseId}-target-err`}
												role="alert"
												className="text-xs text-destructive-text"
											>
												{targetError}
											</p>
										) : null}
									</div>

									<Button
										type="submit"
										size="default"
										disabled={isRunningDiagnostic}
										className="shrink-0"
									>
										{isRunningDiagnostic ? (
											<>
												<Loader2Icon
													className="size-4 motion-safe:animate-spin"
													aria-hidden="true"
												/>
												<span>Running…</span>
											</>
										) : (
											<>
												<PlayIcon className="size-3.5" aria-hidden="true" />
												<span>Run</span>
											</>
										)}
									</Button>
								</div>
							</div>

							{isOutsideLan ? (
								<Alert variant="caution" className="px-3.5 py-2.5">
									<AlertTriangleIcon aria-hidden="true" />
									<AlertDescription>
										Target is outside your local RFC1918 network. Probe packets leave your LAN only
										when you click Run.
									</AlertDescription>
								</Alert>
							) : null}
						</form>

						{errorGuidance ? (
							<Alert variant="destructive" className="rounded-lg">
								<AlertCircleIcon className="size-4" aria-hidden="true" />
								<AlertTitle>{errorGuidance.title}</AlertTitle>
								<AlertDescription>{errorGuidance.description}</AlertDescription>
							</Alert>
						) : null}

						{diagnosticResult ? (
							<DiagnosticResultPanel
								result={diagnosticResult}
								disabled={isRunningDiagnostic}
								onClear={clearDiagnosticResult}
							/>
						) : null}
					</>
				)}
			</CardContent>
		</Card>
	);
}
