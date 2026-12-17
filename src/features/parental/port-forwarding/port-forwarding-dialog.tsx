import { useId, useMemo, useState } from "react";
import { AlertCircleIcon, ArrowLeftRightIcon, Loader2Icon } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { PortForwardingCoreFields } from "@/features/parental/port-forwarding/port-forwarding-dialog-fields";
import {
	createInitialPortForwardingDraft,
	findPortForwardingConflict,
	formatRemoteHostRange,
	parsePortInput,
	type PortForwardingFormDraft,
	type PortForwardingFormErrors,
	validatePortForwardingDraft,
} from "@/features/parental/port-forwarding/port-forwarding-helpers";
import { PortForwardingConflictNotice } from "@/features/parental/port-forwarding/port-forwarding-notices";
import {
	PortForwardingDevicePicker,
	RemoteHostRangeSection,
} from "@/features/parental/port-forwarding/port-forwarding-remote-fields";
import { getRouterErrorGuidance } from "@/lib/formatters";
import { MAX_PORT_NUMBER, MIN_PORT_NUMBER } from "@/lib/validators";
import type {
	ConnectedDevice,
	PortForwardingPayload,
	PortForwardingRule,
	RouterErrorPayload,
} from "@/types/router";

export interface PortForwardingDialogProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	rule: PortForwardingRule | null;
	existingRules: readonly PortForwardingRule[];
	devices: readonly ConnectedDevice[];
	deviceLabels: Record<string, string>;
	onSave: (payload: PortForwardingPayload) => Promise<RouterErrorPayload | null>;
}

export function PortForwardingDialog({
	open,
	onOpenChange,
	rule,
	existingRules,
	devices,
	deviceLabels,
	onSave,
}: PortForwardingDialogProps) {
	const isEditing = rule !== null;
	const [draft, setDraft] = useState<PortForwardingFormDraft>(() =>
		createInitialPortForwardingDraft(rule),
	);
	const [internalTouched, setInternalTouched] = useState(isEditing);
	const [remoteExpanded, setRemoteExpanded] = useState(
		() => rule !== null && formatRemoteHostRange(rule.remoteHostStart, rule.remoteHostEnd) !== null,
	);
	const [fieldErrors, setFieldErrors] = useState<PortForwardingFormErrors>({});
	const [submitError, setSubmitError] = useState<RouterErrorPayload | null>(null);
	const [isSaving, setIsSaving] = useState(false);

	const enabledId = useId();
	const errorGuidance = submitError ? getRouterErrorGuidance(submitError) : null;

	const conflictingRule = useMemo(() => {
		const extStart = parsePortInput(draft.externalPortStart);
		const extEnd =
			draft.externalPortEnd.trim().length > 0 ? parsePortInput(draft.externalPortEnd) : extStart;
		if (
			!Number.isInteger(extStart) ||
			!Number.isInteger(extEnd) ||
			extStart < MIN_PORT_NUMBER ||
			extEnd > MAX_PORT_NUMBER ||
			extStart > extEnd
		) {
			return null;
		}
		return findPortForwardingConflict(
			{
				id: draft.id,
				protocol: draft.protocol,
				externalPortStart: extStart,
				externalPortEnd: extEnd,
			},
			existingRules,
		);
	}, [draft.id, draft.protocol, draft.externalPortStart, draft.externalPortEnd, existingRules]);

	function updateDraft(
		patch: Partial<PortForwardingFormDraft>,
		clearKey?: keyof PortForwardingFormErrors,
	) {
		setDraft((prev) => ({ ...prev, ...patch }));
		if (clearKey) setFieldErrors((prev) => ({ ...prev, [clearKey]: undefined }));
	}

	function updateExternalPort(field: "Start" | "End", value: string) {
		const extKey = field === "Start" ? "externalPortStart" : "externalPortEnd";
		const intKey = field === "Start" ? "internalPortStart" : "internalPortEnd";
		setDraft((prev) => ({
			...prev,
			[extKey]: value,
			...(!internalTouched ? { [intKey]: value } : {}),
		}));
		setFieldErrors((prev) => ({
			...prev,
			externalPorts: undefined,
			...(!internalTouched ? { internalPorts: undefined } : {}),
		}));
	}

	async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (isSaving) return;

		const checked = validatePortForwardingDraft(draft);
		if (!checked.valid) {
			setFieldErrors(checked.errors);
			if (checked.errors.remoteHost) setRemoteExpanded(true);
			return;
		}

		setFieldErrors({});
		setSubmitError(null);
		setIsSaving(true);
		const saveError = await onSave(checked.payload);
		if (saveError) {
			setSubmitError(saveError);
			setIsSaving(false);
			return;
		}
		setIsSaving(false);
		onOpenChange(false);
	}

	return (
		<Dialog open={open} onOpenChange={(nextOpen) => !isSaving && onOpenChange(nextOpen)}>
			<DialogContent
				showCloseButton={!isSaving}
				onEscapeKeyDown={(event) => isSaving && event.preventDefault()}
				onPointerDownOutside={(event) => isSaving && event.preventDefault()}
				className="max-h-[90vh] overflow-y-auto rounded-xl border-border bg-card sm:max-w-lg"
			>
				<DialogHeader>
					<DialogTitle className="flex items-center gap-2 text-base font-semibold text-foreground">
						<ArrowLeftRightIcon
							className="size-4 shrink-0 text-muted-foreground"
							aria-hidden="true"
						/>
						<span>{isEditing ? "Edit Port Forwarding Rule" : "Add Port Forwarding Rule"}</span>
					</DialogTitle>
					<DialogDescription className="text-sm text-muted-foreground">
						Forward inbound WAN traffic on a port or port range to a private LAN device.
					</DialogDescription>
				</DialogHeader>

				<form onSubmit={(event) => void handleSubmit(event)} noValidate className="space-y-4">
					<PortForwardingDevicePicker
						devices={devices}
						deviceLabels={deviceLabels}
						selectedIp={draft.internalClient}
						disabled={isSaving}
						onPickIp={(ipAddress) => updateDraft({ internalClient: ipAddress }, "internalClient")}
					/>

					<PortForwardingCoreFields
						draft={draft}
						errors={fieldErrors}
						disabled={isSaving}
						onNameChange={(name) => updateDraft({ name }, "name")}
						onProtocolChange={(protocol) => updateDraft({ protocol })}
						onInternalClientChange={(internalClient) =>
							updateDraft({ internalClient }, "internalClient")
						}
						onExternalStartChange={(value) => updateExternalPort("Start", value)}
						onExternalEndChange={(value) => updateExternalPort("End", value)}
						onInternalStartChange={(value) => {
							setInternalTouched(true);
							updateDraft({ internalPortStart: value }, "internalPorts");
						}}
						onInternalEndChange={(value) => {
							setInternalTouched(true);
							updateDraft({ internalPortEnd: value }, "internalPorts");
						}}
					/>

					<RemoteHostRangeSection
						expanded={remoteExpanded}
						remoteHostStart={draft.remoteHostStart}
						remoteHostEnd={draft.remoteHostEnd}
						error={fieldErrors.remoteHost}
						disabled={isSaving}
						onToggleExpanded={() => setRemoteExpanded((prev) => !prev)}
						onStartChange={(remoteHostStart) => updateDraft({ remoteHostStart }, "remoteHost")}
						onEndChange={(remoteHostEnd) => updateDraft({ remoteHostEnd }, "remoteHost")}
					/>

					<div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-muted/35 px-3 py-2.5">
						<Label
							htmlFor={enabledId}
							className="cursor-pointer text-xs font-medium text-foreground"
						>
							Enable rule on router
						</Label>
						<Switch
							id={enabledId}
							checked={draft.enabled}
							disabled={isSaving}
							onCheckedChange={(enabled) => updateDraft({ enabled })}
						/>
					</div>

					{conflictingRule ? (
						<PortForwardingConflictNotice conflictingRule={conflictingRule} />
					) : null}

					{errorGuidance ? (
						<Alert variant="destructive" className="rounded-lg">
							<AlertCircleIcon className="size-4" aria-hidden="true" />
							<AlertTitle>{errorGuidance.title}</AlertTitle>
							<AlertDescription>{errorGuidance.description}</AlertDescription>
						</Alert>
					) : null}

					<DialogFooter>
						<Button
							type="button"
							variant="outline"
							disabled={isSaving}
							onClick={() => onOpenChange(false)}
						>
							Cancel
						</Button>
						<Button type="submit" disabled={isSaving}>
							{isSaving ? (
								<>
									<Loader2Icon className="size-4 motion-safe:animate-spin" aria-hidden="true" />
									<span>Saving…</span>
								</>
							) : (
								<span>{isEditing ? "Save Changes" : "Add Rule"}</span>
							)}
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}
