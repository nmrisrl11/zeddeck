import { useId, useState } from "react";
import { BellRingIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { applyWorstCaseStressPreset } from "@/dev/actions/group2-actions";
import {
	invokeRealNativeNotification,
	setDevForceNextMutationError,
	setDevSimulateUnsupportedRouter,
	useDevIpcMock,
} from "@/dev/ipc/mock";
import { SimNotificationControls } from "@/dev/ui/sim-notification-controls";
import { SimSection } from "@/dev/ui/sim-section";
import { sendDesktopNotification } from "@/hooks/use-unknown-device-alerts";
import { resolveDeviceDisplayName } from "@/lib/device-display";
import { useRouterStore } from "@/stores/router-store";

export function SimAlertsTab() {
	const mock = useDevIpcMock();
	const [toastFeedback, setToastFeedback] = useState<string | null>(null);
	const faultId = useId();
	const unsupportedRouterFaultId = useId();

	function buildDevToastBody(): string {
		const sampleDevice = useRouterStore.getState().dashboard?.devices[0];
		if (!sampleDevice) {
			return "Simulated unknown device joined 5 GHz.";
		}
		const name = resolveDeviceDisplayName({
			macAddress: sampleDevice.macAddress,
			hostname: sampleDevice.hostname,
		});
		return `${name} (${sampleDevice.macAddress})`;
	}

	async function handleTestToast(): Promise<void> {
		setToastFeedback("Sending…");
		const sent = await sendDesktopNotification(
			"ZedDeck Dev Test",
			buildDevToastBody(),
			"zeddeck-dev-test",
		);
		if (!sent) {
			setToastFeedback("Blocked / Unsupported");
			return;
		}
		const viaMock = mock.active && !mock.passthroughNativeNotification;
		setToastFeedback(viaMock ? "Dispatched (mock)" : "Dispatched (OS)");
	}

	async function handleRealTauriToast(): Promise<void> {
		setToastFeedback("Sending native…");
		try {
			const sent = await invokeRealNativeNotification("ZedDeck Dev Test", buildDevToastBody());
			setToastFeedback(sent ? "Native OS toast sent" : "Real IPC unavailable");
		} catch {
			setToastFeedback("Native toast failed");
		}
	}

	return (
		<div className="space-y-3">
			<SimNotificationControls />

			<SimSection title="Stress & Fault Injection">
				<div className="space-y-2">
					<Button
						type="button"
						size="xs"
						variant="destructive-outline"
						onClick={() => applyWorstCaseStressPreset()}
					>
						Worst-Case / Break-UI (All Views)
					</Button>
					<div className="flex items-center justify-between gap-2">
						<label htmlFor={faultId} className="min-w-0 text-xs text-foreground">
							Force Next Mutation Error
						</label>
						<Switch
							id={faultId}
							size="sm"
							checked={mock.forceNextMutationError}
							onCheckedChange={setDevForceNextMutationError}
						/>
					</div>
					<div className="flex items-center justify-between gap-2">
						<label htmlFor={unsupportedRouterFaultId} className="min-w-0 text-xs text-foreground">
							Unsupported Router on Connect
						</label>
						<Switch
							id={unsupportedRouterFaultId}
							size="sm"
							checked={mock.simulateUnsupportedRouter}
							onCheckedChange={setDevSimulateUnsupportedRouter}
						/>
					</div>
				</div>
			</SimSection>

			<SimSection title="Native OS Toast Test" hint={toastFeedback ?? undefined}>
				<div className="flex flex-wrap gap-1.5">
					<Button type="button" size="xs" onClick={() => void handleTestToast()}>
						<BellRingIcon className="size-3" aria-hidden="true" />
						<span>Send Test Toast</span>
					</Button>
					{mock.hasRealTauri && mock.active ? (
						<Button
							type="button"
							size="xs"
							variant="outline"
							onClick={() => void handleRealTauriToast()}
						>
							Fire Real Rust Toast
						</Button>
					) : null}
				</div>
			</SimSection>
		</div>
	);
}
