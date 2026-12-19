import { useId, useState } from "react";

import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
	WifiField,
	WifiMaxClientsField,
	WifiSuccessNotice,
	WifiToggleGroup,
} from "@/features/wifi/networks/wifi-card-controls";
import { WifiConfirmDialog } from "@/features/wifi/networks/wifi-confirm-dialog";
import {
	evaluateWifiDraft,
	updateWifiOverrides,
	type WifiDraft,
} from "@/features/wifi/networks/wifi-diff";
import { WifiNetworkCardHeader } from "@/features/wifi/networks/wifi-network-card-header";
import { WifiPasswordField } from "@/features/wifi/networks/wifi-password-field";
import { WifiQrDialog } from "@/features/wifi/networks/wifi-qr-dialog";
import { WifiSaveFooter } from "@/features/wifi/networks/wifi-save-footer";
import { getWifiBandMeta } from "@/lib/device-display";
import {
	clampUtf8Bytes,
	MAX_SSID_BYTES,
	stripControlChars,
	validateMaxClients,
	validateSsid,
	validateWifiPassword,
} from "@/lib/validators";
import type { RouterErrorPayload, WifiNetwork, WifiUpdatePayload } from "@/types/router";

export interface WifiNetworkCardProps {
	network: WifiNetwork;
	clientCount: number;
	readOnly?: boolean;
	onUpdateWifi: (payload: WifiUpdatePayload) => Promise<RouterErrorPayload | null>;
}

export function WifiNetworkCard({
	network,
	clientCount,
	readOnly = false,
	onUpdateWifi,
}: WifiNetworkCardProps) {
	const [overrides, setOverrides] = useState<Partial<WifiDraft>>({});
	const [maxClientsText, setMaxClientsText] = useState<string | null>(null);
	const [ssidTouched, setSsidTouched] = useState(false);
	const [passwordTouched, setPasswordTouched] = useState(false);
	const [maxClientsTouched, setMaxClientsTouched] = useState(false);
	const [confirmOpen, setConfirmOpen] = useState(false);
	const [qrOpen, setQrOpen] = useState(false);
	const [appliedSuccess, setAppliedSuccess] = useState(false);

	const id = useId();
	const state = evaluateWifiDraft(network, overrides);
	const bandMeta = getWifiBandMeta(network.band);

	const supportsVapIsolation =
		network.vapIsolationEnabled !== undefined && network.vapIsolationEnabled !== null;
	const supportsMaxClients = network.maxClients !== undefined && network.maxClients !== null;

	const ssidCheck = validateSsid(state.draft.ssid);
	const resolvedSsidError =
		state.ssidError ?? (ssidTouched && !ssidCheck.valid ? ssidCheck.error : null);

	const passwordCheck = validateWifiPassword(state.draft.password);
	const resolvedPasswordError =
		state.passwordError ?? (passwordTouched && !passwordCheck.valid ? passwordCheck.error : null);

	const maxClientsCheck = supportsMaxClients
		? validateMaxClients(state.draft.maxClients ?? Number.NaN)
		: null;
	const resolvedMaxClientsError =
		state.maxClientsError ??
		(maxClientsTouched && maxClientsCheck && !maxClientsCheck.valid ? maxClientsCheck.error : null);

	const displayedMaxClients =
		maxClientsText ?? (supportsMaxClients ? String(network.maxClients) : "");

	const canSave = !readOnly && state.isDirty && state.validatedPayload !== null;
	const pendingNoun = state.changes.length === 1 ? "change" : "changes";
	const statusText = readOnly
		? "Read-only on this firmware"
		: state.isDirty
			? `${state.changes.length} pending ${pendingNoun}`
			: "Saved on router";

	function updateField<K extends keyof WifiDraft>(key: K, value: WifiDraft[K]) {
		setAppliedSuccess(false);
		setOverrides((prev) => updateWifiOverrides(prev, network, key, value));
	}

	function handleMaxClientsChange(raw: string) {
		const digits = raw.replace(/[^\d]/g, "").slice(0, 3);
		setMaxClientsTouched(true);
		if (supportsMaxClients && digits === String(network.maxClients)) {
			setMaxClientsText(null);
			updateField("maxClients", network.maxClients);
			return;
		}
		setMaxClientsText(digits);
		updateField("maxClients", digits.length === 0 ? Number.NaN : Number(digits));
	}

	function resetDraft() {
		setOverrides({});
		setMaxClientsText(null);
		setSsidTouched(false);
		setPasswordTouched(false);
		setMaxClientsTouched(false);
	}

	async function handleConfirmApply(): Promise<RouterErrorPayload | null> {
		if (!state.validatedPayload) {
			return { code: "validationError", message: state.validationError ?? "Invalid Wi-Fi input." };
		}
		const err = await onUpdateWifi(state.validatedPayload);
		if (err) {
			return err;
		}
		resetDraft();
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
							disabled={readOnly}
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

					<WifiPasswordField
						id={`${id}-pw`}
						networkId={network.id}
						bandLabel={bandMeta.label}
						value={state.draft.password}
						hasExistingPassword={network.password !== null}
						readOnly={readOnly}
						error={resolvedPasswordError}
						onChange={(value) => updateField("password", value)}
						onBlur={() => setPasswordTouched(true)}
					/>

					<WifiToggleGroup
						idPrefix={id}
						enabled={state.draft.enabled}
						hidden={state.draft.hidden}
						vapIsolationEnabled={supportsVapIsolation ? state.draft.vapIsolationEnabled : null}
						disabled={readOnly}
						onEnabledChange={(checked) => updateField("enabled", checked)}
						onHiddenChange={(checked) => updateField("hidden", checked)}
						onVapIsolationChange={
							supportsVapIsolation
								? (checked) => updateField("vapIsolationEnabled", checked)
								: undefined
						}
					/>

					{supportsMaxClients ? (
						<WifiMaxClientsField
							id={`${id}-max-clients`}
							value={displayedMaxClients}
							disabled={readOnly}
							error={resolvedMaxClientsError}
							onChange={handleMaxClientsChange}
							onBlur={() => setMaxClientsTouched(true)}
						/>
					) : null}

					{appliedSuccess ? (
						<WifiSuccessNotice
							message="Wi-Fi settings sent to router"
							dismissLabel="Dismiss confirmation"
							onDismiss={() => setAppliedSuccess(false)}
						/>
					) : null}
				</CardContent>

				<WifiSaveFooter
					statusText={statusText}
					canReset={!readOnly && state.isDirty}
					canSave={canSave}
					saveLabel="Save Changes"
					onReset={() => {
						resetDraft();
						setAppliedSuccess(false);
					}}
					onSave={() => setConfirmOpen(true)}
				/>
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
