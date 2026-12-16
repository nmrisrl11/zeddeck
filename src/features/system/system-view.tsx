import { PowerActionsCard } from "@/features/system/power-actions-card";
import { RouterHardwareCard } from "@/features/system/router-hardware-card";
import { SessionCredentialsCard } from "@/features/system/session-credentials-card";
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
		<section aria-label="System and session controls" className="space-y-5">
			<RouterHardwareCard info={info} status={status} />

			<div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
				<SessionCredentialsCard
					gatewayUrl={info?.gatewayUrl ?? ""}
					savedProfile={savedProfile}
					onForgetSavedProfile={handleForgetSavedProfile}
					onDisconnect={disconnect}
				/>
				<PowerActionsCard gatewayHost={gatewayHost || undefined} />
			</div>
		</section>
	);
}
