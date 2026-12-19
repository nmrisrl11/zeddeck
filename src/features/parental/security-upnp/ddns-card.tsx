import { useId, useMemo, useState } from "react";
import {
	AlertCircleIcon,
	EyeIcon,
	EyeOffIcon,
	GlobeIcon,
	Loader2Icon,
	LockIcon,
	RotateCcwIcon,
} from "lucide-react";

import {
	isUnsupportedFeatureError,
	SuperadminAccountPhrase,
	UnsupportedCapabilityAlert,
} from "@/components/unsupported-capability-alert";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { getRouterErrorGuidance } from "@/lib/formatters";
import { cn } from "@/lib/utils";
import {
	MAX_DDNS_DOMAIN_LENGTH,
	MAX_DDNS_PASSWORD_LENGTH,
	MAX_DDNS_USERNAME_LENGTH,
	stripControlChars,
	validateDdnsUpdatePayload,
} from "@/lib/validators";
import type { FeatureLoadStatus } from "@/stores/router-store";
import type { DdnsConfig, DdnsUpdatePayload, RouterErrorPayload, RouterInfo } from "@/types/router";

const FALLBACK_PROVIDERS = ["DynDNS", "DtDNS", "No-IP", "easyDNS", "GNUDip.http"] as const;

export interface DdnsCardProps {
	config: DdnsConfig | null;
	status: FeatureLoadStatus;
	loadError: RouterErrorPayload | null;
	disabled: boolean;
	capabilitySupported?: boolean;
	adapterLabel?: string;
	routerInfo?: RouterInfo | null;
	onSave: (payload: DdnsUpdatePayload) => Promise<RouterErrorPayload | null>;
}

interface DdnsFormBodyProps {
	config: DdnsConfig;
	disabled: boolean;
	adapterLabel?: string;
	onSave: (payload: DdnsUpdatePayload) => Promise<RouterErrorPayload | null>;
}

function DdnsFormBody({ config, disabled, adapterLabel, onSave }: DdnsFormBodyProps) {
	const providers = useMemo(() => {
		const list =
			config.supportedProviders.length > 0
				? [...config.supportedProviders]
				: [...FALLBACK_PROVIDERS];
		const trimmed = config.provider.trim();
		if (trimmed.length > 0 && !list.includes(trimmed)) {
			list.unshift(trimmed);
		}
		return list;
	}, [config.supportedProviders, config.provider]);

	const [enabled, setEnabled] = useState(config.enabled);
	const [provider, setProvider] = useState(config.provider.trim() || (providers[0] ?? ""));
	const [username, setUsername] = useState(config.username);
	const [domainName, setDomainName] = useState(config.domainName);
	const [password, setPassword] = useState("");
	const [showPassword, setShowPassword] = useState(false);
	const [validationError, setValidationError] = useState<string | null>(null);
	const [submitError, setSubmitError] = useState<RouterErrorPayload | null>(null);
	const [isSaving, setIsSaving] = useState(false);

	const idPrefix = useId();
	const isDirty =
		enabled !== config.enabled ||
		provider !== (config.provider.trim() || (providers[0] ?? "")) ||
		username.trim() !== config.username.trim() ||
		domainName.trim().toLowerCase() !== config.domainName.trim().toLowerCase() ||
		password.length > 0;

	const isConnectedStatus = config.status.trim().toLowerCase() === "connected";
	const errorGuidance = submitError ? getRouterErrorGuidance(submitError) : null;

	function handleReset() {
		setEnabled(config.enabled);
		setProvider(config.provider.trim() || (providers[0] ?? ""));
		setUsername(config.username);
		setDomainName(config.domainName);
		setPassword("");
		setValidationError(null);
		setSubmitError(null);
	}

	async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (isSaving) return;

		const checked = validateDdnsUpdatePayload({
			enabled,
			provider,
			username,
			password: password.length > 0 ? password : null,
			domainName,
		});
		if (!checked.valid) {
			setValidationError(checked.error);
			return;
		}
		if (checked.value.enabled && !config.hasPassword && !checked.value.password) {
			setValidationError("Enter a DDNS account password before enabling Dynamic DNS.");
			return;
		}

		setValidationError(null);
		setSubmitError(null);
		setIsSaving(true);
		const err = await onSave(checked.value);
		if (err) {
			setSubmitError(err);
			setIsSaving(false);
			return;
		}
		setPassword("");
		setIsSaving(false);
	}

	return (
		<form
			onSubmit={(event) => void handleSubmit(event)}
			noValidate
			className="flex flex-1 flex-col justify-between"
		>
			<CardContent className="space-y-3.5 px-5 py-4">
				<div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-muted/35 px-3 py-2.5">
					<div className="flex min-w-0 items-center gap-2">
						<Label
							htmlFor={`${idPrefix}-ddns-en`}
							className="shrink-0 cursor-pointer text-xs font-medium text-foreground"
						>
							Enable Dynamic DNS
						</Label>
						{config.status ? (
							<Badge
								variant={isConnectedStatus ? "status" : "outline"}
								title={config.status}
								className="max-w-36 min-w-0 gap-1.5 text-[11px]"
							>
								<span
									className={cn(
										"size-1.5 shrink-0 rounded-full",
										isConnectedStatus ? "bg-status-online" : "bg-muted-foreground/45",
									)}
									aria-hidden="true"
								/>
								<span className="truncate">{config.status}</span>
							</Badge>
						) : null}
					</div>
					<Switch
						id={`${idPrefix}-ddns-en`}
						checked={enabled}
						disabled={disabled || isSaving}
						onCheckedChange={(checked) => {
							setEnabled(checked);
							setValidationError(null);
						}}
					/>
				</div>

				<div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
					<div className="space-y-1.5">
						<Label htmlFor={`${idPrefix}-provider`} className="text-xs font-medium text-foreground">
							DDNS Provider
						</Label>
						<Select
							value={provider}
							disabled={disabled || isSaving}
							onValueChange={(value) => {
								setProvider(value);
								setValidationError(null);
							}}
						>
							<SelectTrigger id={`${idPrefix}-provider`} size="sm" className="w-full text-xs">
								<SelectValue placeholder="Select provider…" />
							</SelectTrigger>
							<SelectContent>
								{providers.map((item) => (
									<SelectItem key={item} value={item} className="text-xs">
										{item}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
					</div>

					<div className="space-y-1.5">
						<Label htmlFor={`${idPrefix}-domain`} className="text-xs font-medium text-foreground">
							Domain Name
						</Label>
						<Input
							id={`${idPrefix}-domain`}
							type="text"
							value={domainName}
							maxLength={MAX_DDNS_DOMAIN_LENGTH}
							disabled={disabled || isSaving}
							placeholder="myhome.ddns.net"
							autoComplete="off"
							spellCheck={false}
							aria-invalid={Boolean(validationError)}
							aria-describedby={validationError ? `${idPrefix}-error` : undefined}
							onChange={(event) => {
								setDomainName(stripControlChars(event.target.value));
								setValidationError(null);
							}}
							className="h-8 font-mono text-xs"
						/>
					</div>
				</div>

				<div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
					<div className="space-y-1.5">
						<Label htmlFor={`${idPrefix}-user`} className="text-xs font-medium text-foreground">
							Username
						</Label>
						<Input
							id={`${idPrefix}-user`}
							type="text"
							value={username}
							maxLength={MAX_DDNS_USERNAME_LENGTH}
							disabled={disabled || isSaving}
							placeholder="DDNS account username"
							autoComplete="off"
							spellCheck={false}
							aria-invalid={Boolean(validationError)}
							aria-describedby={validationError ? `${idPrefix}-error` : undefined}
							onChange={(event) => {
								setUsername(stripControlChars(event.target.value));
								setValidationError(null);
							}}
							className="h-8 text-xs"
						/>
					</div>

					<div className="space-y-1.5">
						<Label htmlFor={`${idPrefix}-pass`} className="text-xs font-medium text-foreground">
							Password
						</Label>
						<div className="relative">
							<Input
								id={`${idPrefix}-pass`}
								type={showPassword ? "text" : "password"}
								value={password}
								maxLength={MAX_DDNS_PASSWORD_LENGTH}
								disabled={disabled || isSaving}
								placeholder={
									config.hasPassword
										? "Saved on router (leave blank to keep)"
										: "Enter DDNS password"
								}
								autoComplete="new-password"
								aria-invalid={Boolean(validationError)}
								aria-describedby={validationError ? `${idPrefix}-error` : undefined}
								onChange={(event) => {
									setPassword(event.target.value);
									setValidationError(null);
								}}
								className="h-8 pr-8 font-mono text-xs"
							/>
							<Button
								type="button"
								variant="ghost"
								size="icon-xs"
								disabled={disabled || isSaving}
								aria-label={showPassword ? "Hide DDNS password" : "Show DDNS password"}
								onClick={() => setShowPassword((prev) => !prev)}
								className="absolute top-1/2 right-1 -translate-y-1/2"
							>
								{showPassword ? (
									<EyeOffIcon className="size-3.5" aria-hidden="true" />
								) : (
									<EyeIcon className="size-3.5" aria-hidden="true" />
								)}
							</Button>
						</div>
					</div>
				</div>

				{validationError ? (
					<p id={`${idPrefix}-error`} role="alert" className="text-xs text-destructive-text">
						{validationError}
					</p>
				) : null}

				{isUnsupportedFeatureError(submitError) ? (
					<UnsupportedCapabilityAlert
						feature="Dynamic DNS (DDNS)"
						adapterLabel={adapterLabel}
						description={submitError?.message}
					/>
				) : errorGuidance ? (
					<Alert variant="destructive" className="rounded-lg">
						<AlertCircleIcon className="size-4" aria-hidden="true" />
						<AlertTitle>{errorGuidance.title}</AlertTitle>
						<AlertDescription>{errorGuidance.description}</AlertDescription>
					</Alert>
				) : null}
			</CardContent>

			<div className="flex items-center justify-between gap-2 border-t border-border px-5 py-3">
				<div>
					{isDirty ? (
						<Badge variant="warning" className="text-[11px]">
							Unsaved changes
						</Badge>
					) : null}
				</div>
				<div className="flex items-center gap-2">
					<Button
						type="button"
						variant="ghost"
						size="sm"
						disabled={disabled || isSaving || !isDirty}
						onClick={handleReset}
					>
						<RotateCcwIcon className="size-3.5" aria-hidden="true" />
						<span>Reset</span>
					</Button>
					<Button type="submit" size="sm" disabled={disabled || isSaving || !isDirty}>
						{isSaving ? (
							<>
								<Loader2Icon className="size-3.5 motion-safe:animate-spin" aria-hidden="true" />
								<span>Saving…</span>
							</>
						) : (
							<span>Save DDNS</span>
						)}
					</Button>
				</div>
			</div>
		</form>
	);
}

export function DdnsCard({
	config,
	status,
	loadError,
	disabled,
	capabilitySupported = true,
	adapterLabel,
	routerInfo,
	onSave,
}: DdnsCardProps) {
	const isFeatureUnsupported = !capabilitySupported || isUnsupportedFeatureError(loadError);
	const errorGuidance =
		!isFeatureUnsupported && loadError ? getRouterErrorGuidance(loadError) : null;

	return (
		<Card className="flex flex-col justify-between gap-0 rounded-xl border-border bg-card py-0 shadow-none">
			<CardHeader className="border-b border-border px-5 py-4">
				<CardTitle>
					<h3 className="flex items-center gap-2 text-sm leading-none font-semibold text-foreground">
						<GlobeIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
						<span>Dynamic DNS (DDNS)</span>
					</h3>
				</CardTitle>
				<CardDescription className="text-xs text-muted-foreground">
					Keep a dynamic WAN IPv4 address mapped to a stable hostname. Passwords are encrypted
					before transmission and never read back.
				</CardDescription>
			</CardHeader>

			{isFeatureUnsupported ? (
				<CardContent className="px-5 py-4">
					<UnsupportedCapabilityAlert
						feature="Dynamic DNS (DDNS)"
						adapterLabel={adapterLabel}
						description={isUnsupportedFeatureError(loadError) ? loadError?.message : undefined}
					/>
				</CardContent>
			) : status === "unsupported" ? (
				<CardContent className="px-5 py-4">
					<div className="flex items-center gap-3 rounded-lg border border-border bg-muted/35 px-4 py-3 text-xs text-muted-foreground">
						<LockIcon className="size-4 shrink-0" aria-hidden="true" />
						<span>
							Dynamic DNS configuration requires signing in with{" "}
							<SuperadminAccountPhrase routerInfo={routerInfo} />.
						</span>
					</div>
				</CardContent>
			) : status === "error" && !config && errorGuidance ? (
				<CardContent className="px-5 py-4">
					<Alert variant="destructive" className="rounded-lg">
						<AlertCircleIcon className="size-4" aria-hidden="true" />
						<AlertTitle>{errorGuidance.title}</AlertTitle>
						<AlertDescription>{errorGuidance.description}</AlertDescription>
					</Alert>
				</CardContent>
			) : !config ? (
				<CardContent className="px-5 py-4">
					<div className="rounded-lg border border-border bg-muted/35 px-4 py-3 text-xs text-muted-foreground">
						Loading Dynamic DNS configuration…
					</div>
				</CardContent>
			) : (
				<DdnsFormBody
					key={`${config.enabled}-${config.provider}-${config.username}-${config.domainName}-${config.hasPassword}`}
					config={config}
					disabled={disabled}
					adapterLabel={adapterLabel}
					onSave={onSave}
				/>
			)}
		</Card>
	);
}
