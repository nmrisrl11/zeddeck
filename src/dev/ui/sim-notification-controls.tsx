import { useState } from "react";
import { RotateCcwIcon, Trash2Icon, Volume2Icon } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
	clearDemoNotifications,
	clearDemoSyncError,
	previewDemoNotificationSound,
	triggerSyncErrorScenario,
	triggerSyntheticNotification,
	triggerUnknownDeviceBatchNotification,
} from "@/dev/actions/notification-actions";
import { SimSection } from "@/dev/ui/sim-section";
import type { SoundCue } from "@/lib/notification-sound";
import { useRouterStore } from "@/stores/router-store";

const SOUND_PREVIEW_CUES: readonly {
	readonly cue: SoundCue;
	readonly label: string;
}[] = [
	{ cue: "info", label: "Info" },
	{ cue: "warning", label: "Warning" },
	{ cue: "critical", label: "Critical" },
	{ cue: "restored", label: "Restored" },
];

export function SimNotificationControls() {
	const notifications = useRouterStore((state) => state.notifications);
	const hasRefreshError = useRouterStore((state) => state.refreshError !== null);
	const [soundFeedback, setSoundFeedback] = useState<string | null>(null);

	const unreadCount = notifications.reduce((count, item) => count + (item.read ? 0 : 1), 0);

	function handlePreviewSound(cue: SoundCue, label: string): void {
		const played = previewDemoNotificationSound(cue);
		setSoundFeedback(played ? `Played ${label.toLowerCase()}` : "Web Audio unavailable");
	}

	return (
		<>
			<SimSection
				title="Notification Center"
				hint={`${notifications.length} total · ${unreadCount} unread`}
			>
				<div className="space-y-2.5">
					<div className="space-y-1">
						<p className="text-[11px] font-medium text-muted-foreground">Network &amp; Security</p>
						<div className="flex flex-wrap gap-1.5">
							<Button
								type="button"
								size="xs"
								variant="outline"
								onClick={() => triggerUnknownDeviceBatchNotification(1)}
							>
								Unknown Device
							</Button>
							<Button
								type="button"
								size="xs"
								variant="outline"
								onClick={() => triggerUnknownDeviceBatchNotification(3)}
							>
								3 Unknown
							</Button>
							<Button
								type="button"
								size="xs"
								variant="destructive-outline"
								onClick={() => triggerSyntheticNotification("wan_offline")}
							>
								WAN Offline
							</Button>
							<Button
								type="button"
								size="xs"
								variant="outline"
								onClick={() => triggerSyntheticNotification("wan_restored")}
							>
								WAN Restored
							</Button>
							<Button
								type="button"
								size="xs"
								variant="destructive-outline"
								onClick={() => triggerSyntheticNotification("pon_los")}
							>
								Fiber LOS
							</Button>
						</div>
					</div>

					<div className="space-y-1">
						<p className="text-[11px] font-medium text-muted-foreground">Device Activity</p>
						<div className="flex flex-wrap gap-1.5">
							<Button
								type="button"
								size="xs"
								variant="outline"
								onClick={() => triggerSyntheticNotification("device_joined")}
							>
								Joined
							</Button>
							<Button
								type="button"
								size="xs"
								variant="outline"
								onClick={() => triggerSyntheticNotification("device_left")}
							>
								Left
							</Button>
							<Button
								type="button"
								size="xs"
								variant="outline"
								onClick={() => triggerSyntheticNotification("device_ip_changed")}
							>
								IP Changed
							</Button>
						</div>
					</div>

					<div className="space-y-1">
						<p className="text-[11px] font-medium text-muted-foreground">App &amp; Sync</p>
						<div className="flex flex-wrap gap-1.5">
							<Button
								type="button"
								size="xs"
								variant="outline"
								onClick={() => triggerSyntheticNotification("app_update")}
							>
								App Update
							</Button>
							<Button
								type="button"
								size="xs"
								variant="destructive-outline"
								onClick={() => triggerSyncErrorScenario("sessionExpired")}
								className="font-mono text-[11px]"
							>
								Sync: SessionTimeout
							</Button>
							<Button
								type="button"
								size="xs"
								variant="destructive-outline"
								onClick={() => triggerSyncErrorScenario("unreachable")}
								className="font-mono text-[11px]"
							>
								Sync: Unreachable
							</Button>
						</div>
					</div>

					<div className="flex flex-wrap items-center gap-1.5 pt-0.5">
						<Button
							type="button"
							size="xs"
							variant="secondary"
							disabled={notifications.length === 0}
							onClick={() => clearDemoNotifications()}
						>
							<Trash2Icon className="size-3" aria-hidden="true" />
							<span>Clear Notifications</span>
						</Button>
						<Button
							type="button"
							size="xs"
							variant="secondary"
							disabled={!hasRefreshError}
							onClick={() => clearDemoSyncError()}
						>
							<RotateCcwIcon className="size-3" aria-hidden="true" />
							<span>Clear Sync Error</span>
						</Button>
					</div>
				</div>
			</SimSection>

			<SimSection title="Synthetic Sound Preview" hint={soundFeedback ?? undefined}>
				<div className="flex flex-wrap items-center gap-1.5">
					{SOUND_PREVIEW_CUES.map((item) => (
						<Button
							key={item.cue}
							type="button"
							size="xs"
							variant="outline"
							onClick={() => handlePreviewSound(item.cue, item.label)}
						>
							<Volume2Icon className="size-3" aria-hidden="true" />
							<span>{item.label}</span>
						</Button>
					))}
				</div>
			</SimSection>
		</>
	);
}
