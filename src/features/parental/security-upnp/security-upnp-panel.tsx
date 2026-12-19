import { useEffect } from "react";
import { AlertCircleIcon, LockIcon, RefreshCwIcon, ShieldIcon } from "lucide-react";

import {
	isUnsupportedFeatureError,
	SuperadminAccountPhrase,
	UnsupportedCapabilityAlert,
} from "@/components/unsupported-capability-alert";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DdnsCard } from "@/features/parental/security-upnp/ddns-card";
import { DmzCard } from "@/features/parental/security-upnp/dmz-card";
import { FirewallCard } from "@/features/parental/security-upnp/firewall-card";
import { UpnpCard } from "@/features/parental/security-upnp/upnp-card";
import { useDeviceLabels } from "@/lib/device-labels";
import { getRouterErrorGuidance } from "@/lib/formatters";
import { resolveRouterCapabilities } from "@/lib/router-capabilities";
import { cn } from "@/lib/utils";
import { useRouterStore } from "@/stores/router-store";
import type { ConnectedDevice } from "@/types/router";

const EMPTY_DEVICES: readonly ConnectedDevice[] = [];

export function SecurityUpnpPanel() {
	const routerInfo = useRouterStore((s) =>
		s.dashboard?.info
			? s.dashboard.info
			: s.connection.status === "connected"
				? s.connection.info
				: null,
	);
	const securityState = useRouterStore((s) => s.securityState);
	const status = useRouterStore((s) => s.securityStatus);
	const isRefreshing = useRouterStore((s) => s.isRefreshingSecurity);
	const storeError = useRouterStore((s) => s.securityError);
	const devices = useRouterStore((s) => s.dashboard?.devices ?? EMPTY_DEVICES);
	const refreshSecurityState = useRouterStore((s) => s.refreshSecurityState);
	const updateFirewallConfig = useRouterStore((s) => s.updateFirewallConfig);
	const updateDmzConfig = useRouterStore((s) => s.updateDmzConfig);
	const updateUpnpConfig = useRouterStore((s) => s.updateUpnpConfig);
	const ddnsConfig = useRouterStore((s) => s.ddnsConfig);
	const ddnsStatus = useRouterStore((s) => s.ddnsStatus);
	const isRefreshingDdns = useRouterStore((s) => s.isRefreshingDdns);
	const ddnsError = useRouterStore((s) => s.ddnsError);
	const refreshDdnsConfig = useRouterStore((s) => s.refreshDdnsConfig);
	const updateDdnsConfig = useRouterStore((s) => s.updateDdnsConfig);

	const { labels } = useDeviceLabels();
	const capabilities = resolveRouterCapabilities(routerInfo);
	const isSecurityFeatureUnsupported =
		!capabilities.routerSecurity || isUnsupportedFeatureError(storeError);
	const isDdnsFeatureUnsupported = !capabilities.ddns || isUnsupportedFeatureError(ddnsError);

	useEffect(() => {
		if (capabilities.routerSecurity && status === "idle") {
			void refreshSecurityState();
		}
		if (capabilities.ddns && ddnsStatus === "idle") {
			void refreshDdnsConfig();
		}
	}, [
		capabilities.routerSecurity,
		capabilities.ddns,
		status,
		ddnsStatus,
		refreshSecurityState,
		refreshDdnsConfig,
	]);

	const isUnsupported = !isSecurityFeatureUnsupported && status === "unsupported";
	const showInitialLoading =
		!isSecurityFeatureUnsupported &&
		(status === "idle" || status === "loading") &&
		securityState === null;
	const errorGuidance =
		!isSecurityFeatureUnsupported && status === "error" && storeError
			? getRouterErrorGuidance(storeError)
			: null;

	return (
		<div className="space-y-4">
			<div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3.5">
				<div className="min-w-0 space-y-0.5">
					<h2 className="text-sm font-semibold text-foreground">Security &amp; UPnP</h2>
					<p className="text-xs text-muted-foreground">
						Configure SPI Firewall, Anti-DoS protection, DMZ host forwarding, UPnP IGD, and Dynamic
						DNS.
					</p>
				</div>

				<Button
					type="button"
					variant="outline"
					size="sm"
					disabled={
						(isSecurityFeatureUnsupported && isDdnsFeatureUnsupported) ||
						isRefreshing ||
						isRefreshingDdns
					}
					onClick={() => {
						if (!isSecurityFeatureUnsupported) {
							void refreshSecurityState({ force: true });
						}
						if (!isDdnsFeatureUnsupported) {
							void refreshDdnsConfig({ force: true });
						}
					}}
					aria-label="Refresh security and UPnP settings"
				>
					<RefreshCwIcon
						className={cn(
							"size-3.5",
							(isRefreshing || isRefreshingDdns) && "motion-safe:animate-spin",
						)}
						aria-hidden="true"
					/>
					<span>Refresh</span>
				</Button>
			</div>

			{errorGuidance ? (
				<Alert variant="destructive" className="rounded-xl">
					<AlertCircleIcon className="size-4" aria-hidden="true" />
					<AlertTitle>{errorGuidance.title}</AlertTitle>
					<AlertDescription>{errorGuidance.description}</AlertDescription>
				</Alert>
			) : null}

			{isSecurityFeatureUnsupported && isDdnsFeatureUnsupported ? (
				<UnsupportedCapabilityAlert
					feature="Security, UPnP & Dynamic DNS"
					adapterLabel={capabilities.adapterLabel}
					description={isUnsupportedFeatureError(storeError) ? storeError?.message : undefined}
				/>
			) : isSecurityFeatureUnsupported ? (
				<div className="space-y-4">
					<UnsupportedCapabilityAlert
						feature="Firewall, Anti-DoS, DMZ & UPnP"
						adapterLabel={capabilities.adapterLabel}
						description={isUnsupportedFeatureError(storeError) ? storeError?.message : undefined}
					/>
					<DdnsCard
						config={ddnsConfig}
						status={ddnsStatus}
						loadError={ddnsError}
						disabled={isRefreshingDdns}
						capabilitySupported={capabilities.ddns}
						adapterLabel={capabilities.adapterLabel}
						routerInfo={routerInfo}
						onSave={updateDdnsConfig}
					/>
				</div>
			) : isUnsupported ? (
				<Card className="flex flex-col items-center justify-center rounded-xl border-border bg-card px-6 py-12 text-center shadow-none">
					<div className="mb-3 flex size-10 items-center justify-center rounded-lg border border-border bg-muted text-muted-foreground">
						<LockIcon className="size-5" aria-hidden="true" />
					</div>
					<h3 className="text-sm font-semibold text-foreground">Superadmin account required</h3>
					<p className="mt-1 max-w-md text-xs leading-relaxed text-muted-foreground">
						Firewall, Anti-DoS, DMZ, and UPnP controls require signing in with{" "}
						<SuperadminAccountPhrase routerInfo={routerInfo} />. Standard{" "}
						<span className="font-mono text-foreground">admin</span> sessions do not have permission
						to view or edit security settings.
					</p>
				</Card>
			) : showInitialLoading || securityState === null ? (
				<Card className="flex flex-col items-center justify-center rounded-xl border-border bg-card px-6 py-12 text-center shadow-none">
					<div className="mb-3 flex size-10 items-center justify-center rounded-lg border border-border bg-muted text-muted-foreground">
						<ShieldIcon className="size-5" aria-hidden="true" />
					</div>
					<h3 className="text-sm font-semibold text-foreground">
						Loading security &amp; UPnP settings…
					</h3>
					<p className="mt-1 max-w-sm text-xs text-muted-foreground">
						Fetching firewall, Anti-DoS, DMZ, and UPnP configuration from your router.
					</p>
				</Card>
			) : (
				<div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
					<FirewallCard
						key={`fw-${securityState.firewall.enabled}-${securityState.firewall.level}-${securityState.firewall.dosEnabled}-${securityState.firewall.dosThreshold}`}
						config={securityState.firewall}
						disabled={isRefreshing}
						onSave={updateFirewallConfig}
					/>
					<DmzCard
						key={`dmz-${securityState.dmz.enabled}-${securityState.dmz.internalClient}`}
						config={securityState.dmz}
						devices={devices}
						deviceLabels={labels}
						disabled={isRefreshing}
						onSave={updateDmzConfig}
					/>
					<UpnpCard
						key={`upnp-${securityState.upnp.enabled}-${securityState.upnp.advertisementPeriodMinutes}-${securityState.upnp.ttl}`}
						config={securityState.upnp}
						disabled={isRefreshing}
						onSave={updateUpnpConfig}
					/>
					<DdnsCard
						config={ddnsConfig}
						status={ddnsStatus}
						loadError={ddnsError}
						disabled={isRefreshingDdns}
						capabilitySupported={capabilities.ddns}
						adapterLabel={capabilities.adapterLabel}
						routerInfo={routerInfo}
						onSave={updateDdnsConfig}
					/>
				</div>
			)}
		</div>
	);
}
