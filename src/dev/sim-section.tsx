import type { ReactNode } from "react";

export interface SimSectionProps {
	title: string;
	hint?: string;
	children: ReactNode;
}

export function SimSection({ title, hint, children }: SimSectionProps) {
	return (
		<section className="space-y-2 border-b border-border pb-3 last:border-b-0 last:pb-0">
			<div className="flex items-baseline justify-between gap-2">
				<h3 className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
					{title}
				</h3>
				{hint ? <span className="font-mono text-[10px] text-muted-foreground">{hint}</span> : null}
			</div>
			{children}
		</section>
	);
}
