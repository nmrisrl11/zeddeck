import { useState } from "react";
import { AlertCircleIcon, Loader2Icon, ShieldBanIcon, ShieldCheckIcon } from "lucide-react";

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
import { SelfBlockWarning } from "@/features/parental/parental-dialog-parts";
import {
	ALL_DAYS_MASK,
	ALWAYS_END_TIME,
	ALWAYS_START_TIME,
	buildDefaultRuleName,
	toParentalControlPayload,
} from "@/features/parental/parental-schedule";
import { getDeviceInterfaceMeta } from "@/lib/device-display";
import { getRouterErrorGuidance } from "@/lib/formatters";
import { cn } from "@/lib/utils";
import { validateMacAddress } from "@/lib/validators";
import type {
	ConnectedDevice,
	ParentalControlPayload,
	ParentalControlRule,
	RouterErrorPayload,
} from "@/types/router";

export interface QuickBlockTarget {
	device: ConnectedDevice;
	nickname: string | undefined;
	existingRule: ParentalControlRule | undefined;
	mode: "block" | "unblock";
}

export interface QuickBlockDialogProps {
	target: QuickBlockTarget | null;
	onOpenChange: (open: boolean) => void;
	onSaveRule: (payload: ParentalControlPayload) => Promise<RouterErrorPayload | null>;
}

function buildQuickBlockPayload(
	target: QuickBlockTarget,
): { ok: true; payload: ParentalControlPayload } | { ok: false; error: RouterErrorPayload } {
	if (target.mode === "unblock" && target.existingRule) {
		return { ok: true, payload: toParentalControlPayload(target.existingRule, { enabled: false }) };
	}
	if (target.existingRule) {
		return { ok: true, payload: toParentalControlPayload(target.existingRule, { enabled: true }) };
	}

	const macCheck = validateMacAddress(target.device.macAddress);
	if (!macCheck.valid) {
		return { ok: false, error: { code: "validationError", message: macCheck.error } };
	}

	return {
		ok: true,
		payload: {
			id: null,
			name: buildDefaultRuleName(target.device, target.nickname),
			macAddress: macCheck.value,
			enabled: true,
			daysMask: ALL_DAYS_MASK,
			startTime: ALWAYS_START_TIME,
			endTime: ALWAYS_END_TIME,
		},
	};
}

export function QuickBlockDialog({ target, onOpenChange, onSaveRule }: QuickBlockDialogProps) {
	const [isSubmitting, setIsSubmitting] = useState(false);
	const [error, setError] = useState<RouterErrorPayload | null>(null);

	const errorGuidance = error ? getRouterErrorGuidance(error) : null;
	const isBlocking = target?.mode === "block";
	const displayName = target
		? target.nickname || target.device.hostname.trim() || "Unnamed device"
		: "";
	const interfaceMeta = target ? getDeviceInterfaceMeta(target.device.interface) : null;
	const description = isBlocking
		? target?.existingRule
			? `Re-enabling "${target.existingRule.name}" will immediately block internet access for this MAC address.`
			: "Creates an active 24/7 Access Control rule on the router to block internet access for this device."
		: target?.existingRule
			? `Disabling "${target.existingRule.name}" immediately restores internet access while keeping the rule saved.`
			: "Restores internet access for this device on the router.";

	function handleOpenChange(nextOpen: boolean) {
		if (isSubmitting) return;
		if (!nextOpen) setError(null);
		onOpenChange(nextOpen);
	}

	async function handleConfirm() {
		if (!target || isSubmitting) return;
		const built = buildQuickBlockPayload(target);
		if (!built.ok) {
			setError(built.error);
			return;
		}

		setIsSubmitting(true);
		setError(null);
		const saveError = await onSaveRule(built.payload);
		if (saveError) {
			setError(saveError);
			setIsSubmitting(false);
			return;
		}
		setIsSubmitting(false);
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
							<ShieldBanIcon className="size-4 shrink-0 text-destructive" aria-hidden="true" />
						) : (
							<ShieldCheckIcon className="size-4 shrink-0 text-primary" aria-hidden="true" />
						)}
						<span>{isBlocking ? "Block Device Internet Access?" : "Unblock Device?"}</span>
					</DialogTitle>
					<DialogDescription className="text-sm text-muted-foreground">
						{description}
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
							<SelfBlockWarning description="Confirm this MAC address belongs to the device you want to pause, not the PC you are currently using." />
						) : null}

						{errorGuidance ? (
							<Alert
								variant="destructive"
								className="rounded-lg border-destructive/40 bg-background"
							>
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
						className="transition-colors duration-150"
					>
						Cancel
					</Button>
					<Button
						type="button"
						variant={isBlocking ? "destructive" : "default"}
						disabled={isSubmitting || target === null}
						onClick={() => void handleConfirm()}
						className="transition-colors duration-150"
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
