import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { Slot } from "radix-ui";

import { cn } from "@/lib/utils";

const badgeVariants = cva(
	"inline-flex w-fit shrink-0 items-center justify-center gap-1 overflow-hidden rounded-md border border-transparent px-2 py-0.5 text-xs leading-4 font-medium whitespace-nowrap transition-[color,background-color,border-color] duration-150 ease-out focus-visible:ring-2 focus-visible:ring-ring/60 [&>svg]:pointer-events-none [&>svg]:size-3",
	{
		variants: {
			variant: {
				default: "bg-muted text-foreground [a&]:hover:bg-accent",
				secondary: "bg-muted/75 text-muted-foreground [a&]:hover:bg-muted",
				outline:
					"border-border bg-transparent text-muted-foreground [a&]:hover:bg-accent [a&]:hover:text-foreground",
				status: "border-status-online/25 bg-status-online/10 text-status-online",
				warning: "border-status-warning/25 bg-status-warning/10 text-status-warning",
				destructive: "border-destructive/25 bg-destructive/10 text-destructive-text",
				ghost: "text-muted-foreground [a&]:hover:bg-accent [a&]:hover:text-foreground",
				link: "text-foreground underline-offset-4 [a&]:hover:underline",
			},
		},
		defaultVariants: {
			variant: "default",
		},
	},
);

function Badge({
	className,
	variant = "default",
	asChild = false,
	...props
}: React.ComponentProps<"span"> & VariantProps<typeof badgeVariants> & { asChild?: boolean }) {
	const Comp = asChild ? Slot.Root : "span";

	return (
		<Comp
			data-slot="badge"
			data-variant={variant}
			className={cn(badgeVariants({ variant }), className)}
			{...props}
		/>
	);
}

export { Badge, badgeVariants };
