import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import {
	AlertCircleIcon,
	Link2Icon,
	LockIcon,
	PlusIcon,
	RefreshCwIcon,
	SearchIcon,
	SearchXIcon,
	XIcon,
} from "lucide-react";

import {
	isUnsupportedFeatureError,
	SuperadminAccountPhrase,
	UnsupportedCapabilityAlert,
} from "@/components/unsupported-capability-alert";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatRuleCount } from "@/features/parental/scheduled-blocking/parental-schedule";
import {
	UrlFilterDeleteDialog,
	UrlFilterWhitelistDialog,
} from "@/features/parental/url-filter/url-filter-delete-dialog";
import { UrlFilterDialog } from "@/features/parental/url-filter/url-filter-dialog";
import { UrlFilterRow } from "@/features/parental/url-filter/url-filter-row";
import { useCopyToClipboard } from "@/hooks/use-copy-to-clipboard";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { formatCount, getRouterErrorGuidance } from "@/lib/formatters";
import { resolveRouterCapabilities } from "@/lib/router-capabilities";
import { cn } from "@/lib/utils";
import { useRouterStore } from "@/stores/router-store";
import type { RouterErrorPayload, UrlFilterRule } from "@/types/router";

type UrlPolicySegment = "disabled" | "blacklist" | "whitelist";

const POLICY_OPTIONS: readonly { readonly value: UrlPolicySegment; readonly label: string }[] = [
	{ value: "disabled", label: "Disabled" },
	{ value: "blacklist", label: "Black List" },
	{ value: "whitelist", label: "White List" },
];

const EMPTY_RULES: readonly UrlFilterRule[] = [];

export function UrlFilterPanel() {
	const routerInfo = useRouterStore((s) =>
		s.dashboard?.info
			? s.dashboard.info
			: s.connection.status === "connected"
				? s.connection.info
				: null,
	);
	const urlFilterState = useRouterStore((s) => s.urlFilterState);
	const status = useRouterStore((s) => s.urlFilterStatus);
	const isRefreshing = useRouterStore((s) => s.isRefreshingUrlFilter);
	const storeError = useRouterStore((s) => s.urlFilterError);
	const refreshUrlFilterState = useRouterStore((s) => s.refreshUrlFilterState);
	const setUrlFilterPolicy = useRouterStore((s) => s.setUrlFilterPolicy);
	const saveUrlFilterRule = useRouterStore((s) => s.saveUrlFilterRule);
	const deleteUrlFilterRule = useRouterStore((s) => s.deleteUrlFilterRule);

	const { copiedKey, copy } = useCopyToClipboard();
	const [searchQuery, setSearchQuery] = useState("");
	const [dialogOpen, setDialogOpen] = useState(false);
	const [dialogSession, setDialogSession] = useState(0);
	const [editingRule, setEditingRule] = useState<UrlFilterRule | null>(null);
	const [deletingRule, setDeletingRule] = useState<UrlFilterRule | null>(null);
	const [confirmWhitelist, setConfirmWhitelist] = useState(false);
	const [updatingPolicy, setUpdatingPolicy] = useState(false);
	const [inlineError, setInlineError] = useState<RouterErrorPayload | null>(null);
	const searchInputRef = useRef<HTMLInputElement>(null);

	const capabilities = resolveRouterCapabilities(routerInfo);

	useEffect(() => {
		if (!capabilities.urlFilter) {
			return;
		}
		if (status === "idle") {
			void refreshUrlFilterState();
		}
	}, [capabilities.urlFilter, status, refreshUrlFilterState]);

	const deferredQuery = useDeferredValue(useDebouncedValue(searchQuery, 180));
	const rules = urlFilterState?.rules ?? EMPTY_RULES;
	const activePolicy: UrlPolicySegment = !urlFilterState?.enabled
		? "disabled"
		: urlFilterState.mode;

	const filteredRules = useMemo(() => {
		const q = deferredQuery.trim().toLowerCase();
		if (!q) return rules;
		return rules.filter((r) => r.name.toLowerCase().includes(q) || r.url.toLowerCase().includes(q));
	}, [rules, deferredQuery]);

	const applyPolicy = useCallback(
		async (next: UrlPolicySegment) => {
			setUpdatingPolicy(true);
			setInlineError(null);
			const err = await setUrlFilterPolicy({
				enabled: next !== "disabled",
				mode: next === "disabled" ? (urlFilterState?.mode ?? "blacklist") : next,
			});
			if (err && err.code !== "unsupportedPrivilege") {
				setInlineError(err);
			}
			setUpdatingPolicy(false);
			setConfirmWhitelist(false);
		},
		[setUrlFilterPolicy, urlFilterState?.mode],
	);

	function handleSelectPolicy(next: UrlPolicySegment) {
		if (next === activePolicy || updatingPolicy) return;
		if (next === "whitelist") {
			setConfirmWhitelist(true);
			return;
		}
		void applyPolicy(next);
	}

	const handleOpenCreate = useCallback(() => {
		setEditingRule(null);
		setDialogSession((prev) => prev + 1);
		setDialogOpen(true);
	}, []);

	const handleOpenEdit = useCallback((rule: UrlFilterRule) => {
		setEditingRule(rule);
		setDialogSession((prev) => prev + 1);
		setDialogOpen(true);
	}, []);

	const handleRequestDelete = useCallback((rule: UrlFilterRule) => setDeletingRule(rule), []);

	const activeError = inlineError ?? (status === "error" ? storeError : null);
	const isFeatureUnsupported = !capabilities.urlFilter || isUnsupportedFeatureError(activeError);
	const isUnsupported = !isFeatureUnsupported && status === "unsupported";
	const showInitialLoading =
		!isFeatureUnsupported && (status === "idle" || status === "loading") && urlFilterState === null;
	const errorGuidance =
		!isFeatureUnsupported && activeError ? getRouterErrorGuidance(activeError) : null;

	return (
		<div className="space-y-4">
			<div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3.5">
				<div className="min-w-0 space-y-0.5">
					<div className="flex flex-wrap items-baseline gap-2">
						<h2 className="text-sm font-semibold text-foreground">URL Filtering</h2>
						{!isFeatureUnsupported && status === "ready" ? (
							<span className="font-mono text-xs text-muted-foreground tabular-nums">
								{formatRuleCount(rules.length)}
							</span>
						) : null}
					</div>
					<p className="text-xs text-muted-foreground">
						Block or allow websites across your LAN by domain name or URL keyword.
					</p>
				</div>

				<div className="flex shrink-0 items-center gap-2">
					<Button
						type="button"
						variant="outline"
						size="sm"
						disabled={isFeatureUnsupported || isRefreshing || updatingPolicy}
						onClick={() => {
							setInlineError(null);
							void refreshUrlFilterState({ force: true });
						}}
						aria-label="Refresh URL filter rules"
					>
						<RefreshCwIcon
							className={cn("size-3.5", isRefreshing && "motion-safe:animate-spin")}
							aria-hidden="true"
						/>
						<span>Refresh</span>
					</Button>
					<Button
						type="button"
						size="sm"
						disabled={isFeatureUnsupported || isUnsupported || showInitialLoading}
						onClick={handleOpenCreate}
					>
						<PlusIcon className="size-4" aria-hidden="true" />
						<span>Add Rule</span>
					</Button>
				</div>
			</div>

			{errorGuidance ? (
				<Alert variant="destructive" className="rounded-xl">
					<AlertCircleIcon className="size-4" aria-hidden="true" />
					<AlertTitle className="flex items-center justify-between gap-2">
						<span>{errorGuidance.title}</span>
						{inlineError ? (
							<Button
								type="button"
								variant="ghost"
								size="icon-xs"
								aria-label="Dismiss error"
								onClick={() => setInlineError(null)}
							>
								<XIcon className="size-3.5" aria-hidden="true" />
							</Button>
						) : null}
					</AlertTitle>
					<AlertDescription>{errorGuidance.description}</AlertDescription>
				</Alert>
			) : null}

			{isFeatureUnsupported ? (
				<UnsupportedCapabilityAlert
					feature="URL Filtering"
					adapterLabel={capabilities.adapterLabel}
					description={isUnsupportedFeatureError(activeError) ? activeError?.message : undefined}
				/>
			) : isUnsupported ? (
				<Card className="flex flex-col items-center justify-center rounded-xl border-border bg-card px-6 py-12 text-center shadow-none">
					<div className="mb-3 flex size-10 items-center justify-center rounded-lg border border-border bg-muted text-muted-foreground">
						<LockIcon className="size-5" aria-hidden="true" />
					</div>
					<h3 className="text-sm font-semibold text-foreground">Superadmin account required</h3>
					<p className="mt-1 max-w-md text-xs leading-relaxed text-muted-foreground">
						URL filtering requires signing in with{" "}
						<SuperadminAccountPhrase routerInfo={routerInfo} />.
					</p>
				</Card>
			) : showInitialLoading ? (
				<Card className="flex flex-col items-center justify-center rounded-xl border-border bg-card px-6 py-12 text-center shadow-none">
					<div className="mb-3 flex size-10 items-center justify-center rounded-lg border border-border bg-muted text-muted-foreground">
						<Link2Icon className="size-5" aria-hidden="true" />
					</div>
					<h3 className="text-sm font-semibold text-foreground">Loading URL filter rules…</h3>
					<p className="mt-1 max-w-sm text-xs text-muted-foreground">
						Fetching global URL filter policy and domain rules from your router.
					</p>
				</Card>
			) : (
				<>
					<div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3">
						<div className="min-w-0 space-y-0.5">
							<p className="text-xs font-semibold text-foreground">Filter Policy Mode</p>
							<p className="text-xs text-muted-foreground">
								Choose whether listed URLs are blocked (Black List) or exclusively permitted (White
								List).
							</p>
						</div>
						<div
							role="group"
							aria-label="URL filter policy mode"
							className="inline-flex items-center rounded-lg border border-border bg-muted p-0.5"
						>
							{POLICY_OPTIONS.map((opt) => {
								const active = activePolicy === opt.value;
								return (
									<button
										key={opt.value}
										type="button"
										disabled={updatingPolicy}
										aria-pressed={active}
										onClick={() => handleSelectPolicy(opt.value)}
										className={cn(
											"shrink-0 rounded-md border px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-[color,background-color,border-color,box-shadow,transform] duration-150 ease-out focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none active:scale-[0.98] disabled:opacity-50 motion-reduce:active:scale-100",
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

					{rules.length === 0 ? (
						<Card className="flex flex-col items-center justify-center rounded-xl border-border bg-card px-6 py-10 text-center shadow-none">
							<div className="mb-3 flex size-10 items-center justify-center rounded-lg border border-border bg-muted text-muted-foreground">
								<Link2Icon className="size-5" aria-hidden="true" />
							</div>
							<h3 className="text-sm font-semibold text-foreground">No URL filter rules</h3>
							<p className="mt-1 max-w-md text-xs text-muted-foreground">
								Add domains or URL keywords to enforce Black List blocking or White List access.
							</p>
							<Button type="button" size="sm" onClick={handleOpenCreate} className="mt-4">
								<PlusIcon className="size-4" aria-hidden="true" />
								<span>Add Rule</span>
							</Button>
						</Card>
					) : (
						<div className="space-y-3">
							<div className="flex items-center rounded-xl border border-border bg-card px-3.5 py-2.5">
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
										placeholder="Filter by name or URL…"
										aria-label="Filter URL rules"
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
							</div>

							{filteredRules.length === 0 ? (
								<Card className="flex flex-col items-center justify-center rounded-xl border-border bg-card px-6 py-10 text-center shadow-none">
									<div className="mb-3 flex size-10 items-center justify-center rounded-lg border border-border bg-muted text-muted-foreground">
										<SearchXIcon className="size-5" aria-hidden="true" />
									</div>
									<h3 className="text-sm font-semibold text-foreground">No matching URL rules</h3>
									<Button
										type="button"
										variant="outline"
										size="sm"
										onClick={() => setSearchQuery("")}
										className="mt-3"
									>
										Clear search
									</Button>
								</Card>
							) : (
								<Card className="gap-0 overflow-hidden rounded-xl border-border bg-card py-0 shadow-none">
									<Table>
										<TableHeader>
											<TableRow className="border-border hover:bg-transparent">
												<TableHead className="px-4 text-xs font-medium text-muted-foreground">
													Rule
												</TableHead>
												<TableHead className="px-4 text-xs font-medium text-muted-foreground">
													URL / Domain
												</TableHead>
												<TableHead className="px-4 text-right text-xs font-medium text-muted-foreground">
													Actions
												</TableHead>
											</TableRow>
										</TableHeader>
										<TableBody>
											{filteredRules.map((rule) => (
												<UrlFilterRow
													key={rule.id}
													rule={rule}
													isUrlCopied={copiedKey === `url-filter:${rule.id}`}
													onCopyUrl={copy}
													onEdit={handleOpenEdit}
													onRequestDelete={handleRequestDelete}
												/>
											))}
										</TableBody>
									</Table>
									<div
										role="status"
										aria-live="polite"
										className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-muted/25 px-4 py-2 text-xs text-muted-foreground"
									>
										<span className="font-mono tabular-nums">
											{filteredRules.length === rules.length
												? `Showing ${formatRuleCount(rules.length)}`
												: `Showing ${formatCount(filteredRules.length)} of ${formatRuleCount(rules.length)}`}
										</span>
										<span>Applies to router-inspected LAN web traffic.</span>
									</div>
								</Card>
							)}
						</div>
					)}
				</>
			)}

			<span className="sr-only" role="status" aria-live="polite">
				{copiedKey?.startsWith("url-filter:") ? "URL copied to clipboard." : ""}
			</span>

			<UrlFilterDialog
				key={`${editingRule?.id ?? "new"}-${dialogSession}`}
				open={dialogOpen}
				onOpenChange={setDialogOpen}
				rule={editingRule}
				onSave={saveUrlFilterRule}
			/>

			<UrlFilterDeleteDialog
				rule={deletingRule}
				onOpenChange={(nextOpen) => !nextOpen && setDeletingRule(null)}
				onConfirmDelete={deleteUrlFilterRule}
			/>

			<UrlFilterWhitelistDialog
				open={confirmWhitelist}
				ruleCount={rules.length}
				isUpdating={updatingPolicy}
				onCancel={() => setConfirmWhitelist(false)}
				onConfirm={() => void applyPolicy("whitelist")}
			/>
		</div>
	);
}
