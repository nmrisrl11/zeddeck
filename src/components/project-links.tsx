import type { MouseEvent } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { ArrowUpRightIcon, CoffeeIcon } from "lucide-react";

import { openProjectLink } from "@/lib/tauri-api";
import { cn } from "@/lib/utils";
import type { ProjectLinkTarget } from "@/types/router";

export const PROJECT_LINK_URLS: Readonly<Record<ProjectLinkTarget, string>> = {
	github: "https://github.com/nmrisrl11/zeddeck",
	support: "https://buymeacoffee.com/nmrisrl11",
};

export interface ProjectLinksProps {
	variant?: "footer" | "inline";
	className?: string;
}

function handleProjectLinkClick(event: MouseEvent<HTMLAnchorElement>, target: ProjectLinkTarget) {
	if (!isTauri()) {
		return;
	}
	event.preventDefault();
	void openProjectLink(target).catch(() => {
		// Best-effort browser handoff; never interrupt router workflow.
	});
}

export function ProjectLinks({ variant = "footer", className }: ProjectLinksProps) {
	const isInline = variant === "inline";
	const githubLabel = isInline ? "Open source on GitHub" : "Open Source";

	return (
		<div className={cn("flex shrink-0 items-center gap-2.5", className)}>
			<a
				href={PROJECT_LINK_URLS.github}
				target="_blank"
				rel="noopener noreferrer"
				onClick={(event) => handleProjectLinkClick(event, "github")}
				className="inline-flex shrink-0 items-center gap-1 rounded-sm text-xs text-muted-foreground transition-colors duration-150 ease-out outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60"
			>
				<span>{githubLabel}</span>
				<ArrowUpRightIcon className="size-3 shrink-0" aria-hidden="true" />
			</a>

			<a
				href={PROJECT_LINK_URLS.support}
				target="_blank"
				rel="noopener noreferrer"
				onClick={(event) => handleProjectLinkClick(event, "support")}
				className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-border bg-muted/40 px-2 py-0.5 text-xs font-medium text-muted-foreground transition-[color,background-color,border-color,transform] duration-150 ease-out outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60 active:scale-[0.97] motion-reduce:active:scale-100"
			>
				<CoffeeIcon className="size-3 shrink-0" aria-hidden="true" />
				<span>Buy me a coffee</span>
			</a>
		</div>
	);
}
