import { useState } from "react";
import { CheckIcon, CopyIcon, EyeIcon, EyeOffIcon } from "lucide-react";

import { Input } from "@/components/ui/input";
import { IconTooltipButton, WifiField } from "@/features/wifi/networks/wifi-card-controls";
import { useCopyToClipboard } from "@/hooks/use-copy-to-clipboard";
import { MAX_WPA_PASSPHRASE_LENGTH, MIN_WPA_PASSPHRASE_LENGTH } from "@/lib/validators";

export interface WifiPasswordFieldProps {
	id: string;
	networkId: string;
	bandLabel: string;
	value: string;
	hasExistingPassword: boolean;
	readOnly?: boolean;
	error: string | null;
	onChange: (value: string) => void;
	onBlur: () => void;
}

export function WifiPasswordField({
	id,
	networkId,
	bandLabel,
	value,
	hasExistingPassword,
	readOnly = false,
	error,
	onChange,
	onBlur,
}: WifiPasswordFieldProps) {
	const [showPassword, setShowPassword] = useState(false);
	const { copiedKey, copy } = useCopyToClipboard();

	const copyKey = `wifi-pw:${networkId}`;
	const isPasswordCopied = copiedKey === copyKey;
	const toggleAction = showPassword ? "Hide" : "Show";
	const copyAction = isPasswordCopied ? "Copied" : "Copy";
	const errorId = `${id}-err`;

	return (
		<WifiField
			id={id}
			errorId={errorId}
			label="Wi-Fi Password"
			counter={`${value.length} / ${MAX_WPA_PASSPHRASE_LENGTH} (min ${MIN_WPA_PASSPHRASE_LENGTH})`}
			counterTitle={`${MIN_WPA_PASSPHRASE_LENGTH} to ${MAX_WPA_PASSPHRASE_LENGTH} printable ASCII characters`}
			counterInvalid={error !== null}
			error={error}
		>
			<div className="flex items-center gap-1.5">
				<Input
					id={id}
					type={showPassword ? "text" : "password"}
					value={value}
					maxLength={MAX_WPA_PASSPHRASE_LENGTH}
					disabled={readOnly}
					onBlur={onBlur}
					onChange={(event) => onChange(event.target.value.slice(0, MAX_WPA_PASSPHRASE_LENGTH))}
					placeholder={
						hasExistingPassword
							? undefined
							: `Enter ${MIN_WPA_PASSPHRASE_LENGTH}–${MAX_WPA_PASSPHRASE_LENGTH} character passphrase`
					}
					autoComplete="new-password"
					spellCheck={false}
					aria-required="true"
					aria-invalid={error !== null}
					aria-describedby={error ? errorId : undefined}
					className="min-w-0 flex-1 font-mono [&::-ms-clear]:hidden [&::-ms-reveal]:hidden"
				/>
				<IconTooltipButton
					label={`${toggleAction} ${bandLabel} Wi-Fi password`}
					tooltip={`${toggleAction} password`}
					pressed={showPassword}
					onClick={() => setShowPassword((prev) => !prev)}
				>
					{showPassword ? (
						<EyeOffIcon className="size-4" aria-hidden="true" />
					) : (
						<EyeIcon className="size-4" aria-hidden="true" />
					)}
				</IconTooltipButton>
				<IconTooltipButton
					label={`${copyAction} ${bandLabel} Wi-Fi password`}
					tooltip={`${copyAction} password`}
					disabled={value.length === 0}
					onClick={() => void copy(copyKey, value)}
				>
					{isPasswordCopied ? (
						<CheckIcon className="size-4 text-status-online" aria-hidden="true" />
					) : (
						<CopyIcon className="size-4" aria-hidden="true" />
					)}
				</IconTooltipButton>
			</div>
			<span className="sr-only" role="status" aria-live="polite">
				{isPasswordCopied ? `${bandLabel} Wi-Fi password copied to clipboard.` : ""}
			</span>
		</WifiField>
	);
}
