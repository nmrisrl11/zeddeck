import { memo } from "react";
import { CheckIcon, CopyIcon, ShieldBanIcon, ShieldCheckIcon } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { TableCell, TableRow } from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { DeviceNicknameEditor } from "@/features/devices/device-nickname-editor";
import { areParentalRulesEqual } from "@/features/parental/parental-schedule";
import {
	areWlanRulesEqual,
	formatDeviceBlockTooltip,
	isDeviceBlockedByAny,
} from "@/features/parental/wlan-mac-helpers";
import { formatSignalStrength, getDeviceInterfaceMeta } from "@/lib/device-display";
import { cn } from "@/lib/utils";
import type { ConnectedDevice, ParentalControlRule, WlanMacFilterRule } from "@/types/router";

export interface DeviceRowProps {
	device: ConnectedDevice;
	nickname: string | undefined;
	parentalRule: ParentalControlRule | undefined;
	wlanBanRules: readonly WlanMacFilterRule[] | undefined;
	isIpCopied: boolean;
	isMacCopied: boolean;
	onSaveNickname: (macAddress: string, nextLabel: string) => void;
	onCopy: (key: string, text: string) => Promise<boolean>;
	onToggleBlock: (
		d: ConnectedDevice,
		p: ParentalControlRule | undefined,
		w: readonly WlanMacFilterRule[] | undefined,
	) => void;
}

function CopyableAddress(props: {
	value: string;
	copyKey: string;
	label: "IP" | "MAC";
	isCopied: boolean;
	toneClass: string;
	onCopy: (key: string, text: string) => Promise<boolean>;
}) {
	const { value, copyKey, label, isCopied, toneClass, onCopy } = props;
	if (!value) {
		return <span className={cn("font-mono text-xs tabular-nums", toneClass)}>—</span>;
	}
	return (
		<div className="flex min-w-0 items-center gap-1">
			<span
				title={value}
				className={cn("max-w-40 truncate font-mono text-xs tabular-nums", toneClass)}
			>
				{value}
			</span>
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

function areDeviceRowPropsEqual(a: DeviceRowProps, b: DeviceRowProps): boolean {
	const p = a.device;
	const n = b.device;
	return (
		a.nickname === b.nickname &&
		a.isIpCopied === b.isIpCopied &&
		a.isMacCopied === b.isMacCopied &&
		a.onSaveNickname === b.onSaveNickname &&
		a.onCopy === b.onCopy &&
		a.onToggleBlock === b.onToggleBlock &&
		areParentalRulesEqual(a.parentalRule, b.parentalRule) &&
		areWlanRulesEqual(a.wlanBanRules, b.wlanBanRules) &&
		p.id === n.id &&
		p.hostname === n.hostname &&
		p.ipAddress === n.ipAddress &&
		p.macAddress === n.macAddress &&
		p.interface === n.interface &&
		p.ssidName === n.ssidName &&
		p.lanPort === n.lanPort &&
		p.signalStrength === n.signalStrength
	);
}

export const DeviceRow = memo(function DeviceRow(props: DeviceRowProps) {
	const {
		device,
		nickname,
		parentalRule,
		wlanBanRules,
		isIpCopied,
		isMacCopied,
		onSaveNickname,
		onCopy,
		onToggleBlock,
	} = props;
	const interfaceMeta = getDeviceInterfaceMeta(device.interface);
	const signal = formatSignalStrength(device.signalStrength);
	const subInterface =
		device.interface === "lan" ? device.lanPort?.trim() : device.ssidName?.trim();
	const isBlocked = isDeviceBlockedByAny(parentalRule, wlanBanRules);
	const displayName = nickname || device.hostname.trim() || device.macAddress || "this device";

	return (
		<TableRow className="border-border hover:bg-muted/40">
			<TableCell className="max-w-52 min-w-40 px-3 py-2.5 whitespace-normal">
				<DeviceNicknameEditor
					macAddress={device.macAddress}
					hostname={device.hostname}
					nickname={nickname}
					onSave={onSaveNickname}
				/>
			</TableCell>
			<TableCell className="px-3 py-2.5">
				<div className="min-w-0 space-y-0.5">
					<div className="flex min-w-0 items-center gap-1.5">
						<Badge
							variant="outline"
							className={cn(
								"shrink-0 rounded-md font-mono text-[11px] font-medium",
								interfaceMeta.badgeClass,
							)}
						>
							{interfaceMeta.label}
						</Badge>
						{device.interface === "lan" && subInterface ? (
							<span
								className="max-w-24 truncate font-mono text-xs text-muted-foreground"
								title={subInterface}
							>
								{subInterface}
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
					{device.interface !== "lan" && subInterface ? (
						<p
							className="max-w-32 truncate font-mono text-xs text-muted-foreground"
							title={subInterface}
						>
							{subInterface}
						</p>
					) : null}
				</div>
			</TableCell>
			<TableCell className="px-3 py-2.5">
				<CopyableAddress
					value={device.ipAddress}
					copyKey={`ip:${device.id}`}
					label="IP"
					isCopied={isIpCopied}
					toneClass="text-foreground"
					onCopy={onCopy}
				/>
			</TableCell>
			<TableCell className="px-3 py-2.5">
				<CopyableAddress
					value={device.macAddress}
					copyKey={`mac:${device.id}`}
					label="MAC"
					isCopied={isMacCopied}
					toneClass="text-muted-foreground"
					onCopy={onCopy}
				/>
			</TableCell>
			<TableCell className="px-3 py-2.5 text-right">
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
					{device.macAddress.trim() ? (
						<Tooltip>
							<TooltipTrigger asChild>
								<Button
									type="button"
									variant="outline"
									size="xs"
									aria-label={isBlocked ? `Unblock ${displayName}` : `Block ${displayName}`}
									onClick={() => onToggleBlock(device, parentalRule, wlanBanRules)}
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
								{formatDeviceBlockTooltip(parentalRule, wlanBanRules)}
							</TooltipContent>
						</Tooltip>
					) : null}
				</div>
			</TableCell>
		</TableRow>
	);
}, areDeviceRowPropsEqual);
