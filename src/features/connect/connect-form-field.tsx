import type { ReactNode } from "react";

import { Label } from "@/components/ui/label";

export interface ConnectFormFieldProps {
	id: string;
	errorId: string;
	label: ReactNode;
	trailing?: ReactNode;
	error: string | null;
	children: ReactNode;
}

export function ConnectFormField({
	id,
	errorId,
	label,
	trailing,
	error,
	children,
}: ConnectFormFieldProps) {
	return (
		<div className="space-y-1.5">
			<div className="flex items-center justify-between gap-2">
				<Label htmlFor={id}>{label}</Label>
				{trailing}
			</div>
			{children}
			{error ? (
				<p id={errorId} role="alert" className="text-xs text-destructive-text">
					{error}
				</p>
			) : null}
		</div>
	);
}
