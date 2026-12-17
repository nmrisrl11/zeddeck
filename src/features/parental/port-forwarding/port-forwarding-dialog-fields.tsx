import { useId } from "react";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import {
	PORT_FORWARDING_PROTOCOL_OPTIONS,
	type PortForwardingFormDraft,
	type PortForwardingFormErrors,
} from "@/features/parental/port-forwarding/port-forwarding-helpers";
import { cn } from "@/lib/utils";
import {
	clampUtf8Bytes,
	getUtf8ByteLength,
	MAX_PORT_FORWARDING_NAME_BYTES,
	stripControlChars,
} from "@/lib/validators";
import type { PortForwardingProtocol } from "@/types/router";

const NON_DIGITS_GLOBAL = /\D+/g;

function sanitizePortDigits(raw: string): string {
	return raw.replace(NON_DIGITS_GLOBAL, "").slice(0, 5);
}

interface PortPairFieldProps {
	label: string;
	scopeLabel: string;
	startValue: string;
	endValue: string;
	error?: string;
	disabled: boolean;
	onStartChange: (value: string) => void;
	onEndChange: (value: string) => void;
}

function PortPairField({
	label,
	scopeLabel,
	startValue,
	endValue,
	error,
	disabled,
	onStartChange,
	onEndChange,
}: PortPairFieldProps) {
	const startId = useId();
	const endId = useId();
	const errorId = useId();

	return (
		<div className="space-y-1.5">
			<Label htmlFor={startId} className="text-xs font-medium text-foreground">
				{label}
			</Label>
			<div className="grid grid-cols-2 gap-2">
				<Input
					id={startId}
					type="text"
					inputMode="numeric"
					value={startValue}
					disabled={disabled}
					placeholder="From"
					aria-label={`${scopeLabel} start port`}
					aria-required="true"
					aria-invalid={Boolean(error)}
					aria-describedby={error ? errorId : undefined}
					onChange={(event) => onStartChange(sanitizePortDigits(event.target.value))}
					className="font-mono text-sm tabular-nums"
				/>
				<Input
					id={endId}
					type="text"
					inputMode="numeric"
					value={endValue}
					disabled={disabled}
					placeholder="To (opt.)"
					aria-label={`${scopeLabel} end port (optional)`}
					aria-invalid={Boolean(error)}
					aria-describedby={error ? errorId : undefined}
					onChange={(event) => onEndChange(sanitizePortDigits(event.target.value))}
					className="font-mono text-sm tabular-nums"
				/>
			</div>
			{error ? (
				<p id={errorId} role="alert" className="text-xs text-destructive-text">
					{error}
				</p>
			) : null}
		</div>
	);
}

export interface PortForwardingCoreFieldsProps {
	draft: PortForwardingFormDraft;
	errors: PortForwardingFormErrors;
	disabled: boolean;
	onNameChange: (value: string) => void;
	onProtocolChange: (value: PortForwardingProtocol) => void;
	onInternalClientChange: (value: string) => void;
	onExternalStartChange: (value: string) => void;
	onExternalEndChange: (value: string) => void;
	onInternalStartChange: (value: string) => void;
	onInternalEndChange: (value: string) => void;
}

export function PortForwardingCoreFields({
	draft,
	errors,
	disabled,
	onNameChange,
	onProtocolChange,
	onInternalClientChange,
	onExternalStartChange,
	onExternalEndChange,
	onInternalStartChange,
	onInternalEndChange,
}: PortForwardingCoreFieldsProps) {
	const nameId = useId();
	const nameErrorId = useId();
	const protocolId = useId();
	const ipId = useId();
	const ipErrorId = useId();

	const nameBytes = getUtf8ByteLength(draft.name.trim());

	return (
		<div className="space-y-3.5">
			<div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
				<div className="space-y-1.5">
					<div className="flex items-center justify-between gap-2">
						<Label htmlFor={nameId} className="text-xs font-medium text-foreground">
							Rule Name
						</Label>
						<span
							title={`${nameBytes} of ${MAX_PORT_FORWARDING_NAME_BYTES} UTF-8 bytes`}
							className={cn(
								"shrink-0 font-mono text-[11px] tabular-nums",
								nameBytes > MAX_PORT_FORWARDING_NAME_BYTES || errors.name
									? "text-destructive-text"
									: "text-muted-foreground",
							)}
						>
							{nameBytes}/{MAX_PORT_FORWARDING_NAME_BYTES}B
						</span>
					</div>
					<Input
						id={nameId}
						type="text"
						value={draft.name}
						maxLength={MAX_PORT_FORWARDING_NAME_BYTES}
						disabled={disabled}
						placeholder="e.g. Home Server"
						autoComplete="off"
						aria-required="true"
						aria-invalid={Boolean(errors.name)}
						aria-describedby={errors.name ? nameErrorId : undefined}
						onChange={(event) =>
							onNameChange(
								clampUtf8Bytes(
									stripControlChars(event.target.value),
									MAX_PORT_FORWARDING_NAME_BYTES,
								),
							)
						}
						className="text-sm"
					/>
					{errors.name ? (
						<p id={nameErrorId} role="alert" className="text-xs text-destructive-text">
							{errors.name}
						</p>
					) : null}
				</div>

				<div className="space-y-1.5">
					<Label htmlFor={protocolId} className="text-xs font-medium text-foreground">
						Protocol
					</Label>
					<Select
						value={draft.protocol}
						disabled={disabled}
						onValueChange={(value) => onProtocolChange(value as PortForwardingProtocol)}
					>
						<SelectTrigger id={protocolId} className="w-full text-sm">
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							{PORT_FORWARDING_PROTOCOL_OPTIONS.map((option) => (
								<SelectItem key={option.value} value={option.value}>
									{option.label}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
				</div>
			</div>

			<div className="space-y-1.5">
				<Label htmlFor={ipId} className="text-xs font-medium text-foreground">
					LAN Client IP
				</Label>
				<Input
					id={ipId}
					type="text"
					value={draft.internalClient}
					disabled={disabled}
					placeholder="192.168.1.50"
					autoComplete="off"
					spellCheck={false}
					aria-required="true"
					aria-invalid={Boolean(errors.internalClient)}
					aria-describedby={errors.internalClient ? ipErrorId : undefined}
					onChange={(event) => onInternalClientChange(stripControlChars(event.target.value))}
					className="font-mono text-sm tabular-nums"
				/>
				{errors.internalClient ? (
					<p id={ipErrorId} role="alert" className="text-xs text-destructive-text">
						{errors.internalClient}
					</p>
				) : null}
			</div>

			<div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
				<PortPairField
					label="External Port (WAN)"
					scopeLabel="External"
					startValue={draft.externalPortStart}
					endValue={draft.externalPortEnd}
					error={errors.externalPorts}
					disabled={disabled}
					onStartChange={onExternalStartChange}
					onEndChange={onExternalEndChange}
				/>
				<PortPairField
					label="Internal Port (LAN)"
					scopeLabel="Internal"
					startValue={draft.internalPortStart}
					endValue={draft.internalPortEnd}
					error={errors.internalPorts}
					disabled={disabled}
					onStartChange={onInternalStartChange}
					onEndChange={onInternalEndChange}
				/>
			</div>
		</div>
	);
}
