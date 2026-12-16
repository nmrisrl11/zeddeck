import { useEffect } from "react";

import { AppShell } from "@/components/layout";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ConnectScreen } from "@/features/connect";
import { useRouterPolling } from "@/hooks/use-router-polling";
import { useRouterStore } from "@/stores/router-store";

export default function App() {
	const isConnected = useRouterStore((state) => state.connection.status === "connected");
	const loadSavedProfile = useRouterStore((state) => state.loadSavedProfile);

	useEffect(() => {
		void loadSavedProfile();
	}, [loadSavedProfile]);

	useRouterPolling();

	return (
		<TooltipProvider delayDuration={300}>
			{isConnected ? <AppShell /> : <ConnectScreen />}
		</TooltipProvider>
	);
}
