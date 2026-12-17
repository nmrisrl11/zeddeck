import { useId } from "react";
import { ChevronDownIcon, LaptopIcon } from "lucide-react";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import { getDeviceLabel } from "@/lib/device-labels";
import { cn } from "@/lib/utils";
import { stripControlChars } from "@/lib/validators";
import type { ConnectedDevice } from "@/types/router";

export interface PortForwardingDevicePickerProps {
	devices: readonly ConnectedDevice[];
	deviceLabels: Record<string, string>;
	selectedIp: string;
	disabled: boolean;
	onPickIp: (ipAddress: string) => void;
}

export function PortForwardingDevicePicker({
	devices,
	deviceLabels,
	selectedIp,
	disabled,
	onPickIp,
}: PortForwardingDevicePickerProps) {
	const triggerId = useId();
	const seenIps = new Set<string>();
	const selectableDevices: ConnectedDevice[] = [];
	for (const device of devices) {
		const ip = device.ipAddress.trim();
		if (ip.length === 0 || seenIps.has(ip)) continue;
		seenIps.add(ip);
		selectableDevices.push(device);
	}
	if (selectableDevices.length === 0) return null;

	const matchedValue = seenIps.has(selectedIp.trim()) ? selectedIp.trim() : "";

	return (
		<div className="space-y-1.5">
			<Label htmlFor={triggerId} className="text-xs font-medium text-muted-foreground">
				Quick-pick connected device IP
			</Label>
			<Select value={matchedValue} disabled={disabled} onValueChange={onPickIp}>
				<SelectTrigger id={triggerId} size="sm" className="w-full text-xs">
					<SelectValue placeholder="Choose a connected LAN device…" />
				</SelectTrigger>
				<SelectContent>
					{selectableDevices.map((device) => {
						const nickname = getDeviceLabel(deviceLabels, device.macAddress);
						const label = nickname || device.hostname.trim() || device.macAddress;
						const ip = device.ipAddress.trim();
						return (
							<SelectItem key={device.id} value={ip} className="text-xs">
								<LaptopIcon
									className="size-3.5 shrink-0 text-muted-foreground"
									aria-hidden="true"
								/>
								<span className="max-w-52 truncate font-medium">{label}</span>
								<span className="ml-auto shrink-0 font-mono text-[11px] text-muted-foreground tabular-nums">
									{ip}
								</span>
							</SelectItem>
						);
					})}
				</SelectContent>
			</Select>
		</div>
	);
}

export interface RemoteHostRangeSectionProps {
	expanded: boolean;
	remoteHostStart: string;
	remoteHostEnd: string;
	error?: string;
	disabled: boolean;
	onToggleExpanded: () => void;
	onStartChange: (value: string) => void;
	onEndChange: (value: string) => void;
}

export function RemoteHostRangeSection({
	expanded,
	remoteHostStart,
	remoteHostEnd,
	error,
	disabled,
	onToggleExpanded,
	onStartChange,
	onEndChange,
}: RemoteHostRangeSectionProps) {
	const panelId = useId();
	const startId = useId();
	const endId = useId();
	const errorId = useId();
	const hasCustomRemote = remoteHostStart.trim().length > 0 || remoteHostEnd.trim().length > 0;

	return (
		<div className="rounded-lg border border-border bg-muted/20">
			<button
				type="button"
				disabled={disabled}
				aria-expanded={expanded}
				aria-controls={panelId}
				onClick={onToggleExpanded}
				className="flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-muted-foreground transition-colors duration-150 ease-out hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50"
			>
				<span>Remote Host IP Range (Optional)</span>
				<span className="flex items-center gap-1.5">
					<span className="font-mono text-[11px] text-muted-foreground tabular-nums">
						{hasCustomRemote ? "Restricted" : "Any (0.0.0.0)"}
					</span>
					<ChevronDownIcon
						className={cn(
							"size-3.5 shrink-0 transition-transform duration-150 ease-out",
							expanded && "rotate-180",
						)}
						aria-hidden="true"
					/>
				</span>
			</button>

			{expanded ? (
				<div id={panelId} className="space-y-2 border-t border-border px-3 py-2.5">
					<p className="text-xs text-muted-foreground">
						Leave blank or set both fields to <span className="font-mono">0.0.0.0</span> to allow
						connections from any external IP.
					</p>
					<div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
						<div className="space-y-1">
							<Label htmlFor={startId} className="text-xs text-muted-foreground">
								Start Remote IP
							</Label>
							<Input
								id={startId}
								type="text"
								value={remoteHostStart}
								disabled={disabled}
								placeholder="0.0.0.0"
								autoComplete="off"
								spellCheck={false}
								aria-invalid={Boolean(error)}
								aria-describedby={error ? errorId : undefined}
								onChange={(event) => onStartChange(stripControlChars(event.target.value))}
								className="h-8 font-mono text-xs tabular-nums"
							/>
						</div>
						<div className="space-y-1">
							<Label htmlFor={endId} className="text-xs text-muted-foreground">
								End Remote IP
							</Label>
							<Input
								id={endId}
								type="text"
								value={remoteHostEnd}
								disabled={disabled}
								placeholder="0.0.0.0"
								autoComplete="off"
								spellCheck={false}
								aria-invalid={Boolean(error)}
								aria-describedby={error ? errorId : undefined}
								onChange={(event) => onEndChange(stripControlChars(event.target.value))}
								className="h-8 font-mono text-xs tabular-nums"
							/>
						</div>
					</div>
					{error ? (
						<p id={errorId} role="alert" className="text-xs text-destructive-text">
							{error}
						</p>
					) : null}
				</div>
			) : null}
		</div>
	);
}
