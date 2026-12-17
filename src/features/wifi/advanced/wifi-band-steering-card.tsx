import { useId, useState } from "react";
import { SignalIcon } from "lucide-react";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { parseStrictSignedInt, sanitizeSignedIntInput } from "@/features/wifi/networks/wifi-diff";
import {
	WifiFeatureStatusBadge,
	WifiFeatureSwitchRow,
	WifiMutationFeedback,
	WifiRssiField,
	WifiSaveFooter,
} from "@/features/wifi/networks/wifi-save-footer";
import {
	MAX_BAND_STEERING_RSSI,
	MIN_BAND_STEERING_RSSI,
	validateBandSteeringConfig,
	validateRssiLimit,
} from "@/lib/validators";
import { useRouterStore } from "@/stores/router-store";
import type { BandSteeringConfig, RouterErrorPayload } from "@/types/router";

interface BandSteeringOverrides {
	loadBalanceEnabled?: boolean;
	rssiLimit24gText?: string;
	rssiLimit5gText?: string;
}

export interface WifiBandSteeringCardProps {
	disabled?: boolean;
}

export function WifiBandSteeringCard({ disabled = false }: WifiBandSteeringCardProps) {
	const wifiAdvanced = useRouterStore((state) => state.wifiAdvanced);
	const wifiAdvancedLoading = useRouterStore((state) => state.wifiAdvancedLoading);
	const updateBandSteeringConfig = useRouterStore((state) => state.updateBandSteeringConfig);

	const [overrides, setOverrides] = useState<BandSteeringOverrides>({});
	const [submitted, setSubmitted] = useState(false);
	const [isSaving, setIsSaving] = useState(false);
	const [saveError, setSaveError] = useState<RouterErrorPayload | null>(null);
	const [savedSuccess, setSavedSuccess] = useState(false);

	const idPrefix = useId();
	const config = wifiAdvanced?.bandSteeringConfig ?? null;
	const isInitialLoading = wifiAdvanced === null && wifiAdvancedLoading;
	const isBusy = disabled || isSaving || wifiAdvancedLoading;
	const isSteeringActive = wifiAdvanced?.bandSteeringEnabled ?? config?.enabled ?? false;

	const loadBalanceEnabled = overrides.loadBalanceEnabled ?? config?.loadBalanceEnabled ?? false;
	const rssi24Text = overrides.rssiLimit24gText ?? (config ? String(config.rssiLimit24g) : "");
	const rssi5Text = overrides.rssiLimit5gText ?? (config ? String(config.rssiLimit5g) : "");
	const rssi24Value = parseStrictSignedInt(rssi24Text);
	const rssi5Value = parseStrictSignedInt(rssi5Text);

	const draftConfig: BandSteeringConfig | null = config
		? {
				enabled: isSteeringActive,
				loadBalanceEnabled,
				rssiLimit24g: rssi24Value,
				rssiLimit5g: rssi5Value,
			}
		: null;

	const isDirty =
		config !== null &&
		(loadBalanceEnabled !== config.loadBalanceEnabled ||
			rssi24Text !== String(config.rssiLimit24g) ||
			rssi5Text !== String(config.rssiLimit5g));

	const rssi24Check = validateRssiLimit(rssi24Value);
	const rssi5Check = validateRssiLimit(rssi5Value);
	const rssi24Error =
		config !== null && (overrides.rssiLimit24gText !== undefined || submitted) && !rssi24Check.valid
			? rssi24Check.error
			: null;
	const rssi5Error =
		config !== null && (overrides.rssiLimit5gText !== undefined || submitted) && !rssi5Check.valid
			? rssi5Check.error
			: null;

	const configCheck = draftConfig ? validateBandSteeringConfig(draftConfig) : null;
	const canSave = isDirty && configCheck !== null && configCheck.valid && !isBusy;

	function updateOverride<K extends keyof BandSteeringOverrides>(
		field: K,
		value: BandSteeringOverrides[K],
		baseline: BandSteeringOverrides[K],
	) {
		setSavedSuccess(false);
		setSaveError(null);
		setOverrides((prev) => {
			if (value === baseline) {
				if (!(field in prev)) {
					return prev;
				}
				const next = { ...prev };
				delete next[field];
				return next;
			}
			return { ...prev, [field]: value };
		});
	}

	async function handleSave() {
		if (!draftConfig || isBusy) {
			return;
		}
		setSubmitted(true);
		const checked = validateBandSteeringConfig(draftConfig);
		if (!checked.valid) {
			return;
		}

		setIsSaving(true);
		setSaveError(null);
		setSavedSuccess(false);

		const err = await updateBandSteeringConfig(checked.value);
		if (err) {
			setSaveError(err);
			setIsSaving(false);
			return;
		}

		setOverrides({});
		setSubmitted(false);
		setIsSaving(false);
		setSavedSuccess(true);
	}

	return (
		<Card className="flex flex-col gap-0 rounded-xl border-border bg-card py-0 shadow-none">
			<CardHeader className="flex flex-row items-start justify-between gap-3 border-b border-border px-5 py-4">
				<div className="min-w-0 space-y-1">
					<CardTitle>
						<h2 className="flex items-center gap-2 text-sm leading-none font-semibold text-foreground">
							<SignalIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
							<span>Band Steering Tuning</span>
						</h2>
					</CardTitle>
					<CardDescription className="text-xs text-muted-foreground">
						Configure load balancing and RSSI thresholds for dual-band client steering.
					</CardDescription>
				</div>
				<WifiFeatureStatusBadge
					available={config !== null}
					isInitialLoading={isInitialLoading}
					active={isSteeringActive}
					inactiveLabel="Standby"
				/>
			</CardHeader>

			<CardContent className="flex-1 space-y-4 px-5 py-4">
				{isInitialLoading ? (
					<p className="py-4 text-xs text-muted-foreground">Loading band steering tuning…</p>
				) : config === null ? (
					<p className="py-4 text-xs text-muted-foreground">
						Band steering thresholds are not exposed by this router firmware.
					</p>
				) : (
					<>
						<WifiFeatureSwitchRow
							id={`${idPrefix}-load-balance`}
							label="Load Balancing"
							description="Distribute wireless clients across 2.4 GHz and 5 GHz radios to reduce congestion."
							checked={loadBalanceEnabled}
							disabled={isBusy}
							onCheckedChange={(checked) =>
								updateOverride("loadBalanceEnabled", checked, config.loadBalanceEnabled)
							}
						/>

						<div className="space-y-2.5 rounded-lg border border-border bg-muted/25 p-3">
							<div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
								<WifiRssiField
									id={`${idPrefix}-rssi-24g`}
									label="2.4 GHz RSSI Threshold"
									value={rssi24Text}
									disabled={isBusy}
									error={rssi24Error}
									onChange={(raw) =>
										updateOverride(
											"rssiLimit24gText",
											sanitizeSignedIntInput(raw),
											String(config.rssiLimit24g),
										)
									}
								/>
								<WifiRssiField
									id={`${idPrefix}-rssi-5g`}
									label="5 GHz RSSI Threshold"
									value={rssi5Text}
									disabled={isBusy}
									error={rssi5Error}
									onChange={(raw) =>
										updateOverride(
											"rssiLimit5gText",
											sanitizeSignedIntInput(raw),
											String(config.rssiLimit5g),
										)
									}
								/>
							</div>

							<p className="text-xs text-muted-foreground">
								Valid range:{" "}
								<span className="font-mono text-foreground tabular-nums">
									{MIN_BAND_STEERING_RSSI}
								</span>{" "}
								to{" "}
								<span className="font-mono text-foreground tabular-nums">
									{MAX_BAND_STEERING_RSSI} dBm
								</span>
								.{" "}
								{!isSteeringActive
									? "Enable WLAN Band Steering in Wireless Features to activate steering."
									: "Higher (less negative) values steer clients between bands sooner."}
							</p>
						</div>

						<WifiMutationFeedback
							error={saveError}
							successMessage={savedSuccess ? "Band Steering tuning saved to router" : null}
							dismissLabel="Dismiss band steering confirmation"
							onDismissSuccess={() => setSavedSuccess(false)}
						/>
					</>
				)}
			</CardContent>

			{config !== null ? (
				<WifiSaveFooter
					statusText={isDirty ? "Unsaved changes" : "Saved on router"}
					canReset={isDirty && !isBusy}
					canSave={canSave}
					isSaving={isSaving}
					saveLabel="Save Tuning"
					onReset={() => {
						setOverrides({});
						setSubmitted(false);
						setSaveError(null);
						setSavedSuccess(false);
					}}
					onSave={() => void handleSave()}
				/>
			) : null}
		</Card>
	);
}
