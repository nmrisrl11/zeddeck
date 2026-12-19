import { useState } from "react";
import { AlertCircleIcon, Loader2Icon, ShieldBanIcon, ShieldCheckIcon } from "lucide-react";

import {
	isUnsupportedFeatureError,
	UnsupportedCapabilityAlert,
} from "@/components/unsupported-capability-alert";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { SelfBlockWarning } from "@/features/parental/scheduled-blocking/parental-dialog-parts";
import {
	executeQuickBlock,
	getBlacklistTargetPolicies,
	type QuickBlockExecutors,
	type QuickBlockMethod,
	type QuickBlockTarget,
} from "@/features/parental/quick-block/quick-block-actions";
import {
	ActiveBlocksSummary,
	QuickBlockMethodPicker,
} from "@/features/parental/quick-block/quick-block-parts";
import { getDeviceInterfaceMeta } from "@/lib/device-display";
import { getRouterErrorGuidance } from "@/lib/formatters";
import { cn } from "@/lib/utils";
import type { RouterErrorPayload } from "@/types/router";

export type { QuickBlockTarget };

export interface QuickBlockDialogProps extends QuickBlockExecutors {
	target: QuickBlockTarget | null;
	canUseWlanMacFilter?: boolean;
	canUseScheduledBlocking?: boolean;
	adapterLabel?: string;
	onOpenChange: (open: boolean) => void;
}

export function QuickBlockDialog({
	target,
	wlanPolicies,
	wifiNetworks,
	canUseWlanMacFilter = true,
	canUseScheduledBlocking = true,
	adapterLabel,
	onOpenChange,
	onSaveParentalRule,
	onSaveWlanRule,
	onDeleteWlanRule,
	onSetWlanPolicy,
}: QuickBlockDialogProps) {
	const blacklistTargets = canUseWlanMacFilter
		? getBlacklistTargetPolicies(wlanPolicies, wifiNetworks)
		: [];
	const canUseWlanBlacklist = canUseWlanMacFilter && blacklistTargets.length > 0;
	const defaultMethod: QuickBlockMethod =
		target?.device.interface !== "lan" && canUseWlanBlacklist
			? "wlan_blacklist"
			: canUseScheduledBlocking
				? "scheduled"
				: "wlan_blacklist";

	const [methodOverride, setMethodOverride] = useState<QuickBlockMethod | null>(null);
	const [isSubmitting, setIsSubmitting] = useState(false);
	const [error, setError] = useState<RouterErrorPayload | null>(null);

	const chosenMethod = methodOverride ?? defaultMethod;
	const effectiveMethod: QuickBlockMethod =
		chosenMethod === "wlan_blacklist" && !canUseWlanBlacklist && canUseScheduledBlocking
			? "scheduled"
			: chosenMethod === "scheduled" && !canUseScheduledBlocking && canUseWlanBlacklist
				? "wlan_blacklist"
				: chosenMethod;

	const isBlocking = target?.mode === "block";
	const canConfirmCurrentAction = isBlocking
		? effectiveMethod === "wlan_blacklist"
			? canUseWlanBlacklist
			: canUseScheduledBlocking
		: true;
	const errorGuidance =
		error && !isUnsupportedFeatureError(error) ? getRouterErrorGuidance(error) : null;
	const displayName = target
		? target.nickname || target.device.hostname.trim() || "Unnamed device"
		: "";
	const interfaceMeta = target ? getDeviceInterfaceMeta(target.device.interface) : null;

	function handleOpenChange(nextOpen: boolean) {
		if (isSubmitting) return;
		if (!nextOpen) {
			setError(null);
			setMethodOverride(null);
		}
		onOpenChange(nextOpen);
	}

	async function handleConfirm() {
		if (!target || isSubmitting) return;
		setIsSubmitting(true);
		setError(null);

		const err = await executeQuickBlock(target, effectiveMethod, {
			wlanPolicies,
			wifiNetworks,
			onSaveParentalRule,
			onSaveWlanRule,
			onDeleteWlanRule,
			onSetWlanPolicy,
		});
		if (err) {
			setError(err);
			setIsSubmitting(false);
			return;
		}
		setIsSubmitting(false);
		setMethodOverride(null);
		onOpenChange(false);
	}

	return (
		<Dialog open={target !== null} onOpenChange={handleOpenChange}>
			<DialogContent
				showCloseButton={!isSubmitting}
				onEscapeKeyDown={(event) => isSubmitting && event.preventDefault()}
				onPointerDownOutside={(event) => isSubmitting && event.preventDefault()}
				className="rounded-xl border-border bg-card sm:max-w-md"
			>
				<DialogHeader>
					<DialogTitle className="flex items-center gap-2 text-base font-semibold text-foreground">
						{isBlocking ? (
							<ShieldBanIcon className="size-4 shrink-0 text-destructive-text" aria-hidden="true" />
						) : (
							<ShieldCheckIcon className="size-4 shrink-0 text-status-online" aria-hidden="true" />
						)}
						<span>{isBlocking ? "Block Device Access?" : "Unblock Device?"}</span>
					</DialogTitle>
					<DialogDescription className="text-sm text-muted-foreground">
						{isBlocking
							? "Choose how the router should restrict this MAC address."
							: "Removes active Wi-Fi Blacklist entries and disables any active scheduled block for this device."}
					</DialogDescription>
				</DialogHeader>

				{target && interfaceMeta ? (
					<div className="space-y-3">
						<div className="flex min-w-0 items-center justify-between gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2.5">
							<div className="min-w-0 flex-1 space-y-0.5">
								<p className="truncate text-sm font-medium text-foreground" title={displayName}>
									{displayName}
								</p>
								<p className="font-mono text-xs text-muted-foreground tabular-nums">
									{target.device.macAddress}
								</p>
							</div>
							<Badge
								variant="outline"
								className={cn(
									"shrink-0 rounded-md font-mono text-[11px] font-medium",
									interfaceMeta.badgeClass,
								)}
							>
								{interfaceMeta.label}
							</Badge>
						</div>

						{isBlocking ? (
							<QuickBlockMethodPicker
								method={effectiveMethod}
								blacklistTargets={blacklistTargets}
								canUseWlanMacFilter={canUseWlanMacFilter}
								canUseScheduledBlocking={canUseScheduledBlocking}
								adapterLabel={adapterLabel}
								disabled={isSubmitting}
								onSelectMethod={setMethodOverride}
							/>
						) : (
							<ActiveBlocksSummary target={target} />
						)}

						{isBlocking && (canUseWlanMacFilter || canUseScheduledBlocking) ? (
							<SelfBlockWarning description="Confirm this MAC address belongs to the device you want to block, not the computer you are currently using." />
						) : null}

						{isUnsupportedFeatureError(error) ? (
							<UnsupportedCapabilityAlert
								feature="Device Blocking"
								adapterLabel={adapterLabel}
								description={error?.message}
							/>
						) : errorGuidance ? (
							<Alert variant="destructive" className="rounded-lg">
								<AlertCircleIcon className="size-4" aria-hidden="true" />
								<AlertTitle>{errorGuidance.title}</AlertTitle>
								<AlertDescription>{errorGuidance.description}</AlertDescription>
							</Alert>
						) : null}
					</div>
				) : null}

				<DialogFooter>
					<Button
						type="button"
						variant="outline"
						disabled={isSubmitting}
						onClick={() => handleOpenChange(false)}
					>
						Cancel
					</Button>
					<Button
						type="button"
						variant={isBlocking ? "destructive" : "default"}
						disabled={isSubmitting || target === null || !canConfirmCurrentAction}
						onClick={() => void handleConfirm()}
					>
						{isSubmitting ? (
							<>
								<Loader2Icon className="size-4 motion-safe:animate-spin" aria-hidden="true" />
								<span>{isBlocking ? "Blocking…" : "Unblocking…"}</span>
							</>
						) : (
							<span>{isBlocking ? "Block Device" : "Unblock Device"}</span>
						)}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
