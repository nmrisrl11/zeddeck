import * as React from "react";

import { cn } from "@/lib/utils";

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
	return (
		<input
			type={type}
			data-slot="input"
			className={cn(
				"h-9 w-full min-w-0 rounded-md border border-input bg-background px-3 py-1 text-base text-foreground shadow-2xs transition-[color,border-color,box-shadow,background-color] duration-150 ease-out outline-none selection:bg-foreground/15 selection:text-foreground file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground/80 hover:border-foreground/25 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 md:text-sm [&::-ms-clear]:hidden [&::-ms-reveal]:hidden",
				"focus-visible:border-foreground/40 focus-visible:ring-2 focus-visible:ring-foreground/12",
				"aria-invalid:border-destructive/75 aria-invalid:focus-visible:border-destructive aria-invalid:focus-visible:ring-destructive/20",
				className,
			)}
			{...props}
		/>
	);
}

export { Input };
