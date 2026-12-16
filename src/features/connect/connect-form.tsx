import { useId, useState, type ChangeEvent, type FormEvent, type ReactNode } from "react";
import { EyeIcon, EyeOffIcon, Loader2Icon, LockIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { APP_CONFIG } from "@/config/app";
import { getKeychainName } from "@/lib/platform";
import {
	MAX_GATEWAY_URL_LENGTH,
	MAX_LOGIN_PASSWORD_LENGTH,
	MAX_USERNAME_LENGTH,
	normalizeGatewayUrlInput,
	stripControlChars,
	validateGatewayUrl,
	validateUsername,
} from "@/lib/validators";
import type { ConnectRouterPayload } from "@/types/router";

interface ConnectFormProps {
	defaultGatewayUrl?: string;
	defaultUsername?: string;
	hasSavedProfile?: boolean;
	isConnecting: boolean;
	disabled: boolean;
	onFieldEdit: () => void;
	onSubmit: (payload: ConnectRouterPayload) => void;
}

interface FormFieldProps {
	id: string;
	errorId: string;
	label: string;
	error: string | null;
	children: ReactNode;
}

function FormField({ id, errorId, label, error, children }: FormFieldProps) {
	return (
		<div className="space-y-1.5">
			<Label htmlFor={id}>{label}</Label>
			{children}
			{error ? (
				<p id={errorId} role="alert" className="text-xs text-destructive-text">
					{error}
				</p>
			) : null}
		</div>
	);
}

export function ConnectForm({
	defaultGatewayUrl,
	defaultUsername,
	hasSavedProfile = false,
	isConnecting,
	disabled,
	onFieldEdit,
	onSubmit,
}: ConnectFormProps) {
	const [gatewayInput, setGatewayInput] = useState<string | null>(null);
	const [usernameInput, setUsernameInput] = useState<string | null>(null);
	const [password, setPassword] = useState("");
	const [showPassword, setShowPassword] = useState(false);
	const [saveCredentials, setSaveCredentials] = useState(false);
	const [gatewayTouched, setGatewayTouched] = useState(false);
	const [usernameTouched, setUsernameTouched] = useState(false);
	const [passwordTouched, setPasswordTouched] = useState(false);
	const [submitted, setSubmitted] = useState(false);

	const id = useId();
	const keychainName = getKeychainName();
	const gateway = gatewayInput ?? defaultGatewayUrl ?? APP_CONFIG.defaults.gatewayUrl;
	const username = usernameInput ?? defaultUsername ?? APP_CONFIG.defaults.username;

	const normalizedGateway = normalizeGatewayUrlInput(gateway);
	const gatewayValidation = validateGatewayUrl(normalizedGateway);
	const gatewayError =
		(gatewayTouched || submitted) && !gatewayValidation.valid ? gatewayValidation.error : null;

	const usernameValidation = validateUsername(username);
	const usernameError =
		(usernameTouched || submitted) && !usernameValidation.valid ? usernameValidation.error : null;

	const passwordError =
		(passwordTouched || submitted) && password.length === 0 ? "Router password is required." : null;

	const handleChange =
		(setter: (value: string) => void, transform?: (value: string) => string) =>
		(event: ChangeEvent<HTMLInputElement>) => {
			const nextValue = transform ? transform(event.target.value) : event.target.value;
			setter(nextValue);
			onFieldEdit();
		};

	const handleGatewayBlur = () => {
		if (normalizedGateway !== gateway) {
			setGatewayInput(normalizedGateway);
		}
		setGatewayTouched(true);
	};

	const handleUsernameBlur = () => {
		const trimmed = username.trim();
		if (trimmed !== username) {
			setUsernameInput(trimmed);
		}
		setUsernameTouched(true);
	};

	const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		setSubmitted(true);
		setGatewayTouched(true);
		setUsernameTouched(true);
		setPasswordTouched(true);

		if (normalizedGateway !== gateway) {
			setGatewayInput(normalizedGateway);
		}
		const trimmedUsername = username.trim();
		if (trimmedUsername !== username) {
			setUsernameInput(trimmedUsername);
		}

		if (!gatewayValidation.valid || !usernameValidation.valid || password.length === 0) {
			return;
		}

		onSubmit({
			gateway: gatewayValidation.value,
			username: usernameValidation.value,
			password,
			save: saveCredentials,
		});
	};

	return (
		<form onSubmit={handleSubmit} noValidate className="space-y-3.5">
			<FormField id={`${id}-gw`} errorId={`${id}-gw-err`} label="Gateway URL" error={gatewayError}>
				<Input
					id={`${id}-gw`}
					type="url"
					value={gateway}
					maxLength={MAX_GATEWAY_URL_LENGTH}
					onChange={handleChange(setGatewayInput, (value) =>
						stripControlChars(value).slice(0, MAX_GATEWAY_URL_LENGTH),
					)}
					onBlur={handleGatewayBlur}
					placeholder={APP_CONFIG.defaults.gatewayUrl}
					autoComplete="url"
					spellCheck={false}
					disabled={disabled}
					aria-required="true"
					aria-invalid={gatewayError !== null}
					aria-describedby={gatewayError ? `${id}-gw-err` : undefined}
					className="font-mono tabular-nums"
				/>
			</FormField>

			<FormField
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
					onChange={handleChange(setUsernameInput, (value) =>
						stripControlChars(value).slice(0, MAX_USERNAME_LENGTH),
					)}
					onBlur={handleUsernameBlur}
					placeholder={APP_CONFIG.defaults.username}
					autoComplete="username"
					spellCheck={false}
					disabled={disabled}
					aria-required="true"
					aria-invalid={usernameError !== null}
					aria-describedby={usernameError ? `${id}-user-err` : undefined}
				/>
			</FormField>

			<FormField id={`${id}-pw`} errorId={`${id}-pw-err`} label="Password" error={passwordError}>
				<div className="relative">
					<Input
						id={`${id}-pw`}
						type={showPassword ? "text" : "password"}
						value={password}
						maxLength={MAX_LOGIN_PASSWORD_LENGTH}
						onChange={handleChange(setPassword, (value) =>
							value.slice(0, MAX_LOGIN_PASSWORD_LENGTH),
						)}
						onBlur={() => setPasswordTouched(true)}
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
			</FormField>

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
