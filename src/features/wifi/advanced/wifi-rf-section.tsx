import { memo, useEffect, useId, useMemo, useState } from "react";
import { AlertCircleIcon, LockIcon, RadioIcon, RefreshCwIcon, RotateCcwIcon } from "lucide-react";

import {
	isUnsupportedFeatureError,
	SuperadminAccountPhrase,
	UnsupportedCapabilityAlert,
} from "@/components/unsupported-capability-alert";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import {
	type PendingWifiRfUpdate,
	WifiRfConfirmDialog,
} from "@/features/wifi/advanced/wifi-rf-confirm-dialog";
import { getRouterErrorGuidance } from "@/lib/formatters";
import { resolveRouterCapabilities } from "@/lib/router-capabilities";
import { cn } from "@/lib/utils";
import {
	MAX_WIFI_TX_POWER_PERCENT,
	MIN_WIFI_TX_POWER_PERCENT,
	validateWifiRfPayload,
} from "@/lib/validators";
import { useRouterStore } from "@/stores/router-store";
import type { WifiBand, WifiRadioRfConfig, WifiRadioRfPayload } from "@/types/router";

const BASE_TX_POWER_OPTIONS = [20, 40, 60, 80, 100] as const;

function buildBandwidthOptions(band: WifiBand, current: string): string[] {
	const base = band === "5G" ? ["Auto", "20MHz", "40MHz", "80MHz"] : ["Auto", "20MHz", "40MHz"];
	const trimmed = current.trim();
	if (trimmed.length > 0 && !base.includes(trimmed)) {
		return [trimmed, ...base];
	}
	return base;
}

function buildTxPowerOptions(current: number): number[] {
	const set = new Set<number>(BASE_TX_POWER_OPTIONS);
	if (
		Number.isInteger(current) &&
		current >= MIN_WIFI_TX_POWER_PERCENT &&
		current <= MAX_WIFI_TX_POWER_PERCENT
	) {
		set.add(current);
	}
	return Array.from(set).sort((a, b) => a - b);
}

function buildChannelOptions(config: WifiRadioRfConfig): string[] {
	const list = config.availableChannels
		.map((c) => c.trim())
		.filter((c) => c.length > 0 && c.toLowerCase() !== "auto");
	const current = config.channel.trim();
	if (current.length > 0 && current.toLowerCase() !== "auto" && !list.includes(current)) {
		list.unshift(current);
	}
	return list;
}

interface WifiRfBandCardProps {
	config: WifiRadioRfConfig;
	disabled: boolean;
	onRequestApply: (pending: PendingWifiRfUpdate) => void;
}

const WifiRfBandCard = memo(function WifiRfBandCard({
	config,
	disabled,
	onRequestApply,
}: WifiRfBandCardProps) {
	const [draft, setDraft] = useState<WifiRadioRfPayload>(() => ({
		id: config.id,
		autoChannel: config.autoChannel,
		autoChannelSkipDfs: config.autoChannelSkipDfs,
		channel: config.channel,
		bandwidth: config.bandwidth,
		txPowerPercent: config.txPowerPercent,
	}));
	const [validationError, setValidationError] = useState<string | null>(null);

	const idPrefix = useId();
	const bandLabel = config.band === "5G" ? "5 GHz Radio" : "2.4 GHz Radio";
	const channelOptions = useMemo(() => buildChannelOptions(config), [config]);
	const bandwidthOptions = useMemo(
		() => buildBandwidthOptions(config.band, config.bandwidth),
		[config.band, config.bandwidth],
	);
	const txPowerOptions = useMemo(
		() => buildTxPowerOptions(config.txPowerPercent),
		[config.txPowerPercent],
	);

	const isDirty =
		draft.autoChannel !== config.autoChannel ||
		draft.autoChannelSkipDfs !== config.autoChannelSkipDfs ||
		draft.channel !== config.channel ||
		draft.bandwidth !== config.bandwidth ||
		draft.txPowerPercent !== config.txPowerPercent;

	function handleReset() {
		setDraft({
			id: config.id,
			autoChannel: config.autoChannel,
			autoChannelSkipDfs: config.autoChannelSkipDfs,
			channel: config.channel,
			bandwidth: config.bandwidth,
			txPowerPercent: config.txPowerPercent,
		});
		setValidationError(null);
	}

	function handleApplyClick() {
		const effectiveChannel = draft.autoChannel
			? draft.channel.trim() || "Auto"
			: draft.channel.trim() === "" || draft.channel.toLowerCase() === "auto"
				? (channelOptions[0] ?? "Auto")
				: draft.channel.trim();
		const checked = validateWifiRfPayload({ ...draft, channel: effectiveChannel });
		if (!checked.valid) {
			setValidationError(checked.error);
			return;
		}
		setValidationError(null);
		onRequestApply({ band: config.band, payload: checked.value });
	}

	return (
		<div className="flex flex-col justify-between gap-3.5 rounded-lg border border-border bg-muted/30 p-4">
			<div className="space-y-3.5">
				<div className="flex flex-wrap items-center justify-between gap-2">
					<div className="flex min-w-0 items-center gap-2">
						<span className="shrink-0 text-sm font-semibold text-foreground">{bandLabel}</span>
						{config.standard ? (
							<Badge
								variant="outline"
								title={config.standard}
								className="max-w-44 min-w-0 truncate font-mono text-[11px]"
							>
								<span className="truncate">{config.standard}</span>
							</Badge>
						) : null}
					</div>
					{isDirty ? (
						<Badge variant="warning" className="text-[11px]">
							Unsaved changes
						</Badge>
					) : null}
				</div>

				<div className="space-y-2.5 rounded-lg border border-border bg-card/70 px-3 py-2.5">
					<div className="flex items-center justify-between gap-3">
						<Label
							htmlFor={`${idPrefix}-auto`}
							className="cursor-pointer text-xs font-medium text-foreground"
						>
							Auto Channel Selection
						</Label>
						<Switch
							id={`${idPrefix}-auto`}
							checked={draft.autoChannel}
							disabled={disabled}
							onCheckedChange={(checked) => {
								setValidationError(null);
								setDraft((prev) => ({
									...prev,
									autoChannel: checked,
									channel:
										!checked &&
										(prev.channel.trim() === "" || prev.channel.toLowerCase() === "auto")
											? (channelOptions[0] ?? prev.channel)
											: prev.channel,
								}));
							}}
						/>
					</div>

					{config.band === "5G" && draft.autoChannel ? (
						<div className="flex items-center justify-between gap-3 border-t border-border/70 pt-2">
							<Label
								htmlFor={`${idPrefix}-dfs`}
								className="cursor-pointer text-xs text-muted-foreground"
							>
								Skip DFS Radar Channels
							</Label>
							<Switch
								id={`${idPrefix}-dfs`}
								checked={draft.autoChannelSkipDfs}
								disabled={disabled}
								onCheckedChange={(checked) =>
									setDraft((prev) => ({ ...prev, autoChannelSkipDfs: checked }))
								}
							/>
						</div>
					) : null}
				</div>

				<div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
					<div className="space-y-1.5">
						<Label htmlFor={`${idPrefix}-ch`} className="text-xs font-medium text-foreground">
							Manual Channel
						</Label>
						<Select
							value={draft.autoChannel ? "__auto__" : draft.channel}
							disabled={disabled || draft.autoChannel || channelOptions.length === 0}
							onValueChange={(channel) => {
								setValidationError(null);
								setDraft((prev) => ({ ...prev, channel }));
							}}
						>
							<SelectTrigger
								id={`${idPrefix}-ch`}
								size="sm"
								aria-invalid={Boolean(validationError)}
								aria-describedby={validationError ? `${idPrefix}-error` : undefined}
								className="w-full font-mono text-xs"
							>
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								{draft.autoChannel ? (
									<SelectItem value="__auto__" className="font-mono text-xs">
										Auto
									</SelectItem>
								) : null}
								{channelOptions.map((ch) => (
									<SelectItem key={ch} value={ch} className="font-mono text-xs tabular-nums">
										Ch {ch}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
					</div>

					<div className="space-y-1.5">
						<Label htmlFor={`${idPrefix}-bw`} className="text-xs font-medium text-foreground">
							Channel Width
						</Label>
						<Select
							value={draft.bandwidth}
							disabled={disabled}
							onValueChange={(bandwidth) => {
								setValidationError(null);
								setDraft((prev) => ({ ...prev, bandwidth }));
							}}
						>
							<SelectTrigger
								id={`${idPrefix}-bw`}
								size="sm"
								aria-invalid={Boolean(validationError)}
								aria-describedby={validationError ? `${idPrefix}-error` : undefined}
								className="w-full font-mono text-xs"
							>
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								{bandwidthOptions.map((bw) => (
									<SelectItem key={bw} value={bw} className="font-mono text-xs">
										{bw}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
					</div>

					<div className="space-y-1.5">
						<Label htmlFor={`${idPrefix}-tx`} className="text-xs font-medium text-foreground">
							TX Power
						</Label>
						<Select
							value={String(draft.txPowerPercent)}
							disabled={disabled}
							onValueChange={(value) => {
								setValidationError(null);
								setDraft((prev) => ({ ...prev, txPowerPercent: Number(value) }));
							}}
						>
							<SelectTrigger
								id={`${idPrefix}-tx`}
								size="sm"
								aria-invalid={Boolean(validationError)}
								aria-describedby={validationError ? `${idPrefix}-error` : undefined}
								className="w-full font-mono text-xs"
							>
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								{txPowerOptions.map((pct) => (
									<SelectItem
										key={pct}
										value={String(pct)}
										className="font-mono text-xs tabular-nums"
									>
										{pct}%
									</SelectItem>
								))}
							</SelectContent>
						</Select>
					</div>
				</div>

				{validationError ? (
					<p id={`${idPrefix}-error`} role="alert" className="text-xs text-destructive-text">
						{validationError}
					</p>
				) : null}
			</div>

			<div className="flex items-center justify-end gap-2 border-t border-border/70 pt-3">
				<Button
					type="button"
					variant="ghost"
					size="xs"
					disabled={disabled || !isDirty}
					onClick={handleReset}
				>
					<RotateCcwIcon className="size-3" aria-hidden="true" />
					<span>Reset</span>
				</Button>
				<Button type="button" size="xs" disabled={disabled || !isDirty} onClick={handleApplyClick}>
					<span>Apply {config.band} RF</span>
				</Button>
			</div>
		</div>
	);
});

export interface WifiRfSectionProps {
	disabled?: boolean;
}

export function WifiRfSection({ disabled = false }: WifiRfSectionProps) {
	const routerInfo = useRouterStore((s) =>
		s.dashboard?.info
			? s.dashboard.info
			: s.connection.status === "connected"
				? s.connection.info
				: null,
	);
	const configs = useRouterStore((s) => s.wifiRfConfigs);
	const status = useRouterStore((s) => s.wifiRfStatus);
	const isRefreshing = useRouterStore((s) => s.isRefreshingWifiRf);
	const storeError = useRouterStore((s) => s.wifiRfError);
	const refreshWifiRfConfigs = useRouterStore((s) => s.refreshWifiRfConfigs);
	const updateWifiRfConfig = useRouterStore((s) => s.updateWifiRfConfig);

	const [pendingUpdate, setPendingUpdate] = useState<PendingWifiRfUpdate | null>(null);

	const capabilities = resolveRouterCapabilities(routerInfo);
	const isFeatureUnsupported = !capabilities.wifiManualRf || isUnsupportedFeatureError(storeError);

	useEffect(() => {
		if (!capabilities.wifiManualRf) {
			return;
		}
		if (status === "idle") {
			void refreshWifiRfConfigs();
		}
	}, [capabilities.wifiManualRf, status, refreshWifiRfConfigs]);

	const errorGuidance =
		!isFeatureUnsupported && status === "error" && storeError
			? getRouterErrorGuidance(storeError)
			: null;
	const showLoading =
		!isFeatureUnsupported && (status === "idle" || status === "loading") && configs.length === 0;

	return (
		<Card className="gap-0 rounded-xl border-border bg-card py-0 shadow-none">
			<CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 border-b border-border px-5 py-4">
				<div className="min-w-0 space-y-1">
					<CardTitle>
						<h2 className="flex items-center gap-2 text-sm leading-none font-semibold text-foreground">
							<RadioIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
							<span>RF Channel, Width &amp; TX Power</span>
						</h2>
					</CardTitle>
					<CardDescription className="text-xs text-muted-foreground">
						Tune manual wireless channels, channel width, and transmit power per radio band.
					</CardDescription>
				</div>

				<Button
					type="button"
					variant="outline"
					size="sm"
					disabled={isFeatureUnsupported || isRefreshing || disabled}
					onClick={() => void refreshWifiRfConfigs({ force: true })}
					aria-label="Refresh Wi-Fi RF settings"
				>
					<RefreshCwIcon
						className={cn("size-3.5", isRefreshing && "motion-safe:animate-spin")}
						aria-hidden="true"
					/>
					<span>Refresh</span>
				</Button>
			</CardHeader>

			<CardContent className="space-y-3.5 px-5 py-4">
				{errorGuidance ? (
					<Alert variant="destructive" className="rounded-lg">
						<AlertCircleIcon className="size-4" aria-hidden="true" />
						<AlertTitle>{errorGuidance.title}</AlertTitle>
						<AlertDescription>{errorGuidance.description}</AlertDescription>
					</Alert>
				) : null}

				{isFeatureUnsupported ? (
					<UnsupportedCapabilityAlert
						feature="Manual RF Channel, Width & TX Power"
						adapterLabel={capabilities.adapterLabel}
						description={isUnsupportedFeatureError(storeError) ? storeError?.message : undefined}
					/>
				) : status === "unsupported" ? (
					<div className="flex items-center gap-3 rounded-lg border border-border bg-muted/35 px-4 py-3 text-xs text-muted-foreground">
						<LockIcon className="size-4 shrink-0" aria-hidden="true" />
						<span>
							Manual RF channel and TX power controls require signing in with{" "}
							<SuperadminAccountPhrase routerInfo={routerInfo} />.
						</span>
					</div>
				) : showLoading ? (
					<div className="rounded-lg border border-border bg-muted/35 px-4 py-3 text-xs text-muted-foreground">
						Loading per-band RF channel and transmit power settings…
					</div>
				) : configs.length === 0 ? (
					<div className="rounded-lg border border-border bg-muted/35 px-4 py-3 text-xs text-muted-foreground">
						No Wi-Fi RF radio configurations reported by the router.
					</div>
				) : (
					<div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
						{configs.map((config) => (
							<WifiRfBandCard
								key={`${config.id}-${config.autoChannel}-${config.autoChannelSkipDfs}-${config.channel}-${config.bandwidth}-${config.txPowerPercent}`}
								config={config}
								disabled={disabled || isRefreshing}
								onRequestApply={setPendingUpdate}
							/>
						))}
					</div>
				)}
			</CardContent>

			<WifiRfConfirmDialog
				pending={pendingUpdate}
				onClose={() => setPendingUpdate(null)}
				onConfirm={updateWifiRfConfig}
			/>
		</Card>
	);
}
