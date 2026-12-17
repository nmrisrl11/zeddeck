import { Loader2Icon } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { formatRuleCount } from "@/features/parental/scheduled-blocking/parental-schedule";
import { WLAN_MAC_MODE_OPTIONS } from "@/features/parental/mac-filter/wlan-mac-helpers";
import { getWifiBandMeta } from "@/lib/device-display";
import { cn } from "@/lib/utils";
import type { WlanMacFilterMode, WlanMacFilterPolicy } from "@/types/router";

export interface WlanMacPolicyRowProps {
	policy: WlanMacFilterPolicy;
	essid: string | undefined;
	ruleCount: number;
	isUpdating: boolean;
	onSelectMode: (policy: WlanMacFilterPolicy, mode: WlanMacFilterMode) => void;
}

function getModeButtonClass(mode: WlanMacFilterMode, active: boolean): string {
	if (!active) return "border-transparent text-muted-foreground hover:text-foreground";
	if (mode === "ban") {
		return "border-destructive/30 bg-destructive/12 text-destructive-text shadow-2xs";
	}
	if (mode === "allow") {
		return "border-status-warning/30 bg-status-warning/12 text-status-warning shadow-2xs";
	}
	return "border-border bg-card text-foreground shadow-2xs";
}

export function WlanMacPolicyRow({
	policy,
	essid,
	ruleCount,
	isUpdating,
	onSelectMode,
}: WlanMacPolicyRowProps) {
	const bandMeta = getWifiBandMeta(policy.band);

	function handleRadioKeyDown(event: React.KeyboardEvent<HTMLButtonElement>, currentIndex: number) {
		if (isUpdating) return;
		const delta =
			event.key === "ArrowRight" || event.key === "ArrowDown"
				? 1
				: event.key === "ArrowLeft" || event.key === "ArrowUp"
					? -1
					: 0;
		if (delta === 0) return;

		event.preventDefault();
		const nextIndex =
			(currentIndex + delta + WLAN_MAC_MODE_OPTIONS.length) % WLAN_MAC_MODE_OPTIONS.length;
		const nextOption = WLAN_MAC_MODE_OPTIONS[nextIndex];
		if (!nextOption) return;

		onSelectMode(policy, nextOption.value);
		const group = event.currentTarget.closest('[role="radiogroup"]');
		const radios = group?.querySelectorAll<HTMLButtonElement>('button[role="radio"]');
		radios?.[nextIndex]?.focus();
	}

	return (
		<div className="flex flex-col justify-between gap-2.5 rounded-lg border border-border bg-muted/25 p-3 sm:flex-row sm:items-center">
			<div className="flex min-w-0 items-center gap-2">
				<Badge
					variant="outline"
					className={cn(
						"shrink-0 rounded-md font-mono text-[11px] font-medium",
						bandMeta.badgeClass,
					)}
				>
					{bandMeta.label}
				</Badge>
				<div className="min-w-0">
					<div className="flex min-w-0 items-center gap-1.5">
						<span
							title={policy.alias}
							className="max-w-28 shrink-0 truncate font-mono text-xs font-medium text-foreground"
						>
							{policy.alias}
						</span>
						{essid ? (
							<span title={essid} className="min-w-0 truncate text-xs text-muted-foreground">
								· {essid}
							</span>
						) : null}
					</div>
					<p className="font-mono text-[11px] text-muted-foreground tabular-nums">
						{formatRuleCount(ruleCount)}
					</p>
				</div>
			</div>

			<div className="flex shrink-0 items-center gap-2">
				{isUpdating ? (
					<Loader2Icon
						className="size-3.5 shrink-0 text-muted-foreground motion-safe:animate-spin"
						aria-hidden="true"
					/>
				) : null}
				<div
					role="radiogroup"
					aria-label={`MAC filter mode for ${policy.alias}`}
					className="inline-flex items-center rounded-lg border border-border bg-muted p-0.5"
				>
					{WLAN_MAC_MODE_OPTIONS.map((option, index) => {
						const active = policy.mode === option.value;
						return (
							<button
								key={option.value}
								type="button"
								role="radio"
								aria-checked={active}
								disabled={isUpdating}
								onClick={() => onSelectMode(policy, option.value)}
								onKeyDown={(event) => handleRadioKeyDown(event, index)}
								className={cn(
									"rounded-md border px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-[color,background-color,border-color,box-shadow,transform] duration-150 ease-out outline-none focus-visible:ring-2 focus-visible:ring-ring/60 active:scale-[0.97] disabled:opacity-50 motion-reduce:active:scale-100",
									getModeButtonClass(option.value, active),
								)}
							>
								{option.label}
							</button>
						);
					})}
				</div>
			</div>
		</div>
	);
}
