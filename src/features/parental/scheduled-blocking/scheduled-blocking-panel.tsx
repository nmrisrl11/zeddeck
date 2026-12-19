import { useCallback, useMemo, useState } from "react";
import { AlertCircleIcon, PlusIcon, XIcon } from "lucide-react";

import {
	isUnsupportedFeatureError,
	UnsupportedCapabilityAlert,
} from "@/components/unsupported-capability-alert";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ParentalDeleteDialog } from "@/features/parental/scheduled-blocking/parental-delete-dialog";
import { ParentalEmptyCard } from "@/features/parental/scheduled-blocking/parental-dialog-parts";
import { ParentalRuleDialog } from "@/features/parental/scheduled-blocking/parental-rule-dialog";
import { ParentalRuleRow } from "@/features/parental/scheduled-blocking/parental-rule-row";
import {
	formatRuleCount,
	toParentalControlPayload,
} from "@/features/parental/scheduled-blocking/parental-schedule";
import { useCopyToClipboard } from "@/hooks/use-copy-to-clipboard";
import { getDeviceLabel, useDeviceLabels } from "@/lib/device-labels";
import { getRouterErrorGuidance } from "@/lib/formatters";
import { resolveRouterCapabilities } from "@/lib/router-capabilities";
import { useRouterStore } from "@/stores/router-store";
import type { ConnectedDevice, ParentalControlRule, RouterErrorPayload } from "@/types/router";

const EMPTY_RULES: readonly ParentalControlRule[] = [];
const EMPTY_DEVICES: readonly ConnectedDevice[] = [];

export function ScheduledBlockingPanel() {
	const routerInfo = useRouterStore((state) =>
		state.dashboard?.info
			? state.dashboard.info
			: state.connection.status === "connected"
				? state.connection.info
				: null,
	);
	const rules = useRouterStore((state) => state.dashboard?.parentalControls ?? EMPTY_RULES);
	const devices = useRouterStore((state) => state.dashboard?.devices ?? EMPTY_DEVICES);
	const saveParentalControl = useRouterStore((state) => state.saveParentalControl);
	const deleteParentalControl = useRouterStore((state) => state.deleteParentalControl);
	const setActiveView = useRouterStore((state) => state.setActiveView);

	const { labels } = useDeviceLabels();
	const { copiedKey, copy } = useCopyToClipboard();

	const [dialogOpen, setDialogOpen] = useState(false);
	const [dialogSession, setDialogSession] = useState(0);
	const [editingRule, setEditingRule] = useState<ParentalControlRule | null>(null);
	const [deletingRule, setDeletingRule] = useState<ParentalControlRule | null>(null);
	const [togglingRuleId, setTogglingRuleId] = useState<string | null>(null);
	const [inlineError, setInlineError] = useState<RouterErrorPayload | null>(null);

	const activeCount = useMemo(() => {
		let count = 0;
		for (const rule of rules) {
			if (rule.enabled) count += 1;
		}
		return count;
	}, [rules]);

	const capabilities = resolveRouterCapabilities(routerInfo);
	const isFeatureUnsupported =
		!capabilities.scheduledBlocking || isUnsupportedFeatureError(inlineError);
	const inlineErrorGuidance =
		inlineError && !isUnsupportedFeatureError(inlineError)
			? getRouterErrorGuidance(inlineError)
			: null;

	function handleOpenCreate() {
		setEditingRule(null);
		setDialogSession((prev) => prev + 1);
		setDialogOpen(true);
	}

	const handleOpenEdit = useCallback((rule: ParentalControlRule) => {
		setEditingRule(rule);
		setDialogSession((prev) => prev + 1);
		setDialogOpen(true);
	}, []);

	const handleRequestDelete = useCallback((rule: ParentalControlRule) => {
		setDeletingRule(rule);
	}, []);

	const handleToggleEnabled = useCallback(
		(rule: ParentalControlRule, nextEnabled: boolean) => {
			setTogglingRuleId(rule.id);
			setInlineError(null);

			void saveParentalControl(toParentalControlPayload(rule, { enabled: nextEnabled })).then(
				(error) => {
					if (error) setInlineError(error);
					setTogglingRuleId((current) => (current === rule.id ? null : current));
				},
			);
		},
		[saveParentalControl],
	);

	return (
		<div className="space-y-4">
			<div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3.5">
				<div className="min-w-0 space-y-0.5">
					<div className="flex flex-wrap items-baseline gap-2">
						<h2 className="text-sm font-semibold text-foreground">Scheduled Internet Blocking</h2>
						{!isFeatureUnsupported ? (
							<span className="font-mono text-xs text-muted-foreground tabular-nums">
								{formatRuleCount(rules.length)}
								{rules.length > 0 ? ` · ${activeCount} active` : ""}
							</span>
						) : null}
					</div>
					<p className="text-xs text-muted-foreground">
						Time-scheduled rules block internet access for Wi-Fi and wired LAN devices by MAC
						address.
					</p>
				</div>

				<Button
					type="button"
					size="sm"
					disabled={isFeatureUnsupported}
					onClick={handleOpenCreate}
					className="shrink-0"
				>
					<PlusIcon className="size-4" aria-hidden="true" />
					<span>Add Schedule</span>
				</Button>
			</div>

			{inlineErrorGuidance ? (
				<Alert variant="destructive" className="rounded-xl">
					<AlertCircleIcon className="size-4" aria-hidden="true" />
					<AlertTitle className="flex items-center justify-between gap-2">
						<span>{inlineErrorGuidance.title}</span>
						<Button
							type="button"
							variant="ghost"
							size="icon-xs"
							aria-label="Dismiss error"
							onClick={() => setInlineError(null)}
							className="shrink-0"
						>
							<XIcon className="size-3.5" aria-hidden="true" />
						</Button>
					</AlertTitle>
					<AlertDescription>{inlineErrorGuidance.description}</AlertDescription>
				</Alert>
			) : null}

			{isFeatureUnsupported ? (
				<UnsupportedCapabilityAlert
					feature="Scheduled Internet Blocking"
					adapterLabel={capabilities.adapterLabel}
					description={isUnsupportedFeatureError(inlineError) ? inlineError?.message : undefined}
				/>
			) : rules.length === 0 ? (
				<ParentalEmptyCard
					onAddRule={handleOpenCreate}
					onOpenDevices={() => setActiveView("devices")}
				/>
			) : (
				<Card className="gap-0 overflow-hidden rounded-xl border-border bg-card py-0 shadow-none">
					<Table>
						<TableHeader>
							<TableRow className="border-border hover:bg-transparent">
								<TableHead className="px-4 text-xs font-medium text-muted-foreground">
									Rule
								</TableHead>
								<TableHead className="px-4 text-xs font-medium text-muted-foreground">
									MAC Address
								</TableHead>
								<TableHead className="px-4 text-xs font-medium text-muted-foreground">
									Schedule
								</TableHead>
								<TableHead className="px-4 text-xs font-medium text-muted-foreground">
									Enabled
								</TableHead>
								<TableHead className="px-4 text-right text-xs font-medium text-muted-foreground">
									Actions
								</TableHead>
							</TableRow>
						</TableHeader>
						<TableBody>
							{rules.map((rule) => (
								<ParentalRuleRow
									key={rule.id}
									rule={rule}
									matchedNickname={getDeviceLabel(labels, rule.macAddress)}
									isMacCopied={copiedKey === `rule-mac:${rule.id}`}
									isToggling={togglingRuleId === rule.id}
									onCopyMac={copy}
									onToggleEnabled={handleToggleEnabled}
									onEdit={handleOpenEdit}
									onRequestDelete={handleRequestDelete}
								/>
							))}
						</TableBody>
					</Table>

					<div
						role="status"
						aria-live="polite"
						className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-muted/25 px-4 py-2 text-xs text-muted-foreground"
					>
						<span className="font-mono tabular-nums">
							{formatRuleCount(rules.length)} configured ({activeCount} active)
						</span>
						<span>Matched device nicknames are resolved locally by MAC address.</span>
					</div>
				</Card>
			)}

			<span className="sr-only" role="status" aria-live="polite">
				{copiedKey?.startsWith("rule-mac:") ? "MAC address copied to clipboard." : ""}
			</span>

			<ParentalRuleDialog
				key={`${editingRule?.id ?? "new"}-${dialogSession}`}
				open={dialogOpen}
				onOpenChange={setDialogOpen}
				rule={editingRule}
				devices={devices}
				deviceLabels={labels}
				onSave={saveParentalControl}
			/>

			<ParentalDeleteDialog
				rule={deletingRule}
				onOpenChange={(nextOpen) => !nextOpen && setDeletingRule(null)}
				onConfirmDelete={deleteParentalControl}
			/>
		</div>
	);
}
