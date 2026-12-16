import { useState } from "react";
import {
	AlertTriangleIcon,
	DownloadIcon,
	EyeIcon,
	EyeOffIcon,
	Loader2Icon,
	QrCodeIcon,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import {
	buildWifiQrFilename,
	buildWifiQrPayload,
	isOpenWifiSecurity,
	useLocalWifiQrDataUrl,
} from "@/features/wifi/wifi-qr";
import { getWifiBandMeta } from "@/lib/device-display";
import { cn } from "@/lib/utils";
import type { WifiNetwork } from "@/types/router";

export interface WifiQrDialogProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	network: WifiNetwork;
}

export function WifiQrDialog({ open, onOpenChange, network }: WifiQrDialogProps) {
	const [showPassword, setShowPassword] = useState(false);

	const bandMeta = getWifiBandMeta(network.band);
	const trimmedSsid = network.ssid.trim();
	const password = network.password ?? "";
	const isOpenSecurity = isOpenWifiSecurity(network.securityMode);
	const missingSecuredPassword = !isOpenSecurity && password.length === 0;
	const payload =
		trimmedSsid.length > 0 && !missingSecuredPassword ? buildWifiQrPayload(network) : "";
	const { dataUrl, error } = useLocalWifiQrDataUrl(open, payload);

	function handleOpenChange(nextOpen: boolean) {
		if (!nextOpen) {
			setShowPassword(false);
		}
		onOpenChange(nextOpen);
	}

	function handleDownloadPng() {
		if (!dataUrl) {
			return;
		}
		const link = document.createElement("a");
		link.href = dataUrl;
		link.download = buildWifiQrFilename(trimmedSsid, network.band);
		link.click();
	}

	return (
		<Dialog open={open} onOpenChange={handleOpenChange}>
			<DialogContent className="rounded-xl border-border bg-card sm:max-w-md">
				<DialogHeader>
					<DialogTitle className="flex items-center gap-2 text-base font-semibold text-foreground">
						<QrCodeIcon className={cn("size-4 shrink-0", bandMeta.textClass)} aria-hidden="true" />
						<span>Share Wi-Fi via QR Code</span>
					</DialogTitle>
					<DialogDescription className="text-sm text-muted-foreground">
						Scan with a phone camera to join immediately. Generated 100% locally offline.
					</DialogDescription>
				</DialogHeader>

				<div className="space-y-4">
					{missingSecuredPassword ? (
						<div className="flex items-start gap-2.5 rounded-lg border border-band-24g/30 bg-band-24g/10 px-3.5 py-3 text-xs">
							<AlertTriangleIcon
								className="mt-0.5 size-4 shrink-0 text-band-24g"
								aria-hidden="true"
							/>
							<p className="min-w-0 text-muted-foreground">
								Your router did not expose the passphrase for this secured SSID. Save a passphrase
								first to generate a scannable QR code.
							</p>
						</div>
					) : error ? (
						<div
							role="alert"
							className="rounded-lg border border-destructive/40 bg-destructive/10 px-3.5 py-3 text-xs text-destructive"
						>
							{error}
						</div>
					) : (
						<div className="flex justify-center">
							<div className="rounded-xl border border-white/10 bg-white p-3.5">
								{dataUrl ? (
									<img
										src={dataUrl}
										alt={`Wi-Fi QR code for ${trimmedSsid || bandMeta.longLabel}`}
										className="block size-48 rounded-xs"
									/>
								) : (
									<div
										aria-label="Generating QR code"
										className="flex size-48 items-center justify-center text-background"
									>
										<Loader2Icon className="size-6 motion-safe:animate-spin" aria-hidden="true" />
									</div>
								)}
							</div>
						</div>
					)}

					<div className="divide-y divide-border rounded-lg border border-border bg-muted/30 text-xs">
						<div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
							<span className="shrink-0 text-muted-foreground">Network</span>
							<div className="flex min-w-0 items-center gap-1.5">
								<Badge
									variant="outline"
									className={cn("shrink-0 rounded-md font-mono text-xs", bandMeta.badgeClass)}
								>
									{bandMeta.label}
								</Badge>
								<span
									title={trimmedSsid}
									className="min-w-0 truncate font-mono leading-normal font-medium text-foreground"
								>
									{trimmedSsid || "Unnamed SSID"}
								</span>
							</div>
						</div>

						<div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
							<span className="shrink-0 text-muted-foreground">Security</span>
							<div className="flex min-w-0 items-center gap-1.5">
								<span className="truncate font-mono text-foreground">
									{network.securityMode.trim() || (isOpenSecurity ? "Open" : "WPA/WPA2")}
								</span>
								{network.hidden ? (
									<Badge variant="outline" className="shrink-0 rounded-md text-xs">
										Hidden
									</Badge>
								) : null}
							</div>
						</div>

						{!isOpenSecurity && password.length > 0 ? (
							<div className="flex items-center justify-between gap-3 px-3.5 py-2">
								<span className="shrink-0 text-muted-foreground">Password</span>
								<div className="flex min-w-0 items-center gap-1.5">
									<span className="min-w-0 font-mono wrap-anywhere text-foreground">
										{showPassword ? password : "••••••••••••"}
									</span>
									<Button
										type="button"
										variant="ghost"
										size="icon-xs"
										aria-label={showPassword ? "Hide Wi-Fi password" : "Reveal Wi-Fi password"}
										aria-pressed={showPassword}
										onClick={() => setShowPassword((prev) => !prev)}
										className="shrink-0 text-muted-foreground transition-colors duration-150 hover:text-foreground"
									>
										{showPassword ? (
											<EyeOffIcon className="size-3.5" aria-hidden="true" />
										) : (
											<EyeIcon className="size-3.5" aria-hidden="true" />
										)}
									</Button>
								</div>
							</div>
						) : null}
					</div>
				</div>

				<DialogFooter>
					<Button
						type="button"
						variant="outline"
						onClick={() => handleOpenChange(false)}
						className="transition-colors duration-150"
					>
						Close
					</Button>
					<Button
						type="button"
						disabled={!dataUrl}
						onClick={handleDownloadPng}
						className="transition-colors duration-150"
					>
						<DownloadIcon className="size-4" aria-hidden="true" />
						<span>Download PNG</span>
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
