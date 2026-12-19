import { useEffect, useState } from "react";
import { ShieldCheckIcon } from "lucide-react";

import { ZedDeckLogo } from "@/components/brand/zeddeck-logo";
import { ProjectLinks } from "@/components/project-links";
import { ThemeToggle } from "@/components/theme-toggle";
import { APP_CONFIG } from "@/config/app";
import { ConnectErrorAlert } from "@/features/connect/connect-error-alert";
import { ConnectForm } from "@/features/connect/connect-form";
import { ConnectHeroVisual } from "@/features/connect/connect-hero-visual";
import { SavedProfileBanner } from "@/features/connect/saved-profile-banner";
import { formatGatewayHost } from "@/lib/formatters";
import { detectPlatform } from "@/lib/platform";
import { useRouterStore } from "@/stores/router-store";
import type { ConnectRouterPayload } from "@/types/router";

type ConnectAttemptSource = "manual" | "saved" | null;

interface DatasheetSpec {
	id: string;
	label: string;
	value: string;
}

function getShortKeychainLabel(): string {
	switch (detectPlatform()) {
		case "windows":
			return "Cred. Manager";
		case "macos":
			return "macOS Keychain";
		case "linux":
			return "Linux Keyring";
		case "unknown":
			return "Native Vault";
	}
}

export function ConnectScreen() {
	const connection = useRouterStore((state) => state.connection);
	const savedProfile = useRouterStore((state) => state.savedProfile);
	const savedProfiles = useRouterStore((state) => state.savedProfiles);
	const savedProfilesLoaded = useRouterStore((state) => state.savedProfilesLoaded);
	const loadSavedProfiles = useRouterStore((state) => state.loadSavedProfiles);

	const [attemptSource, setAttemptSource] = useState<ConnectAttemptSource>(null);
	const [connectingProfileId, setConnectingProfileId] = useState<string | null>(null);
	const [forgettingProfileId, setForgettingProfileId] = useState<string | null>(null);

	useEffect(() => {
		if (!savedProfilesLoaded) {
			void loadSavedProfiles();
		}
	}, [savedProfilesLoaded, loadSavedProfiles]);

	const isConnecting = connection.status === "connecting";
	const isForgetting = forgettingProfileId !== null;
	const isBusy = isConnecting || isForgetting;

	const visibleProfiles =
		savedProfiles.profiles.length > 1
			? savedProfiles.profiles
			: savedProfiles.profiles.filter((profile) => profile.hasSavedPassword);
	const hasSavedProfiles = visibleProfiles.length > 0;

	const activeProfile =
		(savedProfiles.activeProfileId
			? savedProfiles.profiles.find((p) => p.id === savedProfiles.activeProfileId)
			: undefined) ??
		savedProfiles.profiles[0] ??
		null;

	const defaultGatewayUrl = activeProfile?.gatewayUrl ?? savedProfile?.gatewayUrl;
	const defaultUsername = activeProfile?.username ?? savedProfile?.username;
	const defaultLoginPath = activeProfile?.loginPath ?? savedProfile?.loginPath ?? null;
	const savedGatewayHost = defaultGatewayUrl ? formatGatewayHost(defaultGatewayUrl) : undefined;

	const datasheetSpecs: readonly DatasheetSpec[] = [
		{ id: "lan", label: "Direct LAN", value: "RFC1918 only" },
		{ id: "keychain", label: "OS Keychain", value: getShortKeychainLabel() },
		{ id: "cloud", label: "Zero Cloud", value: "Local Rust core" },
	];

	const handleFieldEdit = () => {
		if (useRouterStore.getState().connection.status === "error") {
			useRouterStore.getState().clearError();
		}
	};

	const handleManualSubmit = (payload: ConnectRouterPayload) => {
		setAttemptSource("manual");
		setConnectingProfileId(null);
		void useRouterStore.getState().connect(payload);
	};

	const handleConnectProfile = (profileId: string) => {
		setAttemptSource("saved");
		setConnectingProfileId(profileId);
		if (visibleProfiles.length === 1) {
			void useRouterStore.getState().connectSaved();
		} else {
			void useRouterStore.getState().connectSavedProfile(profileId);
		}
	};

	const handleForgetProfile = (profileId: string) => {
		setForgettingProfileId(profileId);
		void useRouterStore
			.getState()
			.deleteRouterProfile(profileId)
			.finally(() => setForgettingProfileId(null));
	};

	return (
		<div className="flex h-dvh w-full flex-col overflow-hidden bg-background text-foreground">
			<main className="grid min-h-0 flex-1 grid-cols-1 md:grid-cols-[minmax(360px,0.96fr)_minmax(0,1.04fr)]">
				<section
					aria-label={`${APP_CONFIG.name} overview`}
					className="relative hidden flex-col overflow-hidden border-r border-border bg-sidebar p-6 md:flex lg:p-10"
				>
					<div
						aria-hidden="true"
						className="pointer-events-none absolute inset-0 opacity-55"
						style={{
							backgroundImage: "radial-gradient(var(--border) 1px, transparent 1px)",
							backgroundSize: "20px 20px",
						}}
					/>

					<div className="relative mx-auto flex h-full w-full max-w-110 flex-col justify-between">
						<div className="flex items-center gap-3">
							<ZedDeckLogo size="md" />
							<div className="min-w-0">
								<p className="truncate text-base leading-tight font-semibold tracking-tight text-sidebar-foreground">
									{APP_CONFIG.name}
								</p>
								<p className="mt-0.5 truncate font-mono text-xs text-muted-foreground">
									{APP_CONFIG.subtitle}
								</p>
							</div>
						</div>

						<div className="my-auto space-y-5 py-4">
							<div className="space-y-2">
								<p className="text-xl leading-snug font-semibold tracking-tight text-sidebar-foreground lg:text-2xl">
									{APP_CONFIG.tagline}
								</p>
								<p className="text-xs leading-relaxed text-muted-foreground lg:text-sm">
									{APP_CONFIG.description}
								</p>
							</div>

							<ConnectHeroVisual gatewayHost={savedGatewayHost} />

							<dl className="grid grid-cols-3 divide-x divide-border border-y border-border py-2.5">
								{datasheetSpecs.map((spec) => (
									<div key={spec.id} className="min-w-0 px-3 first:pl-0 last:pr-0">
										<dt className="truncate text-xs font-medium text-foreground">{spec.label}</dt>
										<dd className="mt-0.5 truncate font-mono text-[11px] text-muted-foreground">
											{spec.value}
										</dd>
									</div>
								))}
							</dl>
						</div>

						<div className="flex items-center justify-between gap-4 border-t border-border pt-3.5 font-mono text-xs text-muted-foreground">
							<span className="truncate">Target · {APP_CONFIG.compatibility.supportedFamily}</span>
							<span className="shrink-0">Scope · {APP_CONFIG.compatibility.networkScope}</span>
						</div>
					</div>
				</section>

				<section
					aria-label="Router authentication"
					className="flex min-h-0 flex-col overflow-hidden bg-background"
				>
					<div className="flex h-14 shrink-0 items-center justify-between gap-3 px-6 md:justify-end">
						<div className="flex items-center gap-2.5 md:hidden">
							<ZedDeckLogo size="sm" />
							<span className="text-sm font-semibold tracking-tight text-foreground">
								{APP_CONFIG.name}
							</span>
						</div>
						<ThemeToggle variant="segmented" size="sm" />
					</div>

					<div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-6 pb-6 lg:px-10">
						<div className="mx-auto my-auto w-full max-w-100 space-y-5 py-2">
							<div className="space-y-1">
								<h1 className="text-xl font-semibold tracking-tight text-foreground">
									Connect to your router
								</h1>
								<p className="text-sm text-muted-foreground">
									{APP_CONFIG.name} talks directly to your local gateway. Credentials never leave
									this PC.
								</p>
							</div>

							{connection.status === "error" ? (
								<ConnectErrorAlert error={connection.error} />
							) : null}

							{hasSavedProfiles ? (
								<SavedProfileBanner
									profiles={visibleProfiles}
									activeProfileId={savedProfiles.activeProfileId}
									connectingProfileId={
										isConnecting && attemptSource === "saved" ? connectingProfileId : null
									}
									forgettingProfileId={forgettingProfileId}
									disabled={isBusy}
									onConnectProfile={handleConnectProfile}
									onForgetProfile={handleForgetProfile}
								/>
							) : null}

							<ConnectForm
								defaultGatewayUrl={defaultGatewayUrl}
								defaultUsername={defaultUsername}
								defaultLoginPath={defaultLoginPath}
								hasSavedProfile={hasSavedProfiles}
								isConnecting={isConnecting && attemptSource === "manual"}
								disabled={isBusy}
								onFieldEdit={handleFieldEdit}
								onSubmit={handleManualSubmit}
							/>
						</div>
					</div>
				</section>
			</main>

			<footer className="flex shrink-0 items-center justify-between gap-4 border-t border-border bg-background/95 px-6 py-2 text-xs text-muted-foreground">
				<p className="min-w-0 truncate">{APP_CONFIG.compatibility.disclaimer}</p>
				<div className="flex shrink-0 items-center gap-3">
					<span className="hidden shrink-0 items-center gap-1.5 font-mono text-[11px] md:inline-flex">
						<ShieldCheckIcon className="size-3.5 shrink-0" aria-hidden="true" />
						<span>{APP_CONFIG.compatibility.localOnlyLabel}</span>
					</span>
					<span className="hidden h-3 w-px bg-border md:block" aria-hidden="true" />
					<ProjectLinks variant="footer" />
				</div>
			</footer>
		</div>
	);
}
