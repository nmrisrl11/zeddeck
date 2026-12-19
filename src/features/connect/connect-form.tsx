import { useId, useState, type ChangeEvent, type FormEvent } from "react";
import { EyeIcon, EyeOffIcon, Loader2Icon, LockIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { APP_CONFIG } from "@/config/app";
import { ConnectAdvancedFields } from "@/features/connect/connect-advanced-fields";
import { ConnectFormField } from "@/features/connect/connect-form-field";
import { getKeychainName } from "@/lib/platform";
import {
	MAX_GATEWAY_URL_LENGTH,
	MAX_LOGIN_PASSWORD_LENGTH,
	MAX_LOGIN_PATH_LENGTH,
	MAX_PROFILE_NAME_LENGTH,
	MAX_USERNAME_LENGTH,
	normalizeGatewayUrlInput,
	normalizeLoginPath,
	stripControlChars,
	validateGatewayUrl,
	validateLoginPath,
	validateProfileName,
	validateUsername,
} from "@/lib/validators";
import type { ConnectRouterPayload } from "@/types/router";

interface ConnectFormProps {
	defaultGatewayUrl?: string;
	defaultUsername?: string;
	defaultLoginPath?: string | null;
	hasSavedProfile?: boolean;
	isConnecting: boolean;
	disabled: boolean;
	onFieldEdit: () => void;
	onSubmit: (payload: ConnectRouterPayload) => void;
}

export function ConnectForm({
	defaultGatewayUrl,
	defaultUsername,
	defaultLoginPath,
	hasSavedProfile = false,
	isConnecting,
	disabled,
	onFieldEdit,
	onSubmit,
}: ConnectFormProps) {
	const [gatewayInput, setGatewayInput] = useState<string | null>(null);
	const [usernameInput, setUsernameInput] = useState<string | null>(null);
	const [loginPathInput, setLoginPathInput] = useState<string | null>(null);
	const [advancedOpen, setAdvancedOpen] = useState(false);
	const [password, setPassword] = useState("");
	const [showPassword, setShowPassword] = useState(false);
	const [saveCredentials, setSaveCredentials] = useState(false);
	const [profileName, setProfileName] = useState("");
	const [touched, setTouched] = useState({
		gw: false,
		user: false,
		pw: false,
		name: false,
		loginPath: false,
	});
	const [submitted, setSubmitted] = useState(false);

	const id = useId();
	const keychainName = getKeychainName();
	const gateway = gatewayInput ?? defaultGatewayUrl ?? APP_CONFIG.defaults.gatewayUrl;
	const username = usernameInput ?? defaultUsername ?? APP_CONFIG.defaults.username;
	const loginPath = loginPathInput ?? defaultLoginPath ?? "";

	const normalizedGateway = normalizeGatewayUrlInput(gateway);
	const gatewayValidation = validateGatewayUrl(normalizedGateway);
	const gatewayError =
		(touched.gw || submitted) && !gatewayValidation.valid ? gatewayValidation.error : null;

	const usernameValidation = validateUsername(username);
	const usernameError =
		(touched.user || submitted) && !usernameValidation.valid ? usernameValidation.error : null;

	const passwordError =
		(touched.pw || submitted) && password.length === 0 ? "Router password is required." : null;

	const normalizedLoginPath = normalizeLoginPath(loginPath);
	const loginPathValidationError = validateLoginPath(loginPath);
	const loginPathError =
		touched.loginPath || submitted || loginPath.trim().length > 0 ? loginPathValidationError : null;

	const profileNameValidation =
		saveCredentials && profileName.trim().length > 0
			? validateProfileName(profileName)
			: { valid: true as const, value: "" };
	const profileNameError =
		saveCredentials && (touched.name || submitted) && !profileNameValidation.valid
			? profileNameValidation.error
			: null;

	const handleChange =
		(setter: (value: string) => void, transform?: (value: string) => string) =>
		(event: ChangeEvent<HTMLInputElement>) => {
			setter(transform ? transform(event.target.value) : event.target.value);
			onFieldEdit();
		};

	const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		setSubmitted(true);
		setTouched({
			gw: true,
			user: true,
			pw: true,
			name: saveCredentials,
			loginPath: true,
		});

		if (normalizedGateway !== gateway) setGatewayInput(normalizedGateway);
		const trimmedUsername = username.trim();
		if (trimmedUsername !== username) setUsernameInput(trimmedUsername);

		if (loginPathValidationError !== null) {
			setAdvancedOpen(true);
		} else if (loginPath.length > 0 && (normalizedLoginPath ?? "") !== loginPath) {
			setLoginPathInput(normalizedLoginPath ?? "");
		}

		if (
			!gatewayValidation.valid ||
			!usernameValidation.valid ||
			password.length === 0 ||
			!profileNameValidation.valid ||
			loginPathValidationError !== null
		) {
			return;
		}

		onSubmit({
			gateway: gatewayValidation.value,
			username: usernameValidation.value,
			password,
			save: saveCredentials,
			...(saveCredentials && profileNameValidation.value.length > 0
				? { profileName: profileNameValidation.value }
				: {}),
			...(normalizedLoginPath !== null ? { loginPath: normalizedLoginPath } : {}),
		});
	};

	return (
		<form onSubmit={handleSubmit} noValidate className="space-y-3.5">
			<ConnectFormField
				id={`${id}-gw`}
				errorId={`${id}-gw-err`}
				label="Gateway URL"
				error={gatewayError}
			>
				<Input
					id={`${id}-gw`}
					type="url"
					value={gateway}
					maxLength={MAX_GATEWAY_URL_LENGTH}
					onChange={handleChange(setGatewayInput, (v) =>
						stripControlChars(v).slice(0, MAX_GATEWAY_URL_LENGTH),
					)}
					onBlur={() => {
						if (normalizedGateway !== gateway) setGatewayInput(normalizedGateway);
						setTouched((prev) => ({ ...prev, gw: true }));
					}}
					placeholder={APP_CONFIG.defaults.gatewayUrl}
					autoComplete="url"
					spellCheck={false}
					disabled={disabled}
					aria-required="true"
					aria-invalid={gatewayError !== null}
					aria-describedby={gatewayError ? `${id}-gw-err` : undefined}
					className="font-mono tabular-nums"
				/>
			</ConnectFormField>

			<ConnectFormField
				id={`${id}-user`}
				errorId={`${id}-user-err`}
				label="Username"
				error={usernameError}
			>
				<Input
					id={`${id}-user`}
					type="text"
					value={username}
					maxLength={MAX_USERNAME_LENGTH}
					onChange={handleChange(setUsernameInput, (v) =>
						stripControlChars(v).slice(0, MAX_USERNAME_LENGTH),
					)}
					onBlur={() => {
						const trimmed = username.trim();
						if (trimmed !== username) setUsernameInput(trimmed);
						setTouched((prev) => ({ ...prev, user: true }));
					}}
					placeholder={APP_CONFIG.defaults.username}
					autoComplete="username"
					spellCheck={false}
					disabled={disabled}
					aria-required="true"
					aria-invalid={usernameError !== null}
					aria-describedby={usernameError ? `${id}-user-err` : undefined}
				/>
			</ConnectFormField>

			<ConnectFormField
				id={`${id}-pw`}
				errorId={`${id}-pw-err`}
				label="Password"
				error={passwordError}
			>
				<div className="relative">
					<Input
						id={`${id}-pw`}
						type={showPassword ? "text" : "password"}
						value={password}
						maxLength={MAX_LOGIN_PASSWORD_LENGTH}
						onChange={handleChange(setPassword, (v) => v.slice(0, MAX_LOGIN_PASSWORD_LENGTH))}
						onBlur={() => setTouched((prev) => ({ ...prev, pw: true }))}
						autoComplete="current-password"
						disabled={disabled}
						aria-required="true"
						aria-invalid={passwordError !== null}
						aria-describedby={passwordError ? `${id}-pw-err` : undefined}
						className="pr-10"
					/>
					<Button
						type="button"
						variant="ghost"
						size="icon-xs"
						onClick={() => setShowPassword((prev) => !prev)}
						disabled={disabled}
						aria-label={showPassword ? "Hide password" : "Show password"}
						aria-pressed={showPassword}
						className="absolute top-1/2 right-1.5 -translate-y-1/2"
					>
						{showPassword ? (
							<EyeOffIcon className="size-3.5" aria-hidden="true" />
						) : (
							<EyeIcon className="size-3.5" aria-hidden="true" />
						)}
					</Button>
				</div>
			</ConnectFormField>

			<div className="flex items-center gap-2.5 pt-0.5">
				<Checkbox
					id={`${id}-save`}
					checked={saveCredentials}
					onCheckedChange={(checked) => setSaveCredentials(checked === true)}
					disabled={disabled}
				/>
				<Label
					htmlFor={`${id}-save`}
					className="cursor-pointer text-sm font-normal text-muted-foreground"
				>
					Save credentials in {keychainName}
				</Label>
			</div>

			{saveCredentials ? (
				<ConnectFormField
					id={`${id}-profile-name`}
					errorId={`${id}-profile-name-err`}
					label={
						<>
							Profile name <span className="font-normal text-muted-foreground">(optional)</span>
						</>
					}
					trailing={
						profileName.length > 0 ? (
							<span className="shrink-0 font-mono text-[11px] text-muted-foreground tabular-nums">
								{profileName.length}/{MAX_PROFILE_NAME_LENGTH}
							</span>
						) : null
					}
					error={profileNameError}
				>
					<Input
						id={`${id}-profile-name`}
						type="text"
						value={profileName}
						maxLength={MAX_PROFILE_NAME_LENGTH}
						onChange={handleChange(setProfileName, (v) =>
							stripControlChars(v).slice(0, MAX_PROFILE_NAME_LENGTH),
						)}
						onBlur={() => setTouched((prev) => ({ ...prev, name: true }))}
						placeholder="Home Router"
						disabled={disabled}
						aria-invalid={profileNameError !== null}
						aria-describedby={profileNameError ? `${id}-profile-name-err` : undefined}
					/>
				</ConnectFormField>
			) : null}

			<ConnectAdvancedFields
				idPrefix={id}
				open={advancedOpen}
				loginPath={loginPath}
				normalizedLoginPath={loginPathValidationError === null ? normalizedLoginPath : null}
				error={loginPathError}
				disabled={disabled}
				onToggle={() => setAdvancedOpen((prev) => !prev)}
				onChange={handleChange(setLoginPathInput, (v) =>
					stripControlChars(v).slice(0, MAX_LOGIN_PATH_LENGTH),
				)}
				onBlur={() => {
					if (
						loginPathValidationError === null &&
						loginPath.length > 0 &&
						(normalizedLoginPath ?? "") !== loginPath
					) {
						setLoginPathInput(normalizedLoginPath ?? "");
					}
					setTouched((prev) => ({ ...prev, loginPath: true }));
				}}
			/>

			<Button
				type="submit"
				variant={hasSavedProfile ? "secondary" : "default"}
				className="w-full"
				disabled={disabled}
			>
				{isConnecting ? (
					<>
						<Loader2Icon className="size-4 motion-safe:animate-spin" aria-hidden="true" />
						Connecting…
					</>
				) : (
					<>
						<LockIcon className="size-4" aria-hidden="true" />
						<span>Sign in to Router</span>
					</>
				)}
			</Button>
		</form>
	);
}
