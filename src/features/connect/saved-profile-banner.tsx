import { ArrowRightIcon, KeyRoundIcon, Loader2Icon, Trash2Icon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { formatGatewayHost } from "@/lib/formatters";
import { getKeychainName } from "@/lib/platform";
import type { SavedProfile } from "@/types/router";

interface SavedProfileBannerProps {
	profile: SavedProfile;
	isConnecting: boolean;
	isForgetting: boolean;
	disabled: boolean;
	onConnectSaved: () => void;
	onForget: () => void;
}

export function SavedProfileBanner({
	profile,
	isConnecting,
	isForgetting,
	disabled,
	onConnectSaved,
	onForget,
}: SavedProfileBannerProps) {
	const host = formatGatewayHost(profile.gatewayUrl) || profile.gatewayUrl;
	const keychainName = getKeychainName();

	return (
		<div className="space-y-4">
			<section
				aria-label="Saved router profile"
				className="rounded-xl border border-border bg-card p-4 shadow-2xs"
			>
				<div className="flex min-w-0 items-start gap-3">
					<div className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg border border-border bg-muted text-foreground">
						<KeyRoundIcon className="size-4" aria-hidden="true" />
					</div>
					<div className="min-w-0 flex-1">
						<p className="text-xs font-medium text-muted-foreground">Saved in {keychainName}</p>
						<p
							title={host}
							className="mt-0.5 truncate font-mono text-sm font-medium text-foreground tabular-nums"
						>
							{host}
						</p>
						<p title={profile.username} className="mt-0.5 truncate text-xs text-muted-foreground">
							Account: <span className="font-mono text-foreground">{profile.username}</span>
						</p>
					</div>
				</div>

				<div className="mt-3.5 flex items-center gap-2">
					<Button
						type="button"
						variant="default"
						size="sm"
						className="flex-1"
						disabled={disabled}
						onClick={onConnectSaved}
					>
						{isConnecting ? (
							<>
								<Loader2Icon className="size-3.5 motion-safe:animate-spin" aria-hidden="true" />
								Connecting…
							</>
						) : (
							<>
								<span>Quick Connect</span>
								<ArrowRightIcon className="size-3.5" aria-hidden="true" />
							</>
						)}
					</Button>
					<Button
						type="button"
						variant="destructive-outline"
						size="sm"
						disabled={disabled}
						aria-label="Forget saved credentials"
						onClick={onForget}
					>
						<Trash2Icon className="size-3.5" aria-hidden="true" />
						<span>{isForgetting ? "Removing…" : "Forget"}</span>
					</Button>
				</div>
			</section>

			<div className="flex items-center gap-3 py-0.5">
				<Separator className="flex-1 shrink data-[orientation=horizontal]:w-auto" />
				<span className="shrink-0 text-xs text-muted-foreground">Or sign in manually</span>
				<Separator className="flex-1 shrink data-[orientation=horizontal]:w-auto" />
			</div>
		</div>
	);
}
