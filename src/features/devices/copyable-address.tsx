import { CheckIcon, CopyIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

export interface CopyableAddressProps {
	value: string;
	copyKey: string;
	label: "IP" | "MAC";
	isCopied: boolean;
	toneClass: string;
	onCopy: (key: string, text: string) => Promise<boolean>;
}

export function CopyableAddress({
	value,
	copyKey,
	label,
	isCopied,
	toneClass,
	onCopy,
}: CopyableAddressProps) {
	if (!value) {
		return <span className={cn("font-mono text-xs tabular-nums", toneClass)}>—</span>;
	}
	return (
		<div className="flex min-w-0 items-center gap-1">
			<span
				title={value}
				className={cn("max-w-36 truncate font-mono text-xs tabular-nums", toneClass)}
			>
				{value}
			</span>
			<Tooltip>
				<TooltipTrigger asChild>
					<Button
						type="button"
						variant="ghost"
						size="icon-xs"
						aria-label={`Copy ${label} address ${value}`}
						onClick={() => void onCopy(copyKey, value)}
						className="shrink-0"
					>
						{isCopied ? (
							<CheckIcon className="size-3.5 text-status-online" aria-hidden="true" />
						) : (
							<CopyIcon className="size-3.5" aria-hidden="true" />
						)}
					</Button>
				</TooltipTrigger>
				<TooltipContent side="top">{isCopied ? `Copied ${label}` : `Copy ${label}`}</TooltipContent>
			</Tooltip>
		</div>
	);
}
