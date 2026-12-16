import { MoonIcon, SunIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { useTheme } from "@/hooks/use-theme";
import { cn } from "@/lib/utils";

export interface ThemeToggleProps {
	/**
	 * - `"icon"`: compact icon-only toggle button (default; ideal for headers / login corner)
	 * - `"button"`: quiet utility button with icon + mode label
	 * - `"segmented"`: explicit Dark / Light segmented control (ideal for top bar, login header & System settings)
	 */
	variant?: "icon" | "button" | "segmented";
	size?: "sm" | "default";
	className?: string;
}

export function ThemeToggle({ variant = "icon", size = "sm", className }: ThemeToggleProps) {
	const { theme, isDark, setTheme, toggleTheme } = useTheme();

	if (variant === "segmented") {
		const buttonPadding = size === "sm" ? "h-7 px-2.5 text-xs" : "h-8 px-3 text-xs";

		return (
			<div
				role="group"
				aria-label="Theme"
				className={cn(
					"inline-flex items-center rounded-lg border border-border bg-muted p-0.5",
					className,
				)}
			>
				<button
					type="button"
					onClick={() => setTheme("dark")}
					aria-pressed={isDark}
					className={cn(
						"inline-flex flex-1 items-center justify-center gap-1.5 rounded-md border font-medium whitespace-nowrap transition-[color,background-color,border-color,box-shadow,transform] duration-150 ease-out outline-none focus-visible:ring-2 focus-visible:ring-ring/60 active:scale-[0.98] motion-reduce:active:scale-100",
						buttonPadding,
						isDark
							? "border-border bg-card text-foreground shadow-2xs"
							: "border-transparent text-muted-foreground hover:text-foreground",
					)}
				>
					<MoonIcon className="size-3.5 shrink-0" aria-hidden="true" />
					<span>Dark</span>
				</button>
				<button
					type="button"
					onClick={() => setTheme("light")}
					aria-pressed={theme === "light"}
					className={cn(
						"inline-flex flex-1 items-center justify-center gap-1.5 rounded-md border font-medium whitespace-nowrap transition-[color,background-color,border-color,box-shadow,transform] duration-150 ease-out outline-none focus-visible:ring-2 focus-visible:ring-ring/60 active:scale-[0.98] motion-reduce:active:scale-100",
						buttonPadding,
						theme === "light"
							? "border-border bg-card text-foreground shadow-2xs"
							: "border-transparent text-muted-foreground hover:text-foreground",
					)}
				>
					<SunIcon className="size-3.5 shrink-0" aria-hidden="true" />
					<span>Light</span>
				</button>
			</div>
		);
	}

	const nextLabel = isDark ? "Switch to light mode" : "Switch to dark mode";

	if (variant === "button") {
		return (
			<Button
				type="button"
				variant="ghost"
				size={size}
				onClick={toggleTheme}
				aria-label={nextLabel}
				title={nextLabel}
				className={cn("justify-start gap-2", className)}
			>
				{isDark ? (
					<SunIcon className="size-4 shrink-0" aria-hidden="true" />
				) : (
					<MoonIcon className="size-4 shrink-0" aria-hidden="true" />
				)}
				<span>{isDark ? "Light mode" : "Dark mode"}</span>
			</Button>
		);
	}

	return (
		<Button
			type="button"
			variant="ghost"
			size={size === "sm" ? "icon-sm" : "icon"}
			onClick={toggleTheme}
			aria-label={nextLabel}
			title={nextLabel}
			className={className}
		>
			{isDark ? (
				<SunIcon className="size-4" aria-hidden="true" />
			) : (
				<MoonIcon className="size-4" aria-hidden="true" />
			)}
		</Button>
	);
}
