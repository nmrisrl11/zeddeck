import { memo } from "react";
import { CheckIcon, CopyIcon, ShieldBanIcon, ShieldCheckIcon } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { TableCell, TableRow } from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { DeviceNicknameEditor } from "@/features/devices/device-nickname-editor";
import { areParentalRulesEqual } from "@/features/parental/parental-schedule";
import { formatSignalStrength, getDeviceInterfaceMeta } from "@/lib/device-display";
import { cn } from "@/lib/utils";
import type { ConnectedDevice, ParentalControlRule } from "@/types/router";

export interface DeviceRowProps {
	device: ConnectedDevice;
	nickname: string | undefined;
	parentalRule: ParentalControlRule | undefined;
	isIpCopied: boolean;
	isMacCopied: boolean;
	onSaveNickname: (macAddress: string, nextLabel: string) => void;
	onCopy: (key: string, text: string) => Promise<boolean>;
	onToggleBlock: (device: ConnectedDevice, rule: ParentalControlRule | undefined) => void;
}

function CopyableAddress({
	value,
	copyKey,
	label,
	isCopied,
	toneClass,
	onCopy,
}: {
	value: string;
	copyKey: string;
	label: "IP" | "MAC";
	isCopied: boolean;
	toneClass: string;
	onCopy: (key: string, text: string) => Promise<boolean>;
}) {
	if (!value) {
		return <span className={cn("font-mono text-xs tabular-nums sm:text-sm", toneClass)}>—</span>;
	}
	return (
		<div className="flex items-center gap-1.5">
			<span className={cn("font-mono text-xs tabular-nums sm:text-sm", toneClass)}>{value}</span>
			<Tooltip>
				<TooltipTrigger asChild>
					<Button
						type="button"
						variant="ghost"
						size="icon-xs"
						aria-label={`Copy ${label} address ${value}`}
						onClick={() => void onCopy(copyKey, value)}
						className="shrink-0 text-muted-foreground transition-colors duration-150 hover:text-foreground"
					>
						{isCopied ? (
							<CheckIcon className="size-3.5 text-primary" aria-hidden="true" />
						) : (
							<CopyIcon className="size-3.5" aria-hidden="true" />
						)}
					</Button>
				</TooltipTrigger>
				<TooltipContent side="top">{isCopied ? `Copied ${label}` : `Copy ${label}`}</TooltipContent>
			</Tooltip>
		</div>
	);
}

function areDeviceRowPropsEqual(prev: DeviceRowProps, next: DeviceRowProps): boolean {
	return (
		prev.nickname === next.nickname &&
		areParentalRulesEqual(prev.parentalRule, next.parentalRule) &&
		prev.isIpCopied === next.isIpCopied &&
		prev.isMacCopied === next.isMacCopied &&
		prev.onSaveNickname === next.onSaveNickname &&
		prev.onCopy === next.onCopy &&
		prev.onToggleBlock === next.onToggleBlock &&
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
	parentalRule,
	isIpCopied,
	isMacCopied,
	onSaveNickname,
	onCopy,
	onToggleBlock,
}: DeviceRowProps) {
	const interfaceMeta = getDeviceInterfaceMeta(device.interface);
	const signal = formatSignalStrength(device.signalStrength);
	const secondaryInterfaceLabel =
		device.interface === "lan" ? device.lanPort?.trim() : device.ssidName?.trim();
	const isBlocked = Boolean(parentalRule?.enabled);
	const displayName = nickname || device.hostname.trim() || device.macAddress || "this device";
	const hasMac = device.macAddress.trim().length > 0;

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
				<CopyableAddress
					value={device.ipAddress}
					copyKey={`ip:${device.id}`}
					label="IP"
					isCopied={isIpCopied}
					toneClass="text-foreground"
					onCopy={onCopy}
				/>
			</TableCell>

			<TableCell className="px-4 py-3">
				<CopyableAddress
					value={device.macAddress}
					copyKey={`mac:${device.id}`}
					label="MAC"
					isCopied={isMacCopied}
					toneClass="text-muted-foreground"
					onCopy={onCopy}
				/>
			</TableCell>

			<TableCell className="px-4 py-3 text-right">
				<div className="flex items-center justify-end gap-1.5">
					{isBlocked ? (
						<Badge
							variant="outline"
							className="shrink-0 rounded-md border-destructive/30 bg-destructive/10 text-[11px] font-medium text-destructive"
						>
							<ShieldBanIcon className="size-3" aria-hidden="true" />
							<span>Blocked</span>
						</Badge>
					) : null}
					{hasMac ? (
						<Tooltip>
							<TooltipTrigger asChild>
								<Button
									type="button"
									variant="outline"
									size="xs"
									aria-label={
										isBlocked
											? `Unblock internet access for ${displayName}`
											: `Block internet access for ${displayName}`
									}
									onClick={() => onToggleBlock(device, parentalRule)}
									className={cn(
										"shrink-0 border-border transition-colors duration-150",
										isBlocked
											? "text-foreground hover:border-primary/40 hover:bg-primary/10 hover:text-primary"
											: "text-muted-foreground hover:border-destructive/40 hover:bg-destructive/10 hover:text-destructive",
									)}
								>
									{isBlocked ? (
										<ShieldCheckIcon className="size-3" aria-hidden="true" />
									) : (
										<ShieldBanIcon className="size-3" aria-hidden="true" />
									)}
									<span>{isBlocked ? "Unblock" : "Block"}</span>
								</Button>
							</TooltipTrigger>
							<TooltipContent side="top">
								{isBlocked ? "Disable parental control rule" : "Block device internet access"}
							</TooltipContent>
						</Tooltip>
					) : null}
				</div>
			</TableCell>
		</TableRow>
	);
}, areDeviceRowPropsEqual);
