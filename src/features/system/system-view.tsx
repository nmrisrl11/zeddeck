import { ActivityIcon, ArchiveIcon, SlidersHorizontalIcon } from "lucide-react";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AdminPasswordCard } from "@/features/system/general/admin-password-card";
import { AppUpdatesCard } from "@/features/system/updates-backup/app-updates-card";
import { DesktopPreferencesCard } from "@/features/system/general/desktop-preferences-card";
import { DiagnosticsCard } from "@/features/system/diagnostics/diagnostics-card";
import { LocalBackupCard } from "@/features/system/updates-backup/local-backup-card";
import { PowerActionsCard } from "@/features/system/general/power-actions-card";
import { RouterHardwareCard } from "@/features/system/general/router-hardware-card";
import { SessionCredentialsCard } from "@/features/system/general/session-credentials-card";
import { formatGatewayHost } from "@/lib/formatters";
import { useRouterStore } from "@/stores/router-store";

export function SystemView() {
	const info = useRouterStore((state) => {
		if (state.dashboard?.info) {
			return state.dashboard.info;
		}
		if (state.connection.status === "connected") {
			return state.connection.info;
		}
		return null;
	});
	const status = useRouterStore((state) => state.dashboard?.status ?? null);
	const savedProfile = useRouterStore((state) => state.savedProfile);
	const forgetSavedProfile = useRouterStore((state) => state.forgetSavedProfile);
	const disconnect = useRouterStore((state) => state.disconnect);

	const gatewayHost = info ? formatGatewayHost(info.gatewayUrl) : "";

	async function handleForgetSavedProfile(): Promise<boolean> {
		await forgetSavedProfile();
		return useRouterStore.getState().savedProfile === null;
	}

	return (
		<section aria-label="System and session controls" className="space-y-4">
			<Tabs defaultValue="general" className="gap-4">
				<TabsList className="h-auto flex-wrap gap-1 rounded-xl p-1">
					<TabsTrigger value="general" className="rounded-lg px-3 py-1.5 text-xs">
						<SlidersHorizontalIcon className="size-3.5" aria-hidden="true" />
						<span>General</span>
					</TabsTrigger>
					<TabsTrigger value="diagnostics" className="rounded-lg px-3 py-1.5 text-xs">
						<ActivityIcon className="size-3.5" aria-hidden="true" />
						<span>Diagnostics</span>
					</TabsTrigger>
					<TabsTrigger value="updates-backup" className="rounded-lg px-3 py-1.5 text-xs">
						<ArchiveIcon className="size-3.5" aria-hidden="true" />
						<span>Updates &amp; Backup</span>
					</TabsTrigger>
				</TabsList>

				<TabsContent value="general" className="mt-0 space-y-5">
					<RouterHardwareCard info={info} status={status} />

					<div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
						<SessionCredentialsCard
							gatewayUrl={info?.gatewayUrl ?? ""}
							savedProfile={savedProfile}
							onForgetSavedProfile={handleForgetSavedProfile}
							onDisconnect={disconnect}
						/>
						<AdminPasswordCard hasSavedPassword={savedProfile?.hasSavedPassword === true} />
					</div>

					<DesktopPreferencesCard />

					<PowerActionsCard gatewayHost={gatewayHost || undefined} />
				</TabsContent>

				<TabsContent value="diagnostics" className="mt-0">
					<DiagnosticsCard gatewayUrl={info?.gatewayUrl} />
				</TabsContent>

				<TabsContent value="updates-backup" className="mt-0">
					<div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
						<AppUpdatesCard />
						<LocalBackupCard />
					</div>
				</TabsContent>
			</Tabs>
		</section>
	);
}
