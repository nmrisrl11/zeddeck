import { Loader2Icon, PencilIcon, Trash2Icon } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatGatewayHost } from "@/lib/formatters";
import type { SavedRouterProfile } from "@/types/router";

export interface SavedProfilesListProps {
	profiles: readonly SavedRouterProfile[];
	activeProfileId: string | null;
	forgettingId: string | null;
	disabled: boolean;
	onRename: (profile: SavedRouterProfile, host: string) => void;
	onForgetSingle: () => void;
	onDeleteProfile: (profileId: string) => void;
}

export function SavedProfilesList({
	profiles,
	activeProfileId,
	forgettingId,
	disabled,
	onRename,
	onForgetSingle,
	onDeleteProfile,
}: SavedProfilesListProps) {
	if (profiles.length === 0) {
		return (
			<div className="space-y-1">
				<p className="text-xs font-medium text-foreground">Not saved on this device</p>
				<p className="text-xs leading-relaxed text-muted-foreground">
					Passwords are never written to disk in plaintext or exposed to the UI.
				</p>
			</div>
		);
	}

	const isSingle = profiles.length === 1;

	return (
		<ul className="max-h-52 space-y-2 overflow-y-auto pr-0.5">
			{profiles.map((profile) => {
				const host = formatGatewayHost(profile.gatewayUrl) || profile.gatewayUrl;
				const isActive = profile.id === activeProfileId;
				const isRemoving = forgettingId === profile.id || (isSingle && forgettingId === "single");

				return (
					<li key={profile.id} className="rounded-md border border-border bg-card/80 p-2.5">
						<div className="flex min-w-0 items-center justify-between gap-2">
							<p
								title={profile.name}
								className="min-w-0 truncate text-xs font-medium text-foreground"
							>
								{profile.name || host}
							</p>
							<div className="flex shrink-0 items-center gap-1.5">
								{profile.hasSavedPassword ? (
									<Badge variant="secondary" className="px-1.5 py-0 text-[11px]">
										Keychain
									</Badge>
								) : null}
								{isActive ? (
									<Badge variant="status" className="gap-1 px-1.5 py-0 text-[11px]">
										<span className="size-1.5 rounded-full bg-status-online" aria-hidden="true" />
										<span>Active</span>
									</Badge>
								) : null}
							</div>
						</div>

						<p className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-muted-foreground">
							<span title={host} className="truncate font-mono tabular-nums">
								{host}
							</span>
							<span aria-hidden="true">·</span>
							<span title={profile.username} className="truncate font-mono text-foreground">
								{profile.username}
							</span>
							{profile.loginPath ? (
								<Badge
									variant="outline"
									title={`Login portal path: ${profile.loginPath}`}
									className="max-w-36 truncate px-1.5 py-0 font-mono text-[11px] text-muted-foreground"
								>
									{profile.loginPath}
								</Badge>
							) : null}
						</p>

						<div className="mt-2 flex flex-wrap items-center gap-1.5">
							<Button
								type="button"
								variant="outline"
								size="xs"
								disabled={disabled}
								onClick={() => onRename(profile, host)}
							>
								<PencilIcon className="size-3" aria-hidden="true" />
								<span>Rename</span>
							</Button>
							<Button
								type="button"
								variant="destructive-outline"
								size="xs"
								disabled={disabled}
								aria-label={
									isSingle ? "Forget Saved Credentials" : `Forget ${profile.name || host}`
								}
								onClick={() => (isSingle ? onForgetSingle() : onDeleteProfile(profile.id))}
							>
								{isRemoving ? (
									<>
										<Loader2Icon className="size-3 motion-safe:animate-spin" aria-hidden="true" />
										<span>Removing…</span>
									</>
								) : (
									<>
										<Trash2Icon className="size-3" aria-hidden="true" />
										<span>{isSingle ? "Forget Saved Credentials" : "Forget"}</span>
									</>
								)}
							</Button>
						</div>
					</li>
				);
			})}
		</ul>
	);
}
