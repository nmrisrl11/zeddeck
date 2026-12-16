import { useId, useState } from "react";
import {
	CheckCircle2Icon,
	CheckIcon,
	CopyIcon,
	EyeIcon,
	EyeOffIcon,
	RotateCcwIcon,
	XIcon,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { IconTooltipButton, WifiField, WifiToggleGroup } from "@/features/wifi/wifi-card-controls";
import { WifiConfirmDialog } from "@/features/wifi/wifi-confirm-dialog";
import { evaluateWifiDraft, updateWifiOverrides, type WifiDraft } from "@/features/wifi/wifi-diff";
import { WifiNetworkCardHeader } from "@/features/wifi/wifi-network-card-header";
import { WifiQrDialog } from "@/features/wifi/wifi-qr-dialog";
import { useCopyToClipboard } from "@/hooks/use-copy-to-clipboard";
import { getWifiBandMeta } from "@/lib/device-display";
import {
	clampUtf8Bytes,
	MAX_SSID_BYTES,
	MAX_WPA_PASSPHRASE_LENGTH,
	MIN_WPA_PASSPHRASE_LENGTH,
	stripControlChars,
	validateSsid,
	validateWifiPassword,
} from "@/lib/validators";
import type { RouterErrorPayload, WifiNetwork, WifiUpdatePayload } from "@/types/router";

export interface WifiNetworkCardProps {
	network: WifiNetwork;
	clientCount: number;
	onUpdateWifi: (payload: WifiUpdatePayload) => Promise<RouterErrorPayload | null>;
}

export function WifiNetworkCard({ network, clientCount, onUpdateWifi }: WifiNetworkCardProps) {
	const [overrides, setOverrides] = useState<Partial<WifiDraft>>({});
	const [ssidTouched, setSsidTouched] = useState(false);
	const [passwordTouched, setPasswordTouched] = useState(false);
	const [showPassword, setShowPassword] = useState(false);
	const [confirmOpen, setConfirmOpen] = useState(false);
	const [qrOpen, setQrOpen] = useState(false);
	const [appliedSuccess, setAppliedSuccess] = useState(false);

	const { copiedKey, copy } = useCopyToClipboard();
	const id = useId();
	const state = evaluateWifiDraft(network, overrides);
	const bandMeta = getWifiBandMeta(network.band);
	const copyKey = `wifi-pw:${network.id}`;
	const isPasswordCopied = copiedKey === copyKey;
	const toggleAction = showPassword ? "Hide" : "Show";
	const copyAction = isPasswordCopied ? "Copied" : "Copy";

	const ssidCheck = validateSsid(state.draft.ssid);
	const resolvedSsidError =
		state.ssidError ?? (ssidTouched && !ssidCheck.valid ? ssidCheck.error : null);

	const passwordCheck = validateWifiPassword(state.draft.password);
	const resolvedPasswordError =
		state.passwordError ?? (passwordTouched && !passwordCheck.valid ? passwordCheck.error : null);

	const canSave = state.isDirty && state.validatedPayload !== null;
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
		setSsidTouched(false);
		setPasswordTouched(false);
		setAppliedSuccess(true);
		return null;
	}

	return (
		<>
			<Card className="gap-0 rounded-xl border-border bg-card py-0 shadow-none">
				<WifiNetworkCardHeader
					network={network}
					clientCount={clientCount}
					onOpenQr={() => setQrOpen(true)}
				/>

				<CardContent className="space-y-4 px-5 py-4">
					<WifiField
						id={`${id}-ssid`}
						errorId={`${id}-ssid-err`}
						label="SSID Name"
						counter={`${state.ssidBytes}/${MAX_SSID_BYTES}B`}
						counterTitle={`${state.ssidBytes} of ${MAX_SSID_BYTES} UTF-8 bytes`}
						counterInvalid={state.ssidBytes > MAX_SSID_BYTES || resolvedSsidError !== null}
						error={resolvedSsidError}
					>
						<Input
							id={`${id}-ssid`}
							type="text"
							value={state.draft.ssid}
							maxLength={MAX_SSID_BYTES}
							onBlur={() => setSsidTouched(true)}
							onChange={(event) => {
								const sanitized = clampUtf8Bytes(
									stripControlChars(event.target.value),
									MAX_SSID_BYTES,
								);
								updateField("ssid", sanitized);
							}}
							autoComplete="off"
							spellCheck={false}
							aria-required="true"
							aria-invalid={resolvedSsidError !== null}
							aria-describedby={resolvedSsidError ? `${id}-ssid-err` : undefined}
							className="font-mono"
						/>
					</WifiField>

					<WifiField
						id={`${id}-pw`}
						errorId={`${id}-pw-err`}
						label="Wi-Fi Password"
						counter={`${state.draft.password.length} / ${MAX_WPA_PASSPHRASE_LENGTH} (min ${MIN_WPA_PASSPHRASE_LENGTH})`}
						counterTitle={`${MIN_WPA_PASSPHRASE_LENGTH} to ${MAX_WPA_PASSPHRASE_LENGTH} printable ASCII characters`}
						counterInvalid={resolvedPasswordError !== null}
						error={resolvedPasswordError}
					>
						<div className="flex items-center gap-1.5">
							<Input
								id={`${id}-pw`}
								type={showPassword ? "text" : "password"}
								value={state.draft.password}
								maxLength={MAX_WPA_PASSPHRASE_LENGTH}
								onBlur={() => setPasswordTouched(true)}
								onChange={(event) =>
									updateField("password", event.target.value.slice(0, MAX_WPA_PASSPHRASE_LENGTH))
								}
								placeholder={
									network.password !== null
										? undefined
										: `Enter ${MIN_WPA_PASSPHRASE_LENGTH}–${MAX_WPA_PASSPHRASE_LENGTH} character passphrase`
								}
								autoComplete="new-password"
								spellCheck={false}
								aria-required="true"
								aria-invalid={resolvedPasswordError !== null}
								aria-describedby={resolvedPasswordError ? `${id}-pw-err` : undefined}
								className="min-w-0 flex-1 font-mono [&::-ms-clear]:hidden [&::-ms-reveal]:hidden"
							/>
							<IconTooltipButton
								label={`${toggleAction} ${bandMeta.label} Wi-Fi password`}
								tooltip={`${toggleAction} password`}
								pressed={showPassword}
								onClick={() => setShowPassword((prev) => !prev)}
							>
								{showPassword ? (
									<EyeOffIcon className="size-4" aria-hidden="true" />
								) : (
									<EyeIcon className="size-4" aria-hidden="true" />
								)}
							</IconTooltipButton>
							<IconTooltipButton
								label={`${copyAction} ${bandMeta.label} Wi-Fi password`}
								tooltip={`${copyAction} password`}
								disabled={state.draft.password.length === 0}
								onClick={() => void copy(copyKey, state.draft.password)}
							>
								{isPasswordCopied ? (
									<CheckIcon className="size-4 text-status-online" aria-hidden="true" />
								) : (
									<CopyIcon className="size-4" aria-hidden="true" />
								)}
							</IconTooltipButton>
						</div>
						<span className="sr-only" role="status" aria-live="polite">
							{isPasswordCopied ? `${bandMeta.label} Wi-Fi password copied to clipboard.` : ""}
						</span>
					</WifiField>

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
							className="flex items-center gap-2 rounded-lg border border-status-online/25 bg-status-online/10 px-3 py-2 text-xs text-foreground"
						>
							<CheckCircle2Icon className="size-4 shrink-0 text-status-online" aria-hidden="true" />
							<span className="min-w-0 flex-1">Wi-Fi settings sent to router</span>
							<Button
								type="button"
								variant="ghost"
								size="icon-xs"
								aria-label="Dismiss confirmation"
								onClick={() => setAppliedSuccess(false)}
								className="shrink-0"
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
								setSsidTouched(false);
								setPasswordTouched(false);
								setAppliedSuccess(false);
							}}
						>
							<RotateCcwIcon className="size-3.5" aria-hidden="true" />
							<span>Reset</span>
						</Button>
						<Button
							type="button"
							size="sm"
							disabled={!canSave}
							onClick={() => setConfirmOpen(true)}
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
			<WifiQrDialog open={qrOpen} onOpenChange={setQrOpen} network={network} />
		</>
	);
}
