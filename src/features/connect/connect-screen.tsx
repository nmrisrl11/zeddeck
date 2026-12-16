import { useState } from "react";
import { RouterIcon, ShieldCheckIcon } from "lucide-react";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ConnectErrorAlert } from "@/features/connect/connect-error-alert";
import { ConnectForm } from "@/features/connect/connect-form";
import { SavedProfileBanner } from "@/features/connect/saved-profile-banner";
import { useRouterStore } from "@/stores/router-store";
import type { ConnectRouterPayload } from "@/types/router";

type ConnectAttemptSource = "manual" | "saved" | null;

export function ConnectScreen() {
	const connection = useRouterStore((state) => state.connection);
	const savedProfile = useRouterStore((state) => state.savedProfile);

	const [attemptSource, setAttemptSource] = useState<ConnectAttemptSource>(null);
	const [isForgetting, setIsForgetting] = useState(false);

	const isConnecting = connection.status === "connecting";
	const isBusy = isConnecting || isForgetting;

	const handleFieldEdit = () => {
		if (useRouterStore.getState().connection.status === "error") {
			useRouterStore.getState().clearError();
		}
	};

	const handleManualSubmit = (payload: ConnectRouterPayload) => {
		setAttemptSource("manual");
		void useRouterStore.getState().connect(payload);
	};

	const handleConnectSaved = () => {
		setAttemptSource("saved");
		void useRouterStore.getState().connectSaved();
	};

	const handleForgetSaved = () => {
		setIsForgetting(true);
		void useRouterStore
			.getState()
			.forgetSavedProfile()
			.finally(() => setIsForgetting(false));
	};

	return (
		<main className="flex min-h-dvh flex-col items-center justify-center bg-background px-4 py-8">
			<div className="w-full max-w-md space-y-4">
				<Card className="gap-5 rounded-xl border-border bg-card py-6 shadow-none">
					<CardHeader className="gap-3">
						<div className="flex items-center gap-3">
							<div className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-border bg-muted text-primary">
								<RouterIcon className="size-4" aria-hidden="true" />
							</div>
							<div className="min-w-0">
								<CardTitle className="text-lg tracking-tight">
									<h1>Connect to your router</h1>
								</CardTitle>
								<p className="text-xs font-medium text-muted-foreground">ZedDeck</p>
							</div>
						</div>
						<CardDescription>
							ZedDeck talks directly to your local gateway. Credentials never leave this PC.
						</CardDescription>
					</CardHeader>

					<CardContent className="space-y-4">
						{connection.status === "error" ? <ConnectErrorAlert error={connection.error} /> : null}

						{savedProfile?.hasSavedPassword ? (
							<SavedProfileBanner
								profile={savedProfile}
								isConnecting={isConnecting && attemptSource === "saved"}
								isForgetting={isForgetting}
								disabled={isBusy}
								onConnectSaved={handleConnectSaved}
								onForget={handleForgetSaved}
							/>
						) : null}

						<ConnectForm
							defaultGatewayUrl={savedProfile?.gatewayUrl}
							defaultUsername={savedProfile?.username}
							isConnecting={isConnecting && attemptSource === "manual"}
							disabled={isBusy}
							onFieldEdit={handleFieldEdit}
							onSubmit={handleManualSubmit}
						/>
					</CardContent>
				</Card>

				<footer className="space-y-1 text-center text-xs text-muted-foreground">
					<p className="inline-flex items-center justify-center gap-1.5 font-medium text-foreground">
						<ShieldCheckIcon className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
						<span>100% local · zero cloud</span>
					</p>
					<p>
						Open-source local tool for ZTE F670L routers. Not affiliated with ZTE Corporation or
						PLDT.
					</p>
				</footer>
			</div>
		</main>
	);
}
