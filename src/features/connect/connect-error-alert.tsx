import { AlertCircleIcon } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { getRouterErrorGuidance } from "@/lib/formatters";
import type { RouterErrorPayload } from "@/types/router";

interface ConnectErrorAlertProps {
	error: RouterErrorPayload;
}

export function ConnectErrorAlert({ error }: ConnectErrorAlertProps) {
	const guidance = getRouterErrorGuidance(error);

	return (
		<Alert
			variant="destructive"
			role="alert"
			className="border-destructive/35 bg-destructive/10 text-destructive"
		>
			<AlertCircleIcon className="size-4" aria-hidden="true" />
			<AlertTitle className="text-foreground">{guidance.title}</AlertTitle>
			<AlertDescription className="text-muted-foreground">
				<p>{guidance.description}</p>
			</AlertDescription>
		</Alert>
	);
}
