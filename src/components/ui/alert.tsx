import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

const alertVariants = cva(
	"relative grid w-full grid-cols-[0_1fr] items-start gap-y-0.5 [&>svg]:translate-y-0.5 [&>svg]:text-current",
	{
		variants: {
			variant: {
				default:
					"rounded-lg border border-border bg-card px-4 py-3 text-sm text-card-foreground has-[>svg]:grid-cols-[--spacing(4)_1fr] has-[>svg]:gap-x-3 [&>svg]:size-4",
				warning:
					"rounded-lg border border-status-warning/30 bg-status-warning/8 px-4 py-3 text-sm text-foreground has-[>svg]:grid-cols-[--spacing(4)_1fr] has-[>svg]:gap-x-3 *:data-[slot=alert-description]:text-muted-foreground [&>svg]:size-4 [&>svg]:text-status-warning",
				destructive:
					"rounded-lg border border-destructive/30 bg-destructive/8 px-4 py-3 text-sm text-destructive-text has-[>svg]:grid-cols-[--spacing(4)_1fr] has-[>svg]:gap-x-3 *:data-[slot=alert-description]:text-foreground/85 [&>svg]:size-4 [&>svg]:text-destructive-text",
				caution:
					"rounded-r-md border-l-2 border-l-status-warning bg-status-warning/6 px-3 py-2 text-xs text-foreground has-[>svg]:grid-cols-[--spacing(3.5)_1fr] has-[>svg]:gap-x-2.5 *:data-[slot=alert-description]:text-xs *:data-[slot=alert-description]:leading-relaxed *:data-[slot=alert-description]:text-muted-foreground [&>svg]:size-3.5 [&>svg]:text-status-warning",
				"caution-destructive":
					"rounded-r-md border-l-2 border-l-destructive bg-destructive/6 px-3 py-2 text-xs text-foreground has-[>svg]:grid-cols-[--spacing(3.5)_1fr] has-[>svg]:gap-x-2.5 *:data-[slot=alert-description]:text-xs *:data-[slot=alert-description]:leading-relaxed *:data-[slot=alert-description]:text-muted-foreground [&>svg]:size-3.5 [&>svg]:text-destructive-text",
			},
		},
		defaultVariants: {
			variant: "default",
		},
	},
);

function Alert({
	className,
	variant,
	role,
	...props
}: React.ComponentProps<"div"> & VariantProps<typeof alertVariants>) {
	const resolvedRole =
		role ?? (variant === "caution" || variant === "caution-destructive" ? "note" : "alert");

	return (
		<div
			data-slot="alert"
			role={resolvedRole}
			className={cn(alertVariants({ variant }), className)}
			{...props}
		/>
	);
}

function AlertTitle({ className, ...props }: React.ComponentProps<"div">) {
	return (
		<div
			data-slot="alert-title"
			className={cn("col-start-2 min-h-4 font-medium tracking-tight wrap-anywhere", className)}
			{...props}
		/>
	);
}

function AlertDescription({ className, ...props }: React.ComponentProps<"div">) {
	return (
		<div
			data-slot="alert-description"
			className={cn(
				"col-start-2 grid min-w-0 justify-items-start gap-1 text-sm text-muted-foreground [&_p]:leading-relaxed",
				className,
			)}
			{...props}
		/>
	);
}

export { Alert, AlertTitle, AlertDescription };
