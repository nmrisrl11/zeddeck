import { Button } from "@/components/ui/button";
import {
	applyDdnsSimAction,
	applyDhcpSimAction,
	applyPortForwardingSimAction,
	applySecuritySimAction,
	applyUrlFilterSimAction,
	applyWifiRfSimAction,
} from "@/dev/actions/group2-actions";
import { SimSection } from "@/dev/ui/sim-section";
import { useRouterStore } from "@/stores/router-store";

export function SimNetworkControls() {
	const dhcpStatus = useRouterStore((s) => s.dhcpStatus);
	const wifiRfStatus = useRouterStore((s) => s.wifiRfStatus);
	const portFwdStatus = useRouterStore((s) => s.portForwardingStatus);
	const urlFilterStatus = useRouterStore((s) => s.urlFilterStatus);
	const urlFilterMode = useRouterStore((s) => s.urlFilterState?.mode ?? "blacklist");
	const securityStatus = useRouterStore((s) => s.securityStatus);
	const dmzEnabled = useRouterStore((s) => s.securityState?.dmz.enabled ?? false);
	const fwLevel = useRouterStore((s) => s.securityState?.firewall.level ?? "medium");
	const upnpEnabled = useRouterStore((s) => s.securityState?.upnp.enabled ?? true);
	const ddnsStatus = useRouterStore((s) => s.ddnsStatus);
	const ddnsState = useRouterStore((s) => s.ddnsConfig?.status ?? "Disconnected");

	return (
		<>
			<SimSection title="DHCP & Static Leases" hint={dhcpStatus}>
				<div className="flex flex-wrap gap-1.5">
					<Button
						type="button"
						size="xs"
						variant="outline"
						onClick={() => applyDhcpSimAction("seed")}
					>
						Seed Leases
					</Button>
					<Button
						type="button"
						size="xs"
						variant="secondary"
						onClick={() => applyDhcpSimAction("clear")}
					>
						Clear Leases
					</Button>
					<Button
						type="button"
						size="xs"
						variant={dhcpStatus === "unsupported" ? "default" : "outline"}
						onClick={() => applyDhcpSimAction("toggleUnsupported")}
					>
						Unsupported
					</Button>
				</div>
			</SimSection>

			<SimSection title="Manual Wi-Fi RF" hint={wifiRfStatus}>
				<div className="flex flex-wrap gap-1.5">
					<Button
						type="button"
						size="xs"
						variant="outline"
						onClick={() => applyWifiRfSimAction("auto")}
					>
						Default (Auto)
					</Button>
					<Button
						type="button"
						size="xs"
						variant="outline"
						onClick={() => applyWifiRfSimAction("manual80")}
					>
						Manual 80 MHz
					</Button>
					<Button
						type="button"
						size="xs"
						variant={wifiRfStatus === "unsupported" ? "default" : "outline"}
						onClick={() => applyWifiRfSimAction("toggleUnsupported")}
					>
						Unsupported
					</Button>
				</div>
			</SimSection>

			<SimSection title="Access Control & Security" hint={`${fwLevel} · ${ddnsState}`}>
				<div className="flex flex-wrap gap-1.5">
					<Button
						type="button"
						size="xs"
						variant="outline"
						onClick={() => applyPortForwardingSimAction("seed")}
					>
						Seed Port Fwd
					</Button>
					<Button
						type="button"
						size="xs"
						variant="secondary"
						onClick={() => applyPortForwardingSimAction("clear")}
					>
						Clear Port Fwd
					</Button>
					<Button
						type="button"
						size="xs"
						variant={portFwdStatus === "unsupported" ? "default" : "outline"}
						onClick={() => applyPortForwardingSimAction("toggleUnsupported")}
					>
						PF Unsupported
					</Button>
					<Button
						type="button"
						size="xs"
						variant="outline"
						onClick={() => applyUrlFilterSimAction("seed")}
					>
						Seed URLs
					</Button>
					<Button
						type="button"
						size="xs"
						variant="secondary"
						onClick={() => applyUrlFilterSimAction("clear")}
					>
						Clear URLs
					</Button>
					<Button
						type="button"
						size="xs"
						variant={urlFilterMode === "whitelist" ? "default" : "outline"}
						onClick={() => applyUrlFilterSimAction("toggleWhitelist")}
					>
						URL Whitelist
					</Button>
					<Button
						type="button"
						size="xs"
						variant={urlFilterStatus === "unsupported" ? "default" : "outline"}
						onClick={() => applyUrlFilterSimAction("toggleUnsupported")}
					>
						URL Unsupported
					</Button>
					<Button
						type="button"
						size="xs"
						variant={dmzEnabled ? "destructive-outline" : "outline"}
						onClick={() => applySecuritySimAction("toggleDmz")}
					>
						DMZ: {dmzEnabled ? "ON" : "OFF"}
					</Button>
					<Button
						type="button"
						size="xs"
						variant="outline"
						onClick={() => applySecuritySimAction("cycleFirewall")}
					>
						Firewall: {fwLevel}
					</Button>
					<Button
						type="button"
						size="xs"
						variant="outline"
						onClick={() => applySecuritySimAction("toggleUpnp")}
					>
						UPnP: {upnpEnabled ? "ON" : "OFF"}
					</Button>
					<Button
						type="button"
						size="xs"
						variant="outline"
						onClick={() => applyDdnsSimAction("cycleStatus")}
					>
						Cycle DDNS
					</Button>
					<Button
						type="button"
						size="xs"
						variant={securityStatus === "unsupported" ? "default" : "outline"}
						onClick={() => applySecuritySimAction("toggleUnsupported")}
					>
						Sec Unsupported
					</Button>
					<Button
						type="button"
						size="xs"
						variant={ddnsStatus === "unsupported" ? "default" : "outline"}
						onClick={() => applyDdnsSimAction("toggleUnsupported")}
					>
						DDNS Unsupported
					</Button>
				</div>
			</SimSection>
		</>
	);
}
