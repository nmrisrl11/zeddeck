import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import {
	AlertCircleIcon,
	CheckIcon,
	CopyIcon,
	DownloadIcon,
	LockIcon,
	RefreshCwIcon,
	ScrollTextIcon,
	SearchIcon,
	XIcon,
} from "lucide-react";

import {
	isUnsupportedFeatureError,
	SuperadminAccountPhrase,
	UnsupportedCapabilityAlert,
} from "@/components/unsupported-capability-alert";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useCopyToClipboard } from "@/hooks/use-copy-to-clipboard";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { formatCount, getRouterErrorGuidance } from "@/lib/formatters";
import { resolveRouterCapabilities } from "@/lib/router-capabilities";
import { cn } from "@/lib/utils";
import { useRouterStore } from "@/stores/router-store";

type LogSeverityFilter = "all" | "error" | "warn" | "info";

const EMPTY_LOG_ENTRIES: readonly string[] = [];

const SEVERITY_FILTERS: readonly { readonly value: LogSeverityFilter; readonly label: string }[] = [
	{ value: "all", label: "All" },
	{ value: "error", label: "Error" },
	{ value: "warn", label: "Warning" },
	{ value: "info", label: "Info" },
];

const ERROR_PATTERN = /\b(err|error|crit|alert|emerg|fail|failed)\b/i;
const WARN_PATTERN = /\b(warn|warning)\b/i;
const INFO_PATTERN = /\b(info|notice|debug)\b/i;

function matchesSeverity(line: string, filter: LogSeverityFilter): boolean {
	switch (filter) {
		case "all":
			return true;
		case "error":
			return ERROR_PATTERN.test(line);
		case "warn":
			return WARN_PATTERN.test(line);
		case "info":
			return INFO_PATTERN.test(line);
	}
}

function downloadLogFile(content: string): void {
	const stamp = new Date().toISOString().slice(0, 10);
	const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
	const url = URL.createObjectURL(blob);
	const anchor = document.createElement("a");
	anchor.href = url;
	anchor.download = `zeddeck-router-syslog-${stamp}.log`;
	document.body.appendChild(anchor);
	anchor.click();
	document.body.removeChild(anchor);
	URL.revokeObjectURL(url);
}

export function RouterLogsPanel() {
	const routerInfo = useRouterStore((s) =>
		s.dashboard?.info
			? s.dashboard.info
			: s.connection.status === "connected"
				? s.connection.info
				: null,
	);
	const routerLogs = useRouterStore((s) => s.routerLogs);
	const status = useRouterStore((s) => s.routerLogsStatus);
	const isRefreshing = useRouterStore((s) => s.isRefreshingRouterLogs);
	const storeError = useRouterStore((s) => s.routerLogsError);
	const refreshRouterLogs = useRouterStore((s) => s.refreshRouterLogs);

	const { copiedKey, copy } = useCopyToClipboard();
	const [searchQuery, setSearchQuery] = useState("");
	const [severity, setSeverity] = useState<LogSeverityFilter>("all");
	const searchInputRef = useRef<HTMLInputElement>(null);

	const capabilities = resolveRouterCapabilities(routerInfo);
	const isFeatureUnsupported = !capabilities.routerLogs || isUnsupportedFeatureError(storeError);

	useEffect(() => {
		if (!capabilities.routerLogs) {
			return;
		}
		if (status === "idle") {
			void refreshRouterLogs();
		}
	}, [capabilities.routerLogs, status, refreshRouterLogs]);

	const deferredQuery = useDeferredValue(useDebouncedValue(searchQuery, 180));
	const entries = routerLogs?.entries ?? EMPTY_LOG_ENTRIES;

	const filteredEntries = useMemo(() => {
		const q = deferredQuery.trim().toLowerCase();
		return entries.filter((line) => {
			if (!matchesSeverity(line, severity)) return false;
			if (!q) return true;
			return line.toLowerCase().includes(q);
		});
	}, [entries, severity, deferredQuery]);

	const visibleLogText = useMemo(() => filteredEntries.join("\n"), [filteredEntries]);
	const isUnsupported = !isFeatureUnsupported && status === "unsupported";
	const showInitialLoading =
		!isFeatureUnsupported && (status === "idle" || status === "loading") && routerLogs === null;
	const errorGuidance =
		!isFeatureUnsupported && status === "error" && storeError
			? getRouterErrorGuidance(storeError)
			: null;
	const isCopied = copiedKey === "router-syslog";

	return (
		<div className="space-y-4">
			<div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3.5">
				<div className="min-w-0 space-y-0.5">
					<div className="flex flex-wrap items-center gap-2">
						<h2 className="text-sm font-semibold text-foreground">Router System Logs</h2>
						{!isFeatureUnsupported && status === "ready" ? (
							<span className="font-mono text-xs text-muted-foreground tabular-nums">
								{formatCount(entries.length)} {entries.length === 1 ? "line" : "lines"}
							</span>
						) : null}
						{!isFeatureUnsupported && routerLogs ? (
							<Badge variant="outline" className="font-mono text-[11px] tabular-nums">
								Level {routerLogs.level}
							</Badge>
						) : null}
					</div>
					<p className="text-xs text-muted-foreground">
						Read-only bounded syslog output fetched directly from your local gateway.
					</p>
				</div>

				<div className="flex shrink-0 flex-wrap items-center gap-2">
					<Button
						type="button"
						variant="outline"
						size="sm"
						disabled={isFeatureUnsupported || isRefreshing}
						onClick={() => void refreshRouterLogs({ force: true })}
						aria-label="Refresh router system logs"
					>
						<RefreshCwIcon
							className={cn("size-3.5", isRefreshing && "motion-safe:animate-spin")}
							aria-hidden="true"
						/>
						<span>Refresh</span>
					</Button>
					<Button
						type="button"
						variant="outline"
						size="sm"
						disabled={isFeatureUnsupported || filteredEntries.length === 0}
						onClick={() => void copy("router-syslog", visibleLogText)}
					>
						{isCopied ? (
							<CheckIcon className="size-3.5 text-status-online" aria-hidden="true" />
						) : (
							<CopyIcon className="size-3.5" aria-hidden="true" />
						)}
						<span>{isCopied ? "Copied" : "Copy"}</span>
					</Button>
					<Button
						type="button"
						variant="outline"
						size="sm"
						disabled={isFeatureUnsupported || filteredEntries.length === 0}
						onClick={() => downloadLogFile(visibleLogText)}
					>
						<DownloadIcon className="size-3.5" aria-hidden="true" />
						<span>Download .log</span>
					</Button>
				</div>
			</div>

			{errorGuidance ? (
				<Alert variant="destructive" className="rounded-xl">
					<AlertCircleIcon className="size-4" aria-hidden="true" />
					<AlertTitle>{errorGuidance.title}</AlertTitle>
					<AlertDescription>{errorGuidance.description}</AlertDescription>
				</Alert>
			) : null}

			{isFeatureUnsupported ? (
				<UnsupportedCapabilityAlert
					feature="Router System Logs"
					adapterLabel={capabilities.adapterLabel}
					description={isUnsupportedFeatureError(storeError) ? storeError?.message : undefined}
				/>
			) : isUnsupported ? (
				<Card className="flex flex-col items-center justify-center rounded-xl border-border bg-card px-6 py-12 text-center shadow-none">
					<div className="mb-3 flex size-10 items-center justify-center rounded-lg border border-border bg-muted text-muted-foreground">
						<LockIcon className="size-5" aria-hidden="true" />
					</div>
					<h3 className="text-sm font-semibold text-foreground">Superadmin account required</h3>
					<p className="mt-1 max-w-md text-xs leading-relaxed text-muted-foreground">
						Viewing router syslog output requires signing in with{" "}
						<SuperadminAccountPhrase routerInfo={routerInfo} />.
					</p>
				</Card>
			) : showInitialLoading ? (
				<Card className="flex flex-col items-center justify-center rounded-xl border-border bg-card px-6 py-12 text-center shadow-none">
					<div className="mb-3 flex size-10 items-center justify-center rounded-lg border border-border bg-muted text-muted-foreground">
						<ScrollTextIcon className="size-5" aria-hidden="true" />
					</div>
					<h3 className="text-sm font-semibold text-foreground">Loading router system logs…</h3>
					<p className="mt-1 max-w-sm text-xs text-muted-foreground">
						Fetching recent syslog entries from your local router.
					</p>
				</Card>
			) : (
				<div className="space-y-3">
					<div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card px-3.5 py-2.5">
						<div className="relative min-w-48 flex-1 sm:max-w-72">
							<SearchIcon
								className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
								aria-hidden="true"
							/>
							<Input
								ref={searchInputRef}
								type="text"
								role="searchbox"
								autoComplete="off"
								spellCheck={false}
								value={searchQuery}
								onChange={(event) => setSearchQuery(event.target.value)}
								placeholder="Filter log lines by keyword…"
								aria-label="Filter router system logs"
								className="h-8 pr-7 pl-8 text-xs"
							/>
							{searchQuery ? (
								<Button
									type="button"
									variant="ghost"
									size="icon-xs"
									aria-label="Clear search"
									onClick={() => {
										setSearchQuery("");
										searchInputRef.current?.focus();
									}}
									className="absolute top-1/2 right-1 -translate-y-1/2"
								>
									<XIcon className="size-3" aria-hidden="true" />
								</Button>
							) : null}
						</div>

						<div
							role="group"
							aria-label="Filter logs by level"
							className="inline-flex items-center rounded-lg border border-border bg-muted p-0.5"
						>
							{SEVERITY_FILTERS.map((opt) => {
								const active = severity === opt.value;
								return (
									<button
										key={opt.value}
										type="button"
										aria-pressed={active}
										onClick={() => setSeverity(opt.value)}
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
					</div>

					<Card className="gap-0 overflow-hidden rounded-xl border-border bg-card py-0 shadow-none">
						{filteredEntries.length === 0 ? (
							<div className="px-5 py-10 text-center text-xs text-muted-foreground">
								{entries.length === 0
									? "No syslog entries reported by the router."
									: "No log lines match the current filter."}
							</div>
						) : (
							<ScrollArea className="h-96 bg-background/60 p-4">
								<pre className="font-mono text-xs leading-relaxed wrap-anywhere whitespace-pre-wrap text-foreground tabular-nums">
									{visibleLogText}
								</pre>
							</ScrollArea>
						)}

						<div
							role="status"
							aria-live="polite"
							className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-muted/25 px-4 py-2 text-xs text-muted-foreground"
						>
							<span className="font-mono tabular-nums">
								Showing {formatCount(filteredEntries.length)} of {formatCount(entries.length)}{" "}
								{entries.length === 1 ? "line" : "lines"}
							</span>
							<span>Syslog output is bounded locally to protect UI responsiveness.</span>
						</div>
					</Card>
				</div>
			)}

			<span className="sr-only" role="status" aria-live="polite">
				{isCopied ? "Router logs copied to clipboard." : ""}
			</span>
		</div>
	);
}
