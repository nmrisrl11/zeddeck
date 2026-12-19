import { type FormEvent, useId, useState } from "react";
import {
	AlertCircleIcon,
	CheckIcon,
	CopyIcon,
	Loader2Icon,
	LockIcon,
	PlayIcon,
	Trash2Icon,
} from "lucide-react";

import {
	isUnsupportedFeatureError,
	SuperadminAccountPhrase,
	UnsupportedCapabilityAlert,
} from "@/components/unsupported-capability-alert";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useCopyToClipboard } from "@/hooks/use-copy-to-clipboard";
import { getRouterErrorGuidance } from "@/lib/formatters";
import { resolveRouterCapabilities } from "@/lib/router-capabilities";
import { cn } from "@/lib/utils";
import {
	MAX_DIAGNOSTIC_TARGET_LENGTH,
	stripControlChars,
	validateDiagnosticTarget,
} from "@/lib/validators";
import { useRouterStore } from "@/stores/router-store";
import type { RouterDiagnosticKind } from "@/types/router";

const ROUTER_DIAG_TOOLS: readonly {
	readonly kind: RouterDiagnosticKind;
	readonly label: string;
	readonly placeholder: string;
}[] = [
	{ kind: "ping", label: "Ping", placeholder: "1.1.1.1 or cloudflare.com" },
	{ kind: "traceroute", label: "Traceroute", placeholder: "1.1.1.1" },
];

export function RouterDiagnosticsPanel() {
	const routerInfo = useRouterStore((s) =>
		s.dashboard?.info
			? s.dashboard.info
			: s.connection.status === "connected"
				? s.connection.info
				: null,
	);
	const result = useRouterStore((s) => s.routerDiagnosticResult);
	const isRunning = useRouterStore((s) => s.isRunningRouterDiagnostic);
	const error = useRouterStore((s) => s.routerDiagnosticError);
	const unsupported = useRouterStore((s) => s.routerDiagnosticUnsupported);
	const runRouterDiagnostic = useRouterStore((s) => s.runRouterDiagnostic);
	const clearRouterDiagnosticResult = useRouterStore((s) => s.clearRouterDiagnosticResult);

	const { copiedKey, copy } = useCopyToClipboard();
	const [kind, setKind] = useState<RouterDiagnosticKind>("ping");
	const [target, setTarget] = useState("1.1.1.1");
	const [touched, setTouched] = useState(false);
	const [submitted, setSubmitted] = useState(false);
	const baseId = useId();

	const capabilities = resolveRouterCapabilities(routerInfo);
	const isFeatureUnsupported = !capabilities.routerDiagnostics || isUnsupportedFeatureError(error);
	const validation = validateDiagnosticTarget(kind, target);
	const targetError = (touched || submitted) && !validation.valid ? validation.error : null;
	const activeTool = ROUTER_DIAG_TOOLS.find((t) => t.kind === kind) ?? ROUTER_DIAG_TOOLS[0];
	const errorGuidance = !isFeatureUnsupported && error ? getRouterErrorGuidance(error) : null;
	const isCopied = copiedKey === "router-diag-output";

	async function handleRun(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		setSubmitted(true);
		setTouched(true);
		if (!validation.valid) return;
		await runRouterDiagnostic({ kind, target: validation.value });
	}

	if (isFeatureUnsupported) {
		return (
			<UnsupportedCapabilityAlert
				feature="Router Diagnostics"
				adapterLabel={capabilities.adapterLabel}
				description={
					isUnsupportedFeatureError(error)
						? error?.message
						: "Router-side Ping and Traceroute probes are unavailable on this router or firmware. Switch Probe Source to This PC to run local diagnostics."
				}
			/>
		);
	}

	if (unsupported) {
		return (
			<div className="flex items-start gap-3 rounded-lg border border-border bg-muted/35 p-4 text-xs text-muted-foreground">
				<LockIcon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
				<div className="space-y-1">
					<p className="font-semibold text-foreground">Superadmin account required</p>
					<p className="leading-relaxed">
						Router-side Ping and Traceroute probes require signing in with{" "}
						<SuperadminAccountPhrase routerInfo={routerInfo} />. Switch Probe Source to{" "}
						<span className="font-medium text-foreground">This PC</span> to run local diagnostics
						with any account.
					</p>
				</div>
			</div>
		);
	}

	return (
		<div className="space-y-4">
			<form onSubmit={(event) => void handleRun(event)} noValidate className="space-y-3.5">
				<div className="space-y-1.5">
					<p className="text-xs font-medium text-foreground">Router Probe</p>
					<div
						role="group"
						aria-label="Router diagnostic tool"
						className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-border bg-muted p-1"
					>
						{ROUTER_DIAG_TOOLS.map((tool) => {
							const selected = tool.kind === kind;
							return (
								<button
									key={tool.kind}
									type="button"
									disabled={isRunning}
									aria-pressed={selected}
									onClick={() => {
										setKind(tool.kind);
										setSubmitted(false);
									}}
									className={cn(
										"shrink-0 rounded-lg border px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-[color,background-color,border-color,box-shadow,transform] duration-150 ease-out outline-none focus-visible:ring-2 focus-visible:ring-ring/60 active:scale-[0.98] disabled:opacity-50 motion-reduce:active:scale-100",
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
						<Label htmlFor={`${baseId}-target`} className="text-xs font-medium text-foreground">
							Target Host
						</Label>
						<div className="flex flex-wrap items-center gap-1.5">
							<span className="text-[11px] text-muted-foreground">Quick fill:</span>
							{(["1.1.1.1", "8.8.8.8", "cloudflare.com"] as const).map((preset) => (
								<Button
									key={preset}
									type="button"
									variant="outline"
									size="xs"
									disabled={isRunning}
									onClick={() => {
										setTarget(preset);
										setTouched(true);
									}}
									className="font-mono text-[11px]"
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
								disabled={isRunning}
								aria-required="true"
								aria-invalid={targetError !== null}
								aria-describedby={targetError ? `${baseId}-err` : undefined}
								onBlur={() => setTouched(true)}
								onChange={(event) =>
									setTarget(
										stripControlChars(event.target.value).slice(0, MAX_DIAGNOSTIC_TARGET_LENGTH),
									)
								}
								className="font-mono text-sm tabular-nums"
							/>
							{targetError ? (
								<p id={`${baseId}-err`} role="alert" className="text-xs text-destructive-text">
									{targetError}
								</p>
							) : null}
						</div>

						<Button type="submit" disabled={isRunning} className="shrink-0">
							{isRunning ? (
								<>
									<Loader2Icon className="size-4 motion-safe:animate-spin" aria-hidden="true" />
									<span>Running on Router…</span>
								</>
							) : (
								<>
									<PlayIcon className="size-3.5" aria-hidden="true" />
									<span>Run on Router</span>
								</>
							)}
						</Button>
					</div>
				</div>
			</form>

			{errorGuidance ? (
				<Alert variant="destructive" className="rounded-lg">
					<AlertCircleIcon className="size-4" aria-hidden="true" />
					<AlertTitle>{errorGuidance.title}</AlertTitle>
					<AlertDescription>{errorGuidance.description}</AlertDescription>
				</Alert>
			) : null}

			{result ? (
				<div className="space-y-2.5 rounded-xl border border-border bg-muted/25 p-3.5">
					<div className="flex flex-wrap items-center justify-between gap-2">
						<div className="flex min-w-0 flex-wrap items-center gap-2">
							<Badge
								variant={result.completed ? "status" : "warning"}
								className="shrink-0 text-[11px]"
							>
								{result.completed ? "Completed" : "Partial"}
							</Badge>
							<span
								title={`${result.kind === "ping" ? "Router Ping" : "Router Traceroute"} · ${result.target}`}
								className="max-w-72 truncate font-mono text-xs font-medium text-foreground sm:max-w-96"
							>
								{result.kind === "ping" ? "Router Ping" : "Router Traceroute"} · {result.target}
							</span>
							<span className="shrink-0 font-mono text-[11px] text-muted-foreground tabular-nums">
								{result.durationMs} ms
							</span>
						</div>

						<div className="flex items-center gap-1.5">
							<Button
								type="button"
								variant="outline"
								size="xs"
								disabled={isRunning}
								onClick={() => void copy("router-diag-output", result.output)}
							>
								{isCopied ? (
									<CheckIcon className="size-3 text-status-online" aria-hidden="true" />
								) : (
									<CopyIcon className="size-3" aria-hidden="true" />
								)}
								<span>{isCopied ? "Copied" : "Copy"}</span>
							</Button>
							<Button
								type="button"
								variant="ghost"
								size="xs"
								disabled={isRunning}
								onClick={clearRouterDiagnosticResult}
							>
								<Trash2Icon className="size-3" aria-hidden="true" />
								<span>Clear</span>
							</Button>
						</div>
					</div>

					<ScrollArea className="max-h-72 rounded-lg border border-border bg-background/80 p-3">
						<pre className="font-mono text-xs leading-relaxed wrap-anywhere whitespace-pre-wrap text-foreground">
							{result.output || "No output returned by router."}
						</pre>
					</ScrollArea>

					<span className="sr-only" role="status" aria-live="polite">
						{isCopied ? "Router diagnostic output copied to clipboard." : ""}
					</span>
				</div>
			) : null}
		</div>
	);
}
