import { useId, useState } from "react";
import { CheckCircle2Icon, LaptopIcon, RotateCcwIcon, XIcon } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { WifiField, WifiPasswordField, WifiToggleGroup } from "@/features/wifi/wifi-card-controls";
import { WifiConfirmDialog } from "@/features/wifi/wifi-confirm-dialog";
import { evaluateWifiDraft, updateWifiOverrides, type WifiDraft } from "@/features/wifi/wifi-diff";
import { useCopyToClipboard } from "@/hooks/use-copy-to-clipboard";
import { getWifiBandMeta } from "@/lib/device-display";
import { cn } from "@/lib/utils";
import type { RouterErrorPayload, WifiNetwork, WifiUpdatePayload } from "@/types/router";

export interface WifiNetworkCardProps {
	network: WifiNetwork;
	clientCount: number;
	onUpdateWifi: (payload: WifiUpdatePayload) => Promise<RouterErrorPayload | null>;
}

export function WifiNetworkCard({ network, clientCount, onUpdateWifi }: WifiNetworkCardProps) {
	const [overrides, setOverrides] = useState<Partial<WifiDraft>>({});
	const [showPassword, setShowPassword] = useState(false);
	const [confirmOpen, setConfirmOpen] = useState(false);
	const [appliedSuccess, setAppliedSuccess] = useState(false);

	const { copiedKey, copy } = useCopyToClipboard();
	const id = useId();
	const state = evaluateWifiDraft(network, overrides);
	const bandMeta = getWifiBandMeta(network.band);
	const copyKey = `wifi-pw:${network.id}`;
	const canSave = state.isDirty && state.validatedPayload !== null;
	const showClients = network.enabled || clientCount > 0;
	const pendingNoun = state.changes.length === 1 ? "change" : "changes";
	const statusText = state.isDirty
		? `${state.changes.length} pending ${pendingNoun}`
		: "Saved on router";

	function updateField<K extends keyof WifiDraft>(key: K, value: WifiDraft[K]) {
		setAppliedSuccess(false);
		setOverrides((prev) => updateWifiOverrides(prev, network, key, value));
	}

	async function handleConfirmApply(): Promise<RouterErrorPayload | null> {
		if (!state.validatedPayload) {
			return { code: "validationError", message: state.validationError ?? "Invalid Wi-Fi input." };
		}
		const err = await onUpdateWifi(state.validatedPayload);
		if (err) {
			return err;
		}
		setOverrides({});
		setAppliedSuccess(true);
		return null;
	}

	return (
		<>
			<Card className="gap-0 rounded-xl border-border bg-card py-0 shadow-none">
				<CardHeader className="gap-2 border-b border-border px-5 py-4">
					<div className="flex flex-wrap items-center justify-between gap-2">
						<div className="flex min-w-0 items-center gap-2">
							<Badge
								variant="outline"
								className={cn("shrink-0 rounded-md font-mono text-xs", bandMeta.badgeClass)}
							>
								{bandMeta.label}
							</Badge>
							<h2 className="truncate text-sm font-semibold text-foreground">
								{bandMeta.longLabel}
							</h2>
							{network.alias ? (
								<span
									title={network.alias}
									className="max-w-28 shrink-0 truncate font-mono text-xs text-muted-foreground"
								>
									{network.alias}
								</span>
							) : null}
						</div>

						<div className="flex min-w-0 items-center gap-1.5">
							{network.securityMode ? (
								<Badge
									variant="secondary"
									title={network.securityMode}
									className="max-w-44 min-w-0 justify-start rounded-md font-mono text-xs text-muted-foreground"
								>
									<span className="truncate">{network.securityMode}</span>
								</Badge>
							) : null}
							<Badge
								variant="outline"
								className={cn(
									"shrink-0 rounded-md border-border text-xs text-muted-foreground",
									showClients && "gap-1 font-mono tabular-nums",
								)}
							>
								{showClients ? <LaptopIcon className="size-3" aria-hidden="true" /> : null}
								<span>
									{showClients
										? `${clientCount} ${clientCount === 1 ? "client" : "clients"}`
										: "Disabled"}
								</span>
							</Badge>
						</div>
					</div>
				</CardHeader>

				<CardContent className="space-y-4 px-5 py-4">
					<WifiField
						id={`${id}-ssid`}
						errorId={`${id}-ssid-err`}
						label="SSID Name"
						counter={`${state.ssidBytes} / 32`}
						counterTitle={`${state.ssidBytes} of 32 UTF-8 bytes`}
						counterInvalid={state.ssidBytes > 32}
						error={state.ssidError}
					>
						<Input
							id={`${id}-ssid`}
							type="text"
							value={state.draft.ssid}
							onChange={(event) => updateField("ssid", event.target.value)}
							autoComplete="off"
							spellCheck={false}
							aria-invalid={state.ssidError !== null}
							aria-describedby={state.ssidError ? `${id}-ssid-err` : undefined}
							className="font-mono"
						/>
					</WifiField>

					<WifiPasswordField
						id={`${id}-pw`}
						errorId={`${id}-pw-err`}
						bandLabel={bandMeta.label}
						value={state.draft.password}
						hasStoredPassword={network.password !== null}
						showPassword={showPassword}
						isCopied={copiedKey === copyKey}
						error={state.passwordError}
						onChange={(value) => updateField("password", value)}
						onToggleShow={() => setShowPassword((prev) => !prev)}
						onCopy={() => void copy(copyKey, state.draft.password)}
					/>

					<WifiToggleGroup
						idPrefix={id}
						enabled={state.draft.enabled}
						hidden={state.draft.hidden}
						onEnabledChange={(checked) => updateField("enabled", checked)}
						onHiddenChange={(checked) => updateField("hidden", checked)}
					/>

					{appliedSuccess ? (
						<div
							role="status"
							aria-live="polite"
							className="flex items-center gap-2 rounded-lg border border-primary/30 bg-primary/10 px-3 py-2 text-xs text-foreground"
						>
							<CheckCircle2Icon className="size-4 shrink-0 text-primary" aria-hidden="true" />
							<span className="min-w-0 flex-1">Wi-Fi settings sent to router</span>
							<Button
								type="button"
								variant="ghost"
								size="icon-xs"
								aria-label="Dismiss confirmation"
								onClick={() => setAppliedSuccess(false)}
								className="shrink-0 text-muted-foreground transition-colors duration-150 hover:text-foreground"
							>
								<XIcon className="size-3.5" aria-hidden="true" />
							</Button>
						</div>
					) : null}
				</CardContent>

				<CardFooter className="flex items-center justify-between gap-2 border-t border-border px-5 py-3.5">
					<span className="min-w-0 truncate font-mono text-xs text-muted-foreground tabular-nums">
						{statusText}
					</span>
					<div className="flex shrink-0 items-center gap-2">
						<Button
							type="button"
							variant="ghost"
							size="sm"
							disabled={!state.isDirty}
							onClick={() => {
								setOverrides({});
								setAppliedSuccess(false);
							}}
							className="transition-colors duration-150"
						>
							<RotateCcwIcon className="size-3.5" aria-hidden="true" />
							<span>Reset</span>
						</Button>
						<Button
							type="button"
							size="sm"
							disabled={!canSave}
							onClick={() => setConfirmOpen(true)}
							className="transition-colors duration-150"
						>
							Save Changes
						</Button>
					</div>
				</CardFooter>
			</Card>

			<WifiConfirmDialog
				open={confirmOpen}
				onOpenChange={setConfirmOpen}
				network={network}
				changes={state.changes}
				onConfirm={handleConfirmApply}
			/>
		</>
	);
}
