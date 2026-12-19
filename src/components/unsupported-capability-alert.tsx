import { InfoIcon } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import type { RouterErrorPayload, RouterInfo } from "@/types/router";

export interface UnsupportedCapabilityAlertProps {
	feature: string;
	adapterLabel?: string;
	description?: string;
	className?: string;
}

/**
 * Returns `true` when an IPC error reports that the router adapter or ISP
 * firmware does not support a requested feature (distinct from account-role
 * `unsupportedPrivilege`).
 */
export function isUnsupportedFeatureError(error: RouterErrorPayload | null | undefined): boolean {
	return error?.code === "unsupportedFeature";
}

/**
 * Returns `true` when the connected router reports an F670L model identifier,
 * allowing PLDT-specific superadmin hints to remain helpful without assuming
 * PLDT on other router models or ISPs.
 */
function isF670lModel(info: RouterInfo | null | undefined): boolean {
	return /\bf670l\b/i.test(info?.model ?? "");
}

/**
 * Renders ISP-agnostic superadmin account phrasing, appending the `adminpldt`
 * example only when connected to an F670L router model.
 */
export function SuperadminAccountPhrase({ routerInfo }: { routerInfo?: RouterInfo | null }) {
	if (isF670lModel(routerInfo)) {
		return (
			<>
				a superadmin router account (such as{" "}
				<span className="font-mono text-foreground">adminpldt</span> on PLDT F670L gateways)
			</>
		);
	}
	return <>a superadmin router account</>;
}

/**
 * Calm passive notice (`role="note"`) displayed when a router model or ISP
 * firmware does not support a given capability.
 */
export function UnsupportedCapabilityAlert({
	feature,
	adapterLabel,
	description,
	className,
}: UnsupportedCapabilityAlertProps) {
	const trimmedAdapter = adapterLabel?.trim();
	const trimmedDescription = description?.trim();

	return (
		<Alert variant="caution" className={className}>
			<InfoIcon aria-hidden="true" />
			<AlertTitle>{feature} is not supported on this router model or ISP firmware.</AlertTitle>
			<AlertDescription>
				{trimmedDescription ? (
					<>
						<span>{trimmedDescription}</span>
						{trimmedAdapter ? (
							<span className="text-muted-foreground">
								Active adapter: <span className="font-mono text-foreground">{trimmedAdapter}</span>.
							</span>
						) : null}
					</>
				) : trimmedAdapter ? (
					<span>
						The detected adapter (
						<span className="font-mono text-foreground">{trimmedAdapter}</span>) or your ISP
						firmware does not expose {feature} controls.
					</span>
				) : (
					<span>This router model or ISP firmware does not expose {feature} controls.</span>
				)}
			</AlertDescription>
		</Alert>
	);
}
