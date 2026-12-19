import type { ChangeEvent } from "react";
import { ChevronRightIcon } from "lucide-react";

import { Input } from "@/components/ui/input";
import { ConnectFormField } from "@/features/connect/connect-form-field";
import { cn } from "@/lib/utils";
import { MAX_LOGIN_PATH_LENGTH } from "@/lib/validators";

export interface ConnectAdvancedFieldsProps {
	idPrefix: string;
	open: boolean;
	loginPath: string;
	normalizedLoginPath: string | null;
	error: string | null;
	disabled: boolean;
	onToggle: () => void;
	onChange: (event: ChangeEvent<HTMLInputElement>) => void;
	onBlur: () => void;
}

export function ConnectAdvancedFields({
	idPrefix,
	open,
	loginPath,
	normalizedLoginPath,
	error,
	disabled,
	onToggle,
	onChange,
	onBlur,
}: ConnectAdvancedFieldsProps) {
	const panelId = `${idPrefix}-advanced-panel`;
	const inputId = `${idPrefix}-login-path`;
	const errorId = `${idPrefix}-login-path-err`;
	const hintId = `${idPrefix}-login-path-hint`;
	const describedBy = error ? `${errorId} ${hintId}` : hintId;

	return (
		<div className="space-y-2.5 pt-0.5">
			<button
				type="button"
				onClick={onToggle}
				disabled={disabled}
				aria-expanded={open}
				aria-controls={panelId}
				className="group flex w-full items-center justify-between gap-2 rounded-md py-1 text-left text-xs font-medium text-muted-foreground transition-colors duration-150 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50"
			>
				<span className="inline-flex items-center gap-1.5">
					<ChevronRightIcon
						className={cn(
							"size-3.5 shrink-0 transition-transform duration-150",
							open && "rotate-90",
						)}
						aria-hidden="true"
					/>
					<span>Advanced</span>
				</span>
				{!open && normalizedLoginPath ? (
					<span
						title={`Custom portal path: ${normalizedLoginPath}`}
						className="max-w-44 truncate rounded-md border border-border bg-muted/60 px-1.5 py-0.5 font-mono text-[11px] font-normal text-foreground"
					>
						{normalizedLoginPath}
					</span>
				) : null}
			</button>

			{open ? (
				<div id={panelId} className="space-y-2 rounded-lg border border-border bg-muted/25 p-3">
					<ConnectFormField
						id={inputId}
						errorId={errorId}
						label={
							<>
								Login Portal Path{" "}
								<span className="font-normal text-muted-foreground">(optional)</span>
							</>
						}
						trailing={
							loginPath.length > 0 ? (
								<span className="shrink-0 font-mono text-[11px] text-muted-foreground tabular-nums">
									{loginPath.length}/{MAX_LOGIN_PATH_LENGTH}
								</span>
							) : null
						}
						error={error}
					>
						<Input
							id={inputId}
							type="text"
							value={loginPath}
							maxLength={MAX_LOGIN_PATH_LENGTH}
							onChange={onChange}
							onBlur={onBlur}
							placeholder="/PLDTadminLogin"
							autoComplete="off"
							spellCheck={false}
							disabled={disabled}
							aria-invalid={error !== null}
							aria-describedby={describedBy}
							className="font-mono text-xs"
						/>
					</ConnectFormField>
					<p id={hintId} className="text-xs leading-relaxed text-muted-foreground">
						Leave blank to use <span className="font-mono text-foreground">/</span> (default for
						most ISPs). <span className="font-mono text-foreground">adminpldt</span> auto-maps to{" "}
						<span className="font-mono text-foreground">/PLDTadminLogin</span>.
					</p>
				</div>
			) : null}
		</div>
	);
}
