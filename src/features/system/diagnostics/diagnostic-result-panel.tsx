import { CheckIcon, CopyIcon, Trash2Icon } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useCopyToClipboard } from "@/hooks/use-copy-to-clipboard";
import type { DiagnosticKind, DiagnosticResult } from "@/types/router";

const TOOL_LABELS: Readonly<Record<DiagnosticKind, string>> = {
	gatewayLatency: "Gateway Latency",
	ping: "Ping",
	dnsLookup: "DNS Lookup",
	traceroute: "Traceroute",
};

export interface DiagnosticResultPanelProps {
	result: DiagnosticResult;
	disabled: boolean;
	onClear: () => void;
}

export function DiagnosticResultPanel({ result, disabled, onClear }: DiagnosticResultPanelProps) {
	const { copiedKey, copy } = useCopyToClipboard();
	const isCopied = copiedKey === "diagnostic-output";

	return (
		<div className="space-y-2.5 rounded-lg border border-border bg-muted/35 p-3.5">
			<div className="flex flex-wrap items-center justify-between gap-2">
				<div className="flex min-w-0 flex-wrap items-center gap-2">
					<Badge variant={result.success ? "status" : "destructive"}>
						{result.success ? "Succeeded" : "Failed"}
					</Badge>
					<span className="text-xs font-medium text-foreground">{TOOL_LABELS[result.kind]}</span>
					<span className="truncate font-mono text-xs text-muted-foreground tabular-nums">
						{result.target}
					</span>
					{result.latencyMs !== null ? (
						<Badge variant="outline" className="font-mono tabular-nums">
							{result.latencyMs.toFixed(1)} ms
						</Badge>
					) : null}
				</div>

				<div className="flex shrink-0 items-center gap-1.5">
					<Button
						type="button"
						variant="outline"
						size="xs"
						onClick={() => void copy("diagnostic-output", result.output)}
					>
						{isCopied ? (
							<>
								<CheckIcon className="size-3 text-status-online" aria-hidden="true" />
								<span>Copied</span>
							</>
						) : (
							<>
								<CopyIcon className="size-3" aria-hidden="true" />
								<span>Copy</span>
							</>
						)}
					</Button>
					<Button type="button" variant="outline" size="xs" disabled={disabled} onClick={onClear}>
						<Trash2Icon className="size-3" aria-hidden="true" />
						<span>Clear</span>
					</Button>
				</div>
			</div>

			<p className="text-xs text-muted-foreground">{result.summary}</p>

			<pre className="max-h-60 overflow-auto rounded-md border border-border bg-card p-3 font-mono text-xs leading-relaxed wrap-anywhere whitespace-pre-wrap text-foreground">
				{result.output}
			</pre>

			<span className="sr-only" role="status" aria-live="polite">
				{isCopied ? "Diagnostic output copied to clipboard." : ""}
			</span>
		</div>
	);
}
