import { ClockIcon, WifiOffIcon } from "lucide-react";

import { UnsupportedCapabilityAlert } from "@/components/unsupported-capability-alert";
import type {
	QuickBlockMethod,
	QuickBlockTarget,
} from "@/features/parental/quick-block/quick-block-actions";
import { cn } from "@/lib/utils";
import type { WlanMacFilterPolicy } from "@/types/router";

export interface QuickBlockMethodPickerProps {
	method: QuickBlockMethod;
	blacklistTargets: readonly WlanMacFilterPolicy[];
	canUseWlanMacFilter?: boolean;
	canUseScheduledBlocking?: boolean;
	adapterLabel?: string;
	disabled: boolean;
	onSelectMethod: (method: QuickBlockMethod) => void;
}

export function QuickBlockMethodPicker({
	method,
	blacklistTargets,
	canUseWlanMacFilter = true,
	canUseScheduledBlocking = true,
	adapterLabel,
	disabled,
	onSelectMethod,
}: QuickBlockMethodPickerProps) {
	if (!canUseWlanMacFilter && !canUseScheduledBlocking) {
		return <UnsupportedCapabilityAlert feature="Device Blocking" adapterLabel={adapterLabel} />;
	}

	const canUseWlanBlacklist = canUseWlanMacFilter && blacklistTargets.length > 0;
	const canUseScheduled = canUseScheduledBlocking;

	function handleRadioKeyDown(event: React.KeyboardEvent<HTMLButtonElement>) {
		if (
			disabled ||
			!canUseWlanBlacklist ||
			!canUseScheduled ||
			!["ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight"].includes(event.key)
		) {
			return;
		}
		event.preventDefault();
		const nextMethod: QuickBlockMethod =
			method === "wlan_blacklist" ? "scheduled" : "wlan_blacklist";
		onSelectMethod(nextMethod);
		const group = event.currentTarget.closest('[role="radiogroup"]');
		const nextEl = group?.querySelector<HTMLButtonElement>(`button[data-method="${nextMethod}"]`);
		nextEl?.focus();
	}

	return (
		<div role="radiogroup" aria-label="Blocking method" className="space-y-2">
			<button
				type="button"
				role="radio"
				data-method="wlan_blacklist"
				aria-checked={method === "wlan_blacklist"}
				disabled={disabled || !canUseWlanBlacklist}
				onClick={() => onSelectMethod("wlan_blacklist")}
				onKeyDown={handleRadioKeyDown}
				className={cn(
					"flex w-full items-start gap-2.5 rounded-lg border p-3 text-left transition-[color,background-color,border-color,transform] duration-150 ease-out outline-none focus-visible:ring-2 focus-visible:ring-ring/60 active:scale-[0.99] disabled:opacity-50 motion-reduce:active:scale-100",
					method === "wlan_blacklist"
						? "border-destructive/35 bg-destructive/10 text-foreground"
						: "border-border bg-muted/25 text-muted-foreground hover:border-foreground/20 hover:text-foreground",
				)}
			>
				<WifiOffIcon
					className={cn(
						"mt-0.5 size-4 shrink-0",
						method === "wlan_blacklist" ? "text-destructive-text" : "text-muted-foreground",
					)}
					aria-hidden="true"
				/>
				<div className="min-w-0 space-y-0.5">
					<p className="text-xs font-semibold text-foreground">
						Wi-Fi Blacklist (Immediate MAC Block)
					</p>
					<p className="text-xs wrap-anywhere text-muted-foreground">
						{!canUseWlanMacFilter
							? "Not supported on this router model or ISP firmware."
							: canUseWlanBlacklist
								? `Blocks this MAC on ${blacklistTargets.map((p) => p.alias).join(" & ")} via WLAN Access Control.`
								: "Unavailable while primary SSIDs use White List mode."}
					</p>
				</div>
			</button>

			<button
				type="button"
				role="radio"
				data-method="scheduled"
				aria-checked={method === "scheduled"}
				disabled={disabled || !canUseScheduled}
				onClick={() => onSelectMethod("scheduled")}
				onKeyDown={handleRadioKeyDown}
				className={cn(
					"flex w-full items-start gap-2.5 rounded-lg border p-3 text-left transition-[color,background-color,border-color,transform] duration-150 ease-out outline-none focus-visible:ring-2 focus-visible:ring-ring/60 active:scale-[0.99] disabled:opacity-50 motion-reduce:active:scale-100",
					method === "scheduled"
						? "border-foreground/25 bg-accent text-foreground"
						: "border-border bg-muted/25 text-muted-foreground hover:border-foreground/20 hover:text-foreground",
				)}
			>
				<ClockIcon
					className={cn(
						"mt-0.5 size-4 shrink-0",
						method === "scheduled" ? "text-foreground" : "text-muted-foreground",
					)}
					aria-hidden="true"
				/>
				<div className="min-w-0 space-y-0.5">
					<p className="text-xs font-semibold text-foreground">Scheduled Internet Block (24/7)</p>
					<p className="text-xs text-muted-foreground">
						{!canUseScheduled
							? "Not supported on this router model or ISP firmware."
							: "Creates or re-enables a Parental Control rule covering both Wi-Fi and wired LAN."}
					</p>
				</div>
			</button>
		</div>
	);
}

export function ActiveBlocksSummary({ target }: { target: QuickBlockTarget }) {
	return (
		<div className="space-y-1.5 rounded-lg border border-border bg-muted/25 px-3 py-2.5 text-xs text-muted-foreground">
			<p className="font-medium text-foreground">Active blocks to clear:</p>
			{target.activeWlanBanRules.length > 0 ? (
				<p className="wrap-anywhere">
					• Wi-Fi Blacklist:{" "}
					<span className="font-mono text-foreground">
						{target.activeWlanBanRules.map((r) => r.ssidAlias || r.ssidId).join(", ")}
					</span>
				</p>
			) : null}
			{target.existingParentalRule?.enabled ? (
				<p className="wrap-anywhere">
					• Scheduled Block:{" "}
					<span className="text-foreground">{target.existingParentalRule.name}</span>
				</p>
			) : null}
		</div>
	);
}
