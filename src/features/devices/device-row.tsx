import { memo } from "react";
import { CheckIcon, CopyIcon } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { TableCell, TableRow } from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { DeviceNicknameEditor } from "@/features/devices/device-nickname-editor";
import { formatSignalStrength, getDeviceInterfaceMeta } from "@/lib/device-display";
import { cn } from "@/lib/utils";
import type { ConnectedDevice } from "@/types/router";

export interface DeviceRowProps {
	device: ConnectedDevice;
	nickname: string | undefined;
	isIpCopied: boolean;
	isMacCopied: boolean;
	onSaveNickname: (macAddress: string, nextLabel: string) => void;
	onCopy: (key: string, text: string) => Promise<boolean>;
}

function areDeviceRowPropsEqual(prev: DeviceRowProps, next: DeviceRowProps): boolean {
	return (
		prev.nickname === next.nickname &&
		prev.isIpCopied === next.isIpCopied &&
		prev.isMacCopied === next.isMacCopied &&
		prev.onSaveNickname === next.onSaveNickname &&
		prev.onCopy === next.onCopy &&
		prev.device.id === next.device.id &&
		prev.device.hostname === next.device.hostname &&
		prev.device.ipAddress === next.device.ipAddress &&
		prev.device.macAddress === next.device.macAddress &&
		prev.device.interface === next.device.interface &&
		prev.device.ssidName === next.device.ssidName &&
		prev.device.lanPort === next.device.lanPort &&
		prev.device.signalStrength === next.device.signalStrength
	);
}

export const DeviceRow = memo(function DeviceRow({
	device,
	nickname,
	isIpCopied,
	isMacCopied,
	onSaveNickname,
	onCopy,
}: DeviceRowProps) {
	const interfaceMeta = getDeviceInterfaceMeta(device.interface);
	const signal = formatSignalStrength(device.signalStrength);
	const secondaryInterfaceLabel =
		device.interface === "lan" ? device.lanPort?.trim() : device.ssidName?.trim();

	const ipCopyKey = `ip:${device.id}`;
	const macCopyKey = `mac:${device.id}`;

	return (
		<TableRow className="border-border hover:bg-muted/40">
			<TableCell className="max-w-72 min-w-52 px-4 py-3 whitespace-normal">
				<DeviceNicknameEditor
					macAddress={device.macAddress}
					hostname={device.hostname}
					nickname={nickname}
					onSave={onSaveNickname}
				/>
			</TableCell>

			<TableCell className="px-4 py-3">
				<div className="flex min-w-0 items-center gap-2">
					<Badge
						variant="outline"
						className={cn(
							"shrink-0 rounded-md font-mono text-[11px] font-medium",
							interfaceMeta.badgeClass,
						)}
					>
						{interfaceMeta.label}
					</Badge>

					{secondaryInterfaceLabel ? (
						<span
							className="max-w-36 truncate font-mono text-xs text-muted-foreground"
							title={secondaryInterfaceLabel}
						>
							{secondaryInterfaceLabel}
						</span>
					) : null}

					{signal ? (
						<span
							className="shrink-0 font-mono text-xs text-muted-foreground tabular-nums"
							title={`${signal.label} signal (${signal.text})`}
						>
							{signal.text}
						</span>
					) : null}
				</div>
			</TableCell>

			<TableCell className="px-4 py-3">
				<div className="flex items-center gap-1.5">
					<span className="font-mono text-xs text-foreground tabular-nums sm:text-sm">
						{device.ipAddress || "—"}
					</span>
					{device.ipAddress ? (
						<Tooltip>
							<TooltipTrigger asChild>
								<Button
									type="button"
									variant="ghost"
									size="icon-xs"
									aria-label={`Copy IP address ${device.ipAddress}`}
									onClick={() => void onCopy(ipCopyKey, device.ipAddress)}
									className="shrink-0 text-muted-foreground transition-colors duration-150 hover:text-foreground"
								>
									{isIpCopied ? (
										<CheckIcon className="size-3.5 text-primary" aria-hidden="true" />
									) : (
										<CopyIcon className="size-3.5" aria-hidden="true" />
									)}
								</Button>
							</TooltipTrigger>
							<TooltipContent side="top">{isIpCopied ? "Copied IP" : "Copy IP"}</TooltipContent>
						</Tooltip>
					) : null}
				</div>
			</TableCell>

			<TableCell className="px-4 py-3">
				<div className="flex items-center gap-1.5">
					<span className="font-mono text-xs text-muted-foreground tabular-nums sm:text-sm">
						{device.macAddress || "—"}
					</span>
					{device.macAddress ? (
						<Tooltip>
							<TooltipTrigger asChild>
								<Button
									type="button"
									variant="ghost"
									size="icon-xs"
									aria-label={`Copy MAC address ${device.macAddress}`}
									onClick={() => void onCopy(macCopyKey, device.macAddress)}
									className="shrink-0 text-muted-foreground transition-colors duration-150 hover:text-foreground"
								>
									{isMacCopied ? (
										<CheckIcon className="size-3.5 text-primary" aria-hidden="true" />
									) : (
										<CopyIcon className="size-3.5" aria-hidden="true" />
									)}
								</Button>
							</TooltipTrigger>
							<TooltipContent side="top">{isMacCopied ? "Copied MAC" : "Copy MAC"}</TooltipContent>
						</Tooltip>
					) : null}
				</div>
			</TableCell>
		</TableRow>
	);
}, areDeviceRowPropsEqual);
