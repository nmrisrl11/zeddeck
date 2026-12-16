import { Loader2Icon } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { WLAN_MAC_MODE_OPTIONS } from "@/features/parental/wlan-mac-helpers";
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
	if (mode === "ban") return "border-destructive/35 bg-destructive/15 text-destructive";
	if (mode === "allow") return "border-band-24g/35 bg-band-24g/15 text-band-24g";
	return "border-white/10 bg-card text-foreground";
}

export function WlanMacPolicyRow({
	policy,
	essid,
	ruleCount,
	isUpdating,
	onSelectMode,
}: WlanMacPolicyRowProps) {
	const bandMeta = getWifiBandMeta(policy.band);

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
						<span className="shrink-0 font-mono text-xs font-medium text-foreground">
							{policy.alias}
						</span>
						{essid ? (
							<span title={essid} className="min-w-0 truncate text-xs text-muted-foreground">
								· {essid}
							</span>
						) : null}
					</div>
					<p className="font-mono text-[11px] text-muted-foreground tabular-nums">
						{ruleCount === 1 ? "1 rule" : `${ruleCount} rules`}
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
					className="inline-flex rounded-lg border border-border bg-muted/60 p-0.5"
				>
					{WLAN_MAC_MODE_OPTIONS.map((option) => {
						const active = policy.mode === option.value;
						return (
							<button
								key={option.value}
								type="button"
								role="radio"
								aria-checked={active}
								disabled={isUpdating}
								onClick={() => onSelectMode(policy, option.value)}
								className={cn(
									"rounded-md border px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors duration-150 outline-none focus-visible:ring-2 focus-visible:ring-ring/60 disabled:opacity-50",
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
