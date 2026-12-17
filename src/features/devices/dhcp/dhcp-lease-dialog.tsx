import { useId, useMemo, useState } from "react";
import { AlertCircleIcon, AlertTriangleIcon, LaptopIcon, Loader2Icon, PinIcon } from "lucide-react";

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
	createInitialDhcpLeaseDraft,
	type DhcpLeaseFormDraft,
	type DhcpLeaseFormErrors,
	type DhcpLeasePrefill,
	findDhcpLeaseConflict,
	validateDhcpLeaseDraft,
} from "@/features/devices/dhcp/dhcp-helpers";
import { getDeviceLabel, normalizeMac } from "@/lib/device-labels";
import { getRouterErrorGuidance } from "@/lib/formatters";
import { cn } from "@/lib/utils";
import {
	clampUtf8Bytes,
	countMacHexChars,
	formatMacAddressInput,
	getUtf8ByteLength,
	MAX_MAC_FORMATTED_LENGTH,
	MAX_MAC_HEX_LENGTH,
	MAX_RULE_NAME_BYTES,
	stripControlChars,
} from "@/lib/validators";
import type {
	ConnectedDevice,
	DhcpStaticLease,
	DhcpStaticLeasePayload,
	RouterErrorPayload,
} from "@/types/router";

export interface DhcpLeaseDialogProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	lease: DhcpStaticLease | null;
	prefill?: DhcpLeasePrefill | null;
	existingLeases: readonly DhcpStaticLease[];
	devices: readonly ConnectedDevice[];
	deviceLabels: Record<string, string>;
	onSave: (payload: DhcpStaticLeasePayload) => Promise<RouterErrorPayload | null>;
}

export function DhcpLeaseDialog({
	open,
	onOpenChange,
	lease,
	prefill,
	existingLeases,
	devices,
	deviceLabels,
	onSave,
}: DhcpLeaseDialogProps) {
	const isEditing = lease !== null;
	const [draft, setDraft] = useState<DhcpLeaseFormDraft>(() =>
		createInitialDhcpLeaseDraft(lease, prefill),
	);
	const [fieldErrors, setFieldErrors] = useState<DhcpLeaseFormErrors>({});
	const [submitError, setSubmitError] = useState<RouterErrorPayload | null>(null);
	const [isSaving, setIsSaving] = useState(false);

	const pickerId = useId();
	const nameId = useId();
	const nameErrorId = useId();
	const macId = useId();
	const macErrorId = useId();
	const ipId = useId();
	const ipErrorId = useId();

	const selectableDevices = useMemo(() => {
		const seenMacs = new Set<string>();
		const list: ConnectedDevice[] = [];
		for (const device of devices) {
			const mac = normalizeMac(device.macAddress);
			if (!mac || seenMacs.has(mac)) continue;
			seenMacs.add(mac);
			list.push(device);
		}
		return list;
	}, [devices]);

	const selectedDeviceMac = selectableDevices.some(
		(d) => normalizeMac(d.macAddress) === normalizeMac(draft.macAddress),
	)
		? normalizeMac(draft.macAddress)
		: "";

	const conflict = useMemo(
		() =>
			findDhcpLeaseConflict(
				{ id: draft.id, macAddress: draft.macAddress, ipAddress: draft.ipAddress },
				existingLeases,
			),
		[draft.id, draft.macAddress, draft.ipAddress, existingLeases],
	);

	const nameBytes = getUtf8ByteLength(draft.name.trim());
	const macHexCount = countMacHexChars(draft.macAddress);
	const errorGuidance = submitError ? getRouterErrorGuidance(submitError) : null;

	function updateDraft(patch: Partial<DhcpLeaseFormDraft>, clearKey?: keyof DhcpLeaseFormErrors) {
		setDraft((prev) => ({ ...prev, ...patch }));
		if (clearKey) setFieldErrors((prev) => ({ ...prev, [clearKey]: undefined }));
	}

	function handlePickDevice(macValue: string) {
		const device = selectableDevices.find((d) => normalizeMac(d.macAddress) === macValue);
		if (!device) return;
		const nickname = getDeviceLabel(deviceLabels, device.macAddress);
		const fallbackName = nickname || device.hostname.trim() || "LAN Device";
		setDraft((prev) => ({
			...prev,
			name: clampUtf8Bytes(stripControlChars(fallbackName), MAX_RULE_NAME_BYTES),
			macAddress: formatMacAddressInput(device.macAddress),
			ipAddress: device.ipAddress.trim() || prev.ipAddress,
		}));
		setFieldErrors({});
	}

	async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (isSaving) return;

		const checked = validateDhcpLeaseDraft(draft);
		if (!checked.valid) {
			setFieldErrors(checked.errors);
			return;
		}

		setFieldErrors({});
		setSubmitError(null);
		setIsSaving(true);
		const err = await onSave(checked.payload);
		if (err) {
			setSubmitError(err);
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
						<PinIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
						<span>{isEditing ? "Edit DHCP Reservation" : "Reserve Static IP"}</span>
					</DialogTitle>
					<DialogDescription className="text-sm text-muted-foreground">
						Bind a device MAC address to a fixed private LAN IPv4 address.
					</DialogDescription>
				</DialogHeader>

				<form onSubmit={(event) => void handleSubmit(event)} noValidate className="space-y-4">
					{selectableDevices.length > 0 ? (
						<div className="space-y-1.5">
							<Label htmlFor={pickerId} className="text-xs font-medium text-muted-foreground">
								Quick-pick connected device
							</Label>
							<Select
								value={selectedDeviceMac}
								disabled={isSaving}
								onValueChange={handlePickDevice}
							>
								<SelectTrigger id={pickerId} size="sm" className="w-full text-xs">
									<SelectValue placeholder="Choose a connected LAN device…" />
								</SelectTrigger>
								<SelectContent>
									{selectableDevices.map((device) => {
										const mac = normalizeMac(device.macAddress);
										const label =
											getDeviceLabel(deviceLabels, device.macAddress) ||
											device.hostname.trim() ||
											mac;
										return (
											<SelectItem key={device.id} value={mac} className="text-xs">
												<LaptopIcon
													className="size-3.5 shrink-0 text-muted-foreground"
													aria-hidden="true"
												/>
												<span className="max-w-52 truncate font-medium">{label}</span>
												<span className="ml-auto shrink-0 font-mono text-[11px] text-muted-foreground tabular-nums">
													{device.ipAddress}
												</span>
											</SelectItem>
										);
									})}
								</SelectContent>
							</Select>
						</div>
					) : null}

					<div className="space-y-1.5">
						<div className="flex items-center justify-between gap-2">
							<Label htmlFor={nameId} className="text-xs font-medium text-foreground">
								Device / Rule Name
							</Label>
							<span
								className={cn(
									"shrink-0 font-mono text-[11px] tabular-nums",
									nameBytes > MAX_RULE_NAME_BYTES || fieldErrors.name
										? "text-destructive-text"
										: "text-muted-foreground",
								)}
							>
								{nameBytes}/{MAX_RULE_NAME_BYTES}B
							</span>
						</div>
						<Input
							id={nameId}
							type="text"
							value={draft.name}
							maxLength={MAX_RULE_NAME_BYTES}
							disabled={isSaving}
							placeholder="e.g. Homelab NAS"
							autoComplete="off"
							aria-required="true"
							aria-invalid={Boolean(fieldErrors.name)}
							aria-describedby={fieldErrors.name ? nameErrorId : undefined}
							onChange={(event) =>
								updateDraft(
									{
										name: clampUtf8Bytes(
											stripControlChars(event.target.value),
											MAX_RULE_NAME_BYTES,
										),
									},
									"name",
								)
							}
							className="text-sm"
						/>
						{fieldErrors.name ? (
							<p id={nameErrorId} role="alert" className="text-xs text-destructive-text">
								{fieldErrors.name}
							</p>
						) : null}
					</div>

					<div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
						<div className="space-y-1.5">
							<div className="flex items-center justify-between gap-2">
								<Label htmlFor={macId} className="text-xs font-medium text-foreground">
									MAC Address
								</Label>
								<span
									className={cn(
										"shrink-0 font-mono text-[11px] tabular-nums",
										fieldErrors.macAddress ? "text-destructive-text" : "text-muted-foreground",
									)}
								>
									{macHexCount}/{MAX_MAC_HEX_LENGTH} hex
								</span>
							</div>
							<Input
								id={macId}
								type="text"
								value={draft.macAddress}
								maxLength={MAX_MAC_FORMATTED_LENGTH}
								disabled={isSaving}
								placeholder="AA:BB:CC:DD:EE:FF"
								autoComplete="off"
								spellCheck={false}
								aria-required="true"
								aria-invalid={Boolean(fieldErrors.macAddress)}
								aria-describedby={fieldErrors.macAddress ? macErrorId : undefined}
								onChange={(event) =>
									updateDraft(
										{ macAddress: formatMacAddressInput(event.target.value) },
										"macAddress",
									)
								}
								className="font-mono text-sm uppercase tabular-nums"
							/>
							{fieldErrors.macAddress ? (
								<p id={macErrorId} role="alert" className="text-xs text-destructive-text">
									{fieldErrors.macAddress}
								</p>
							) : null}
						</div>

						<div className="space-y-1.5">
							<Label htmlFor={ipId} className="text-xs font-medium text-foreground">
								Reserved LAN IP
							</Label>
							<Input
								id={ipId}
								type="text"
								value={draft.ipAddress}
								disabled={isSaving}
								placeholder="192.168.1.50"
								autoComplete="off"
								spellCheck={false}
								aria-required="true"
								aria-invalid={Boolean(fieldErrors.ipAddress)}
								aria-describedby={fieldErrors.ipAddress ? ipErrorId : undefined}
								onChange={(event) =>
									updateDraft({ ipAddress: stripControlChars(event.target.value) }, "ipAddress")
								}
								className="font-mono text-sm tabular-nums"
							/>
							{fieldErrors.ipAddress ? (
								<p id={ipErrorId} role="alert" className="text-xs text-destructive-text">
									{fieldErrors.ipAddress}
								</p>
							) : null}
						</div>
					</div>

					{conflict ? (
						<div className="border-t border-border/70 pt-3">
							<Alert variant="caution">
								<AlertTriangleIcon aria-hidden="true" />
								<AlertTitle>
									Duplicate {conflict.kind === "mac" ? "MAC address" : "LAN IP"} detected
								</AlertTitle>
								<AlertDescription>
									Already assigned to{" "}
									<span className="font-medium text-foreground">
										{conflict.lease.name.trim() || "Unnamed reservation"}
									</span>{" "}
									(<span className="font-mono tabular-nums">{conflict.lease.ipAddress}</span>).
								</AlertDescription>
							</Alert>
						</div>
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
								<span>{isEditing ? "Save Changes" : "Add Reservation"}</span>
							)}
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}
