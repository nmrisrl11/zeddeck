import * as React from "react";
import { Progress as ProgressPrimitive } from "radix-ui";

import { cn } from "@/lib/utils";

export interface ProgressProps extends React.ComponentProps<typeof ProgressPrimitive.Root> {
	indicatorClassName?: string;
}

function Progress({ className, indicatorClassName, value, ...props }: ProgressProps) {
	const numeric = typeof value === "number" && Number.isFinite(value) ? value : 0;
	const clamped = Math.max(0, Math.min(100, numeric));

	return (
		<ProgressPrimitive.Root
			data-slot="progress"
			value={clamped}
			className={cn("relative h-1.5 w-full overflow-hidden rounded-full bg-muted", className)}
			{...props}
		>
			<ProgressPrimitive.Indicator
				data-slot="progress-indicator"
				className={cn(
					"h-full w-full flex-1 rounded-full bg-primary transition-transform duration-200 ease-out",
					indicatorClassName,
				)}
				style={{ transform: `translateX(-${100 - clamped}%)` }}
			/>
		</ProgressPrimitive.Root>
	);
}

export { Progress };
