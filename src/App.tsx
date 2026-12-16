import { LaptopIcon, RouterIcon, ShieldCheckIcon, WifiIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export default function App() {
	return (
		<div className="flex min-h-screen items-center justify-center bg-background p-6 text-foreground">
			<Card className="w-full max-w-xl">
				<CardHeader className="space-y-3">
					<div className="flex items-center justify-between">
						<div className="flex items-center gap-2.5">
							<div className="flex size-9 items-center justify-center rounded-lg bg-primary text-primary-foreground">
								<RouterIcon className="size-5" />
							</div>
							<div>
								<CardTitle className="text-xl tracking-tight">ZedDeck</CardTitle>
								<CardDescription>Local Desktop Control Center for ZTE F670L</CardDescription>
							</div>
						</div>
						<Badge variant="secondary">v0.1.0</Badge>
					</div>
				</CardHeader>

				<CardContent className="space-y-5">
					<div className="grid grid-cols-3 gap-3">
						<div className="space-y-1 rounded-lg border p-3">
							<LaptopIcon className="size-4 text-muted-foreground" />
							<p className="text-xs font-medium">Devices</p>
							<p className="text-xs text-muted-foreground">Wi-Fi & LAN</p>
						</div>
						<div className="space-y-1 rounded-lg border p-3">
							<WifiIcon className="size-4 text-muted-foreground" />
							<p className="text-xs font-medium">Wireless</p>
							<p className="text-xs text-muted-foreground">SSID & Password</p>
						</div>
						<div className="space-y-1 rounded-lg border p-3">
							<ShieldCheckIcon className="size-4 text-muted-foreground" />
							<p className="text-xs font-medium">Local Only</p>
							<p className="text-xs text-muted-foreground">192.168.1.1</p>
						</div>
					</div>

					<div className="flex items-center justify-between border-t pt-2">
						<p className="text-xs text-muted-foreground">
							Tauri v2 · React 19 · Tailwind CSS v4 · shadcn/ui (Radix)
						</p>
						<Button size="sm" disabled>
							Connect Router
						</Button>
					</div>
				</CardContent>
			</Card>
		</div>
	);
}
