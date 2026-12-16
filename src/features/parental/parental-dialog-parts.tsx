import {
	AlertTriangleIcon,
	LaptopIcon,
	PlusIcon,
	ShieldBanIcon,
	ShieldCheckIcon,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { ParentalFormDraft } from "@/features/parental/parental-rule-fields";
import {
	ALL_DAYS_MASK,
	ALWAYS_END_TIME,
	ALWAYS_START_TIME,
	isAlwaysBlockSchedule,
} from "@/features/parental/parental-schedule";
import type { ScheduleMode } from "@/features/parental/parental-schedule-fields";
import { getDeviceLabel, normalizeMac } from "@/lib/device-labels";
import { cn } from "@/lib/utils";
import type { ConnectedDevice, ParentalControlRule } from "@/types/router";

export function createInitialParentalDraft(rule: ParentalControlRule | null): ParentalFormDraft {
	const isAlways = rule ? isAlwaysBlockSchedule(rule.daysMask, rule.startTime, rule.endTime) : true;
	return {
		id: rule ? rule.id : null,
		name: rule?.name ?? "",
		macAddress: rule?.macAddress ?? "",
		enabled: rule?.enabled ?? true,
		scheduleMode: isAlways ? "always" : "custom",
		daysMask: rule?.daysMask ?? ALL_DAYS_MASK,
		startTime: rule?.startTime ?? ALWAYS_START_TIME,
		endTime: rule?.endTime ?? ALWAYS_END_TIME,
	};
}

export function applyScheduleMode(
	prev: ParentalFormDraft,
	nextMode: ScheduleMode,
): ParentalFormDraft {
	if (nextMode === "always") {
		return {
			...prev,
			scheduleMode: "always",
			daysMask: ALL_DAYS_MASK,
			startTime: ALWAYS_START_TIME,
			endTime: ALWAYS_END_TIME,
		};
	}

	const needsDefault = isAlwaysBlockSchedule(prev.daysMask, prev.startTime, prev.endTime);
	return {
		...prev,
		scheduleMode: "custom",
		startTime: needsDefault ? "22:00" : prev.startTime,
		endTime: needsDefault ? "23:59" : prev.endTime,
	};
}

export interface SelfBlockWarningProps {
	description: string;
}

export function SelfBlockWarning({ description }: SelfBlockWarningProps) {
	return (
		<div className="flex items-start gap-2.5 rounded-lg border border-band-24g/30 bg-band-24g/10 px-3 py-2.5 text-xs">
			<AlertTriangleIcon className="mt-0.5 size-4 shrink-0 text-band-24g" aria-hidden="true" />
			<div className="min-w-0 space-y-0.5">
				<p className="font-medium text-foreground">Avoid blocking your own computer</p>
				<p className="text-muted-foreground">{description}</p>
			</div>
		</div>
	);
}

export interface QuickDevicePickerProps {
	devices: readonly ConnectedDevice[];
	deviceLabels: Record<string, string>;
	selectedMac: string;
	disabled: boolean;
	onPickDevice: (device: ConnectedDevice) => void;
}

export function QuickDevicePicker({
	devices,
	deviceLabels,
	selectedMac,
	disabled,
	onPickDevice,
}: QuickDevicePickerProps) {
	if (devices.length === 0) {
		return null;
	}

	return (
		<div className="space-y-1.5">
			<span className="block text-xs font-medium text-muted-foreground">
				Quick-pick connected device
			</span>
			<div className="flex max-h-24 flex-wrap gap-1.5 overflow-y-auto rounded-lg border border-border bg-muted/25 p-2">
				{devices.map((device) => {
					const nickname = getDeviceLabel(deviceLabels, device.macAddress);
					const label = nickname || device.hostname.trim() || device.macAddress;
					const selected = selectedMac === normalizeMac(device.macAddress);

					return (
						<button
							key={device.id}
							type="button"
							disabled={disabled}
							aria-pressed={selected}
							title={`${label} (${device.macAddress})`}
							onClick={() => onPickDevice(device)}
							className={cn(
								"flex max-w-48 min-w-0 items-center gap-1.5 rounded-md border px-2 py-1 text-left text-xs transition-colors duration-150 outline-none focus-visible:ring-2 focus-visible:ring-ring/60 disabled:opacity-50",
								selected
									? "border-primary/40 bg-primary/15 text-foreground"
									: "border-border bg-card text-muted-foreground hover:text-foreground",
							)}
						>
							<span className="truncate font-medium">{label}</span>
						</button>
					);
				})}
			</div>
		</div>
	);
}

export function ParentalLoadingCard() {
	return (
		<Card className="flex flex-col items-center justify-center rounded-xl border-border bg-card px-6 py-12 text-center shadow-none">
			<div className="mb-3 flex size-10 items-center justify-center rounded-lg border border-border bg-muted text-muted-foreground">
				<ShieldBanIcon className="size-5" aria-hidden="true" />
			</div>
			<h2 className="text-sm font-semibold text-foreground">Loading access control rules…</h2>
			<p className="mt-1 max-w-sm text-xs text-muted-foreground">
				Fetching MAC-based parental control rules from your local gateway.
			</p>
		</Card>
	);
}

export interface ParentalEmptyCardProps {
	onAddRule: () => void;
	onOpenDevices: () => void;
}

export function ParentalEmptyCard({ onAddRule, onOpenDevices }: ParentalEmptyCardProps) {
	return (
		<Card className="flex flex-col items-center justify-center rounded-xl border-border bg-card px-6 py-12 text-center shadow-none">
			<div className="mb-3 flex size-10 items-center justify-center rounded-lg border border-border bg-muted text-muted-foreground">
				<ShieldCheckIcon className="size-5" aria-hidden="true" />
			</div>
			<h2 className="text-sm font-semibold text-foreground">No access control rules</h2>
			<p className="mt-1 max-w-md text-xs text-muted-foreground">
				All connected devices currently have unrestricted internet access. Add a MAC rule here or
				quick-block any active client from the Connected Devices list.
			</p>
			<div className="mt-4 flex flex-wrap items-center justify-center gap-2">
				<Button
					type="button"
					size="sm"
					onClick={onAddRule}
					className="transition-colors duration-150"
				>
					<PlusIcon className="size-4" aria-hidden="true" />
					<span>Add Rule</span>
				</Button>
				<Button
					type="button"
					variant="outline"
					size="sm"
					onClick={onOpenDevices}
					className="border-border transition-colors duration-150"
				>
					<LaptopIcon className="size-4" aria-hidden="true" />
					<span>Open Devices</span>
				</Button>
			</div>
		</Card>
	);
}
