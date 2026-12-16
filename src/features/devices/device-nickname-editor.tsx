import { useEffect, useRef, useState } from "react";
import { CheckIcon, PencilIcon, XIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { MAX_DEVICE_LABEL_LENGTH } from "@/lib/device-labels";

export interface DeviceNicknameEditorProps {
	macAddress: string;
	hostname: string;
	nickname: string | undefined;
	onSave: (macAddress: string, nextLabel: string) => void;
}

export function DeviceNicknameEditor({
	macAddress,
	hostname,
	nickname,
	onSave,
}: DeviceNicknameEditorProps) {
	const [isEditing, setIsEditing] = useState(false);
	const [draft, setDraft] = useState("");
	const inputRef = useRef<HTMLInputElement>(null);
	const editButtonRef = useRef<HTMLButtonElement>(null);

	const trimmedHostname = hostname.trim();
	const displayName = nickname || trimmedHostname || "Unnamed device";
	const showSecondaryHostname = Boolean(
		nickname && trimmedHostname && trimmedHostname !== nickname,
	);

	useEffect(() => {
		if (!isEditing) {
			return;
		}
		const input = inputRef.current;
		if (input) {
			input.focus();
			input.select();
		}
	}, [isEditing]);

	function restoreEditButtonFocus() {
		window.requestAnimationFrame(() => {
			editButtonRef.current?.focus();
		});
	}

	function handleStartEdit() {
		setDraft(nickname ?? "");
		setIsEditing(true);
	}

	function handleSave() {
		onSave(macAddress, draft);
		setIsEditing(false);
		restoreEditButtonFocus();
	}

	function handleCancel() {
		setIsEditing(false);
		restoreEditButtonFocus();
	}

	function handleKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
		if (event.key === "Enter") {
			event.preventDefault();
			handleSave();
		} else if (event.key === "Escape") {
			event.preventDefault();
			handleCancel();
		}
	}

	if (isEditing) {
		return (
			<div className="flex max-w-48 min-w-0 items-center gap-1.5">
				<Input
					ref={inputRef}
					type="text"
					value={draft}
					maxLength={MAX_DEVICE_LABEL_LENGTH}
					onChange={(event) => setDraft(event.target.value)}
					onKeyDown={handleKeyDown}
					aria-label={`Nickname for ${trimmedHostname || macAddress}`}
					placeholder={trimmedHostname || "Enter device nickname"}
					className="h-7 min-w-0 flex-1 rounded-md border-border bg-background px-2 text-xs text-foreground"
				/>
				<Button
					type="button"
					variant="ghost"
					size="icon-xs"
					aria-label="Save nickname"
					onClick={handleSave}
					className="shrink-0 text-primary transition-colors duration-150 hover:bg-primary/15 hover:text-primary"
				>
					<CheckIcon className="size-3.5" aria-hidden="true" />
				</Button>
				<Button
					type="button"
					variant="ghost"
					size="icon-xs"
					aria-label="Cancel editing nickname"
					onClick={handleCancel}
					className="shrink-0 text-muted-foreground transition-colors duration-150 hover:text-foreground"
				>
					<XIcon className="size-3.5" aria-hidden="true" />
				</Button>
			</div>
		);
	}

	return (
		<div className="flex max-w-48 min-w-0 items-center gap-1.5">
			<div className="min-w-0 flex-1">
				<p
					className="truncate text-sm leading-snug font-medium text-foreground"
					title={displayName}
				>
					{displayName}
				</p>
				{showSecondaryHostname ? (
					<p
						className="truncate font-mono text-xs leading-snug text-muted-foreground"
						title={trimmedHostname}
					>
						{trimmedHostname}
					</p>
				) : null}
			</div>

			<Tooltip>
				<TooltipTrigger asChild>
					<Button
						ref={editButtonRef}
						type="button"
						variant="ghost"
						size="icon-xs"
						aria-label={`Edit nickname for ${displayName}`}
						onClick={handleStartEdit}
						className="shrink-0 text-muted-foreground transition-colors duration-150 hover:text-foreground"
					>
						<PencilIcon className="size-3.5" aria-hidden="true" />
					</Button>
				</TooltipTrigger>
				<TooltipContent side="top">Edit nickname</TooltipContent>
			</Tooltip>
		</div>
	);
}
