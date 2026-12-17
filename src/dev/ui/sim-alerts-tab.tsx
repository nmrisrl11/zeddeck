import { useId, useState } from "react";
import { BellRingIcon } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { applyWorstCaseStressPreset } from "@/dev/actions/group2-actions";
import {
	applyNotificationStatusPreset,
	applyRefreshErrorBanner,
	applyUnknownDeviceBanner,
	applyWanBanner,
	injectSyntheticDeviceEvent,
} from "@/dev/actions/session-actions";
import {
	invokeRealNativeNotification,
	setDevForceNextMutationError,
	useDevIpcMock,
} from "@/dev/ipc/mock";
import type { NotificationPresetId } from "@/dev/scenarios/session";
import { SimSection } from "@/dev/ui/sim-section";
import { sendDesktopNotification } from "@/hooks/use-unknown-device-alerts";
import { useRouterStore } from "@/stores/router-store";

const PERMISSION_PRESETS: readonly { id: NotificationPresetId; label: string }[] = [
	{ id: "granted", label: "granted" },
	{ id: "denied", label: "denied" },
	{ id: "prompt", label: "prompt" },
	{ id: "unsupported", label: "unsupported" },
];

export function SimAlertsTab() {
	const mock = useDevIpcMock();
	const notificationStatus = useRouterStore((state) => state.notificationStatus);
	const [toastFeedback, setToastFeedback] = useState<string | null>(null);
	const faultId = useId();

	async function handleTestToast(): Promise<void> {
		setToastFeedback("Sending…");
		const sent = await sendDesktopNotification(
			"ZedDeck Dev Test",
			"Simulated unknown device joined 5 GHz.",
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
			const sent = await invokeRealNativeNotification(
				"ZedDeck Dev Test",
				"Simulated unknown device joined 5 GHz.",
			);
			setToastFeedback(sent ? "Native OS toast sent" : "Real IPC unavailable");
		} catch {
			setToastFeedback("Native toast failed");
		}
	}

	const activePermission =
		notificationStatus === null
			? "unset"
			: !notificationStatus.supported
				? "unsupported"
				: notificationStatus.permission;

	return (
		<div className="space-y-3">
			<SimSection title="Unknown-Device Banner">
				<div className="flex flex-wrap gap-1.5">
					<Button
						type="button"
						size="xs"
						variant="outline"
						onClick={() => applyUnknownDeviceBanner(1)}
					>
						1 Unknown Device
					</Button>
					<Button
						type="button"
						size="xs"
						variant="outline"
						onClick={() => applyUnknownDeviceBanner(3)}
					>
						3 Unknown Devices
					</Button>
					<Button
						type="button"
						size="xs"
						variant="secondary"
						onClick={() => applyUnknownDeviceBanner(0)}
					>
						Clear
					</Button>
				</div>
			</SimSection>

			<SimSection title="WAN Status Banner">
				<div className="flex flex-wrap gap-1.5">
					<Button
						type="button"
						size="xs"
						variant="outline"
						onClick={() => applyWanBanner("offline")}
					>
						WAN Offline
					</Button>
					<Button
						type="button"
						size="xs"
						variant="outline"
						onClick={() => applyWanBanner("restored")}
					>
						WAN Restored
					</Button>
					<Button
						type="button"
						size="xs"
						variant="secondary"
						onClick={() => applyWanBanner("clear")}
					>
						Dismiss
					</Button>
				</div>
			</SimSection>

			<SimSection title="Sync / Refresh Error Banner">
				<div className="flex flex-wrap gap-1.5">
					<Button
						type="button"
						size="xs"
						variant="outline"
						onClick={() => applyRefreshErrorBanner("sessionExpired")}
						className="font-mono text-[11px]"
					>
						SessionTimeout
					</Button>
					<Button
						type="button"
						size="xs"
						variant="outline"
						onClick={() => applyRefreshErrorBanner("unreachable")}
						className="font-mono text-[11px]"
					>
						RouterUnreachable
					</Button>
					<Button
						type="button"
						size="xs"
						variant="secondary"
						onClick={() => applyRefreshErrorBanner("clear")}
					>
						Clear
					</Button>
				</div>
			</SimSection>

			<SimSection title="Worst-Case Stress & Fault Injection">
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
						<label htmlFor={faultId} className="text-xs text-foreground">
							Force Next Mutation Error
						</label>
						<Switch
							id={faultId}
							size="sm"
							checked={mock.forceNextMutationError}
							onCheckedChange={setDevForceNextMutationError}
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

			<SimSection title="Notification Permission" hint={activePermission}>
				<div className="flex flex-wrap gap-1.5">
					{PERMISSION_PRESETS.map((preset) => (
						<Button
							key={preset.id}
							type="button"
							size="xs"
							variant={activePermission === preset.id ? "default" : "outline"}
							onClick={() => applyNotificationStatusPreset(preset.id)}
							className="font-mono text-[11px]"
						>
							{preset.label}
						</Button>
					))}
				</div>
			</SimSection>

			<SimSection title="Inject Device Activity Event">
				<div className="flex flex-wrap items-center gap-1.5">
					<Button
						type="button"
						size="xs"
						variant="outline"
						onClick={() => injectSyntheticDeviceEvent("joined")}
					>
						+ joined
					</Button>
					<Button
						type="button"
						size="xs"
						variant="outline"
						onClick={() => injectSyntheticDeviceEvent("left")}
					>
						+ left
					</Button>
					<Button
						type="button"
						size="xs"
						variant="outline"
						onClick={() => injectSyntheticDeviceEvent("ip_changed")}
					>
						+ ip_changed
					</Button>
					<Badge variant="outline" className="ml-auto font-mono text-[10px]">
						Devices log
					</Badge>
				</div>
			</SimSection>
		</div>
	);
}
