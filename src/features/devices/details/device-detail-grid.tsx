import { CheckIcon, CopyIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import type { DeviceDetailField } from "@/features/devices/details/device-metrics";
import { cn } from "@/lib/utils";

export interface DeviceDetailGridProps {
	title: string;
	fields: readonly DeviceDetailField[];
	copiedKey: string | null;
	onCopy: (key: string, text: string) => Promise<boolean>;
}

export function DeviceDetailGrid({ title, fields, copiedKey, onCopy }: DeviceDetailGridProps) {
	if (fields.length === 0) return null;

	return (
		<section aria-label={title} className="space-y-2">
			<h3 className="text-xs font-medium text-muted-foreground">{title}</h3>
			<dl className="grid grid-cols-1 gap-x-4 gap-y-2.5 rounded-lg border border-border bg-muted/35 p-3.5 sm:grid-cols-2">
				{fields.map((field) => {
					const isCopied = field.copyKey !== undefined && copiedKey === field.copyKey;
					const CopyStateIcon = isCopied ? CheckIcon : CopyIcon;
					return (
						<div
							key={field.label}
							className={cn("min-w-0 space-y-0.5", field.fullWidth && "sm:col-span-2")}
						>
							<dt className="text-[11px] text-muted-foreground">{field.label}</dt>
							<dd className="flex min-w-0 items-center gap-1.5">
								<span
									title={field.value}
									className={cn(
										"min-w-0 truncate text-xs text-foreground",
										field.mono !== false && "font-mono tabular-nums",
									)}
								>
									{field.value}
								</span>
								{field.copyKey ? (
									<Button
										type="button"
										variant="ghost"
										size="icon-xs"
										aria-label={`Copy ${field.label}`}
										title={isCopied ? `Copied ${field.label}` : `Copy ${field.label}`}
										onClick={() => void onCopy(field.copyKey!, field.value)}
										className="size-5 shrink-0"
									>
										<CopyStateIcon
											className={cn("size-3", isCopied && "text-status-online")}
											aria-hidden="true"
										/>
									</Button>
								) : null}
							</dd>
						</div>
					);
				})}
			</dl>
		</section>
	);
}
