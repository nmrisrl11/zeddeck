import { useId, useState, type ChangeEvent, type FormEvent, type ReactNode } from "react";
import { EyeIcon, EyeOffIcon, Loader2Icon, LockIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getKeychainName } from "@/lib/platform";
import { validateGatewayUrl } from "@/lib/validators";
import type { ConnectRouterPayload } from "@/types/router";

const DEFAULT_GATEWAY_URL = "https://192.168.1.1";
const DEFAULT_USERNAME = "admin";

interface ConnectFormProps {
	defaultGatewayUrl?: string;
	defaultUsername?: string;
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
				<p id={errorId} role="alert" className="text-xs text-destructive">
					{error}
				</p>
			) : null}
		</div>
	);
}

export function ConnectForm({
	defaultGatewayUrl,
	defaultUsername,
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
	const [submitted, setSubmitted] = useState(false);

	const id = useId();
	const keychainName = getKeychainName();
	const gateway = gatewayInput ?? defaultGatewayUrl ?? DEFAULT_GATEWAY_URL;
	const username = usernameInput ?? defaultUsername ?? DEFAULT_USERNAME;

	const gatewayValidation = validateGatewayUrl(gateway);
	const gatewayError =
		(gatewayTouched || submitted) && !gatewayValidation.valid ? gatewayValidation.error : null;
	const usernameError = submitted && username.trim().length === 0 ? "Username is required." : null;
	const passwordError = submitted && password.length === 0 ? "Router password is required." : null;

	const handleChange =
		(setter: (value: string) => void) => (event: ChangeEvent<HTMLInputElement>) => {
			setter(event.target.value);
			onFieldEdit();
		};

	const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		setSubmitted(true);
		setGatewayTouched(true);

		const trimmedUsername = username.trim();
		if (!gatewayValidation.valid || trimmedUsername.length === 0 || password.length === 0) {
			return;
		}

		onSubmit({
			gateway: gatewayValidation.value,
			username: trimmedUsername,
			password,
			save: saveCredentials,
		});
	};

	return (
		<form onSubmit={handleSubmit} noValidate className="space-y-4">
			<FormField id={`${id}-gw`} errorId={`${id}-gw-err`} label="Gateway URL" error={gatewayError}>
				<Input
					id={`${id}-gw`}
					type="url"
					value={gateway}
					onChange={handleChange(setGatewayInput)}
					onBlur={() => setGatewayTouched(true)}
					placeholder={DEFAULT_GATEWAY_URL}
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
					onChange={handleChange(setUsernameInput)}
					placeholder={DEFAULT_USERNAME}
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
						onChange={handleChange(setPassword)}
						autoComplete="current-password"
						disabled={disabled}
						aria-required="true"
						aria-invalid={passwordError !== null}
						aria-describedby={passwordError ? `${id}-pw-err` : undefined}
						className="pr-10"
					/>
					<button
						type="button"
						onClick={() => setShowPassword((prev) => !prev)}
						disabled={disabled}
						aria-label={showPassword ? "Hide password" : "Show password"}
						aria-pressed={showPassword}
						className="absolute inset-y-0 right-0 flex w-9 items-center justify-center rounded-r-md text-muted-foreground transition-colors duration-150 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50"
					>
						{showPassword ? (
							<EyeOffIcon className="size-4" aria-hidden="true" />
						) : (
							<EyeIcon className="size-4" aria-hidden="true" />
						)}
					</button>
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

			<Button type="submit" className="w-full transition-colors duration-150" disabled={disabled}>
				{isConnecting ? (
					<>
						<Loader2Icon className="size-4 motion-safe:animate-spin" aria-hidden="true" />
						Connecting…
					</>
				) : (
					<>
						<LockIcon className="size-4" aria-hidden="true" />
						Connect
					</>
				)}
			</Button>
		</form>
	);
}
