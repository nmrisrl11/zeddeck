import { useState } from "react";
import {
	AlertCircleIcon,
	CheckCircle2Icon,
	Loader2Icon,
	PinIcon,
	ShieldBanIcon,
	ShieldCheckIcon,
	ZapIcon,
} from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogClose,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { DeviceDetailGrid } from "@/features/devices/details/device-detail-grid";
import {
	buildDeviceIdentityFields,
	buildDeviceLinkFields,
	buildDeviceTrafficFields,
} from "@/features/devices/details/device-metrics";
import { isDeviceBlockedByAny } from "@/features/parental";
import { useCopyToClipboard } from "@/hooks/use-copy-to-clipboard";
import { getDeviceInterfaceMeta } from "@/lib/device-display";
import { getRouterErrorGuidance } from "@/lib/formatters";
import { cn } from "@/lib/utils";
import type {
	ConnectedDevice,
	ParentalControlRule,
	RouterErrorPayload,
	WakeOnLanResult,
	WlanMacFilterRule,
} from "@/types/router";

export interface DeviceDetailsDialogProps {
	device: ConnectedDevice | null;
	nickname: string | undefined;
	parentalRule: ParentalControlRule | undefined;
	wlanBanRules: readonly WlanMacFilterRule[] | undefined;
	onOpenChange: (open: boolean) => void;
	onToggleBlock?: (
		device: ConnectedDevice,
		parentalRule: ParentalControlRule | undefined,
		wlanBanRules: readonly WlanMacFilterRule[] | undefined,
	) => void;
	onSendWakeOnLan: (
		macAddress: string,
		broadcastIp?: string | null,
	) => Promise<{ result: WakeOnLanResult | null; error: RouterErrorPayload | null }>;
	onReserveIp?: (device: ConnectedDevice, nickname: string | undefined) => void;
}

type WolState =
	| { readonly deviceId: string; readonly status: "sending" }
	| { readonly deviceId: string; readonly status: "sent"; readonly result: WakeOnLanResult }
	| { readonly deviceId: string; readonly status: "error"; readonly error: RouterErrorPayload }
	| null;

export function DeviceDetailsDialog({
	device,
	nickname,
	parentalRule,
	wlanBanRules,
	onOpenChange,
	onToggleBlock,
	onSendWakeOnLan,
	onReserveIp,
}: DeviceDetailsDialogProps) {
	const { copiedKey, copy } = useCopyToClipboard();
	const [wolState, setWolState] = useState<WolState>(null);

	if (!device) {
		return (
			<Dialog open={false} onOpenChange={onOpenChange}>
				<DialogContent />
			</Dialog>
		);
	}

	const interfaceMeta = getDeviceInterfaceMeta(device.interface);
	const isBlocked = isDeviceBlockedByAny(parentalRule, wlanBanRules);
	const trimmedHostname = device.hostname.trim();
	const displayName = nickname || trimmedHostname || "Unnamed device";
	const canMutateMac = device.macAddress.trim().length > 0;
	const canReserveIp = canMutateMac && device.ipAddress.trim().length > 0 && Boolean(onReserveIp);
	const activeWol = wolState?.deviceId === device.id ? wolState : null;
	const isSendingWol = activeWol?.status === "sending";
	const wolErrorGuidance =
		activeWol?.status === "error" ? getRouterErrorGuidance(activeWol.error) : null;

	async function handleSendWol() {
		if (!device || !canMutateMac || isSendingWol) return;
		const targetId = device.id;
		setWolState({ deviceId: targetId, status: "sending" });
		const { result, error } = await onSendWakeOnLan(device.macAddress);
		if (error) {
			setWolState({ deviceId: targetId, status: "error", error });
		} else if (result) {
			setWolState({ deviceId: targetId, status: "sent", result });
		} else {
			setWolState(null);
		}
	}

	return (
		<Dialog
			open={true}
			onOpenChange={(nextOpen) => {
				if (!nextOpen) setWolState(null);
				onOpenChange(nextOpen);
			}}
		>
			<DialogContent className="gap-4 p-5 sm:max-w-xl">
				<DialogHeader className="gap-1.5 pr-8 text-left">
					<div className="flex flex-wrap items-center gap-2">
						<DialogTitle className="max-w-full truncate text-base">{displayName}</DialogTitle>
						<Badge
							variant="outline"
							className={cn("shrink-0 font-mono text-[11px] font-medium", interfaceMeta.badgeClass)}
						>
							{interfaceMeta.label}
						</Badge>
						{isBlocked ? (
							<Badge variant="destructive" className="shrink-0 font-medium">
								<ShieldBanIcon className="size-3" aria-hidden="true" />
								<span>Blocked</span>
							</Badge>
						) : null}
					</div>
					<DialogDescription className="text-xs">
						{nickname && trimmedHostname && trimmedHostname !== nickname
							? `Hostname: ${trimmedHostname}`
							: "Live client identity, link telemetry, and local actions."}
					</DialogDescription>
				</DialogHeader>

				<div className="space-y-3.5">
					<DeviceDetailGrid
						title="Identity & Addressing"
						fields={buildDeviceIdentityFields(device, nickname)}
						copiedKey={copiedKey}
						onCopy={copy}
					/>
					<DeviceDetailGrid
						title="Link & Radio Telemetry"
						fields={buildDeviceLinkFields(device)}
						copiedKey={copiedKey}
						onCopy={copy}
					/>
					<DeviceDetailGrid
						title="Cumulative Traffic"
						fields={buildDeviceTrafficFields(device)}
						copiedKey={copiedKey}
						onCopy={copy}
					/>

					{activeWol?.status === "sent" ? (
						<div
							role="status"
							aria-live="polite"
							className="flex items-start gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs text-foreground"
						>
							<CheckCircle2Icon
								className="mt-0.5 size-3.5 shrink-0 text-status-online"
								aria-hidden="true"
							/>
							<span className="min-w-0 wrap-break-word">
								Magic packet sent to{" "}
								<span className="font-mono tabular-nums">{activeWol.result.macAddress}</span> via{" "}
								<span className="font-mono tabular-nums">{activeWol.result.broadcastAddress}</span>.
							</span>
						</div>
					) : null}

					{wolErrorGuidance ? (
						<Alert variant="destructive">
							<AlertCircleIcon aria-hidden="true" />
							<AlertTitle>{wolErrorGuidance.title}</AlertTitle>
							<AlertDescription>{wolErrorGuidance.description}</AlertDescription>
						</Alert>
					) : null}
				</div>

				<DialogFooter className="flex-wrap items-center justify-between gap-2 border-t border-border pt-3 sm:justify-between">
					<div className="flex flex-wrap items-center gap-2">
						{canMutateMac ? (
							<>
								<Button
									type="button"
									variant="outline"
									size="sm"
									disabled={isSendingWol}
									onClick={() => void handleSendWol()}
								>
									{isSendingWol ? (
										<Loader2Icon className="size-3.5 motion-safe:animate-spin" aria-hidden="true" />
									) : (
										<ZapIcon className="size-3.5" aria-hidden="true" />
									)}
									<span>{isSendingWol ? "Sending…" : "Wake-on-LAN"}</span>
								</Button>
								{canReserveIp && onReserveIp ? (
									<Button
										type="button"
										variant="outline"
										size="sm"
										onClick={() => {
											setWolState(null);
											onOpenChange(false);
											onReserveIp(device, nickname);
										}}
									>
										<PinIcon className="size-3.5" aria-hidden="true" />
										<span>Reserve IP</span>
									</Button>
								) : null}
								{onToggleBlock ? (
									<Button
										type="button"
										variant={isBlocked ? "outline" : "destructive-outline"}
										size="sm"
										onClick={() => {
											setWolState(null);
											onOpenChange(false);
											onToggleBlock(device, parentalRule, wlanBanRules);
										}}
									>
										{isBlocked ? (
											<ShieldCheckIcon className="size-3.5" aria-hidden="true" />
										) : (
											<ShieldBanIcon className="size-3.5" aria-hidden="true" />
										)}
										<span>{isBlocked ? "Unblock" : "Block"}</span>
									</Button>
								) : null}
							</>
						) : null}
					</div>
					<DialogClose asChild>
						<Button type="button" variant="outline" size="sm">
							Close
						</Button>
					</DialogClose>
				</DialogFooter>

				<span className="sr-only" role="status" aria-live="polite">
					{copiedKey ? "Value copied to clipboard." : ""}
				</span>
			</DialogContent>
		</Dialog>
	);
}
