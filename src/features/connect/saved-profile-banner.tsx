import { ArrowRightIcon, KeyRoundIcon, Loader2Icon, Trash2Icon } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { formatGatewayHost } from "@/lib/formatters";
import { getKeychainName } from "@/lib/platform";
import type { SavedRouterProfile } from "@/types/router";

export interface SavedProfileBannerProps {
	profiles: readonly SavedRouterProfile[];
	activeProfileId: string | null;
	connectingProfileId: string | null;
	forgettingProfileId: string | null;
	disabled: boolean;
	onConnectProfile: (profileId: string) => void;
	onForgetProfile: (profileId: string) => void;
}

function SingleProfileCard({
	profile,
	keychainName,
	isConnecting,
	isForgetting,
	disabled,
	onConnect,
	onForget,
}: {
	profile: SavedRouterProfile;
	keychainName: string;
	isConnecting: boolean;
	isForgetting: boolean;
	disabled: boolean;
	onConnect: () => void;
	onForget: () => void;
}) {
	const host = formatGatewayHost(profile.gatewayUrl) || profile.gatewayUrl;
	const hasDistinctName = profile.name.trim().length > 0 && profile.name.trim() !== host;
	const loginPath = profile.loginPath?.trim() || null;

	return (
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
					{hasDistinctName ? (
						<p title={profile.name} className="mt-0.5 truncate text-sm font-medium text-foreground">
							{profile.name}
						</p>
					) : null}
					<p
						title={host}
						className={
							hasDistinctName
								? "mt-0.5 truncate font-mono text-xs text-muted-foreground tabular-nums"
								: "mt-0.5 truncate font-mono text-sm font-medium text-foreground tabular-nums"
						}
					>
						{host}
					</p>
					<p title={profile.username} className="mt-0.5 truncate text-xs text-muted-foreground">
						Account: <span className="font-mono text-foreground">{profile.username}</span>
						{loginPath ? (
							<>
								<span className="mx-1.5" aria-hidden="true">
									·
								</span>
								<span
									title={`Portal path: ${loginPath}`}
									className="font-mono text-muted-foreground"
								>
									{loginPath}
								</span>
							</>
						) : null}
					</p>
				</div>
			</div>

			<div className="mt-3.5 flex items-center gap-2">
				<Button
					type="button"
					variant="default"
					size="sm"
					className="flex-1"
					disabled={disabled || !profile.hasSavedPassword}
					onClick={onConnect}
				>
					{isConnecting ? (
						<>
							<Loader2Icon className="size-3.5 motion-safe:animate-spin" aria-hidden="true" />
							<span>Connecting…</span>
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
	);
}

export function SavedProfileBanner({
	profiles,
	activeProfileId,
	connectingProfileId,
	forgettingProfileId,
	disabled,
	onConnectProfile,
	onForgetProfile,
}: SavedProfileBannerProps) {
	if (profiles.length === 0) {
		return null;
	}

	const keychainName = getKeychainName();

	return (
		<div className="space-y-4">
			{profiles.length === 1 ? (
				<SingleProfileCard
					profile={profiles[0]}
					keychainName={keychainName}
					isConnecting={connectingProfileId === profiles[0].id}
					isForgetting={forgettingProfileId === profiles[0].id}
					disabled={disabled}
					onConnect={() => onConnectProfile(profiles[0].id)}
					onForget={() => onForgetProfile(profiles[0].id)}
				/>
			) : (
				<section
					aria-label="Saved router profiles"
					className="rounded-xl border border-border bg-card p-3.5 shadow-2xs"
				>
					<div className="mb-3 flex items-center justify-between gap-2">
						<div className="flex min-w-0 items-center gap-2">
							<KeyRoundIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
							<p className="truncate text-xs font-medium text-foreground">
								Saved in {keychainName}
							</p>
						</div>
						<Badge variant="outline" className="shrink-0 font-mono tabular-nums">
							{profiles.length}
						</Badge>
					</div>

					<ul className="max-h-56 space-y-2 overflow-y-auto pr-0.5">
						{profiles.map((profile) => {
							const host = formatGatewayHost(profile.gatewayUrl) || profile.gatewayUrl;
							const loginPath = profile.loginPath?.trim() || null;
							const isActive = profile.id === activeProfileId;
							const isConnecting = connectingProfileId === profile.id;
							const isForgetting = forgettingProfileId === profile.id;

							return (
								<li key={profile.id} className="rounded-lg border border-border bg-muted/35 p-3">
									<div className="flex min-w-0 items-center justify-between gap-2">
										<p
											title={profile.name}
											className="min-w-0 truncate text-sm font-medium text-foreground"
										>
											{profile.name || host}
										</p>
										{isActive ? (
											<Badge variant="status" className="shrink-0 gap-1.5 px-1.5 py-0">
												<span
													className="size-1.5 rounded-full bg-status-online"
													aria-hidden="true"
												/>
												<span>Active</span>
											</Badge>
										) : null}
									</div>

									<p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-muted-foreground">
										<span title={host} className="truncate font-mono tabular-nums">
											{host}
										</span>
										<span aria-hidden="true">·</span>
										<span title={profile.username} className="truncate font-mono text-foreground">
											{profile.username}
										</span>
										{loginPath ? (
											<>
												<span aria-hidden="true">·</span>
												<span title={`Portal path: ${loginPath}`} className="truncate font-mono">
													{loginPath}
												</span>
											</>
										) : null}
									</p>

									<div className="mt-2.5 flex items-center gap-2">
										<Button
											type="button"
											variant={isActive ? "default" : "outline"}
											size="xs"
											className="h-7 flex-1"
											disabled={disabled || !profile.hasSavedPassword}
											onClick={() => onConnectProfile(profile.id)}
										>
											{isConnecting ? (
												<>
													<Loader2Icon
														className="size-3 motion-safe:animate-spin"
														aria-hidden="true"
													/>
													<span>Connecting…</span>
												</>
											) : (
												<>
													<span>
														{profile.hasSavedPassword ? "Quick Connect" : "No Saved Password"}
													</span>
													{profile.hasSavedPassword ? (
														<ArrowRightIcon className="size-3" aria-hidden="true" />
													) : null}
												</>
											)}
										</Button>
										<Button
											type="button"
											variant="destructive-outline"
											size="xs"
											className="h-7"
											disabled={disabled}
											aria-label={`Forget ${profile.name || host}`}
											onClick={() => onForgetProfile(profile.id)}
										>
											<Trash2Icon className="size-3" aria-hidden="true" />
											<span>{isForgetting ? "Removing…" : "Forget"}</span>
										</Button>
									</div>
								</li>
							);
						})}
					</ul>
				</section>
			)}

			<div className="flex items-center gap-3 py-0.5">
				<Separator className="flex-1 shrink data-[orientation=horizontal]:w-auto" />
				<span className="shrink-0 text-xs text-muted-foreground">Or sign in manually</span>
				<Separator className="flex-1 shrink data-[orientation=horizontal]:w-auto" />
			</div>
		</div>
	);
}
