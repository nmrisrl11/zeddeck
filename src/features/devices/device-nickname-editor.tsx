import { useEffect, useId, useRef, useState } from "react";
import { CheckIcon, PencilIcon, XIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { MAX_DEVICE_LABEL_LENGTH } from "@/lib/device-labels";
import { stripControlChars } from "@/lib/validators";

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
	const focusFrameRef = useRef<number | null>(null);
	const counterId = useId();

	const trimmedHostname = hostname.trim();
	const displayName = nickname || trimmedHostname || "Unnamed device";
	const showSecondaryHostname = Boolean(
		nickname && trimmedHostname && trimmedHostname !== nickname,
	);

	useEffect(() => {
		return () => {
			if (focusFrameRef.current !== null) {
				window.cancelAnimationFrame(focusFrameRef.current);
				focusFrameRef.current = null;
			}
		};
	}, []);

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
		if (focusFrameRef.current !== null) {
			window.cancelAnimationFrame(focusFrameRef.current);
		}
		focusFrameRef.current = window.requestAnimationFrame(() => {
			focusFrameRef.current = null;
			editButtonRef.current?.focus();
		});
	}

	function handleStartEdit() {
		setDraft(stripControlChars(nickname ?? "").slice(0, MAX_DEVICE_LABEL_LENGTH));
		setIsEditing(true);
	}

	function handleSave() {
		onSave(macAddress, stripControlChars(draft).trim().slice(0, MAX_DEVICE_LABEL_LENGTH));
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
			<div className="max-w-52 min-w-0 space-y-1">
				<div className="flex min-w-0 items-center gap-1">
					<Input
						ref={inputRef}
						type="text"
						value={draft}
						maxLength={MAX_DEVICE_LABEL_LENGTH}
						onChange={(event) =>
							setDraft(stripControlChars(event.target.value).slice(0, MAX_DEVICE_LABEL_LENGTH))
						}
						onKeyDown={handleKeyDown}
						aria-label={`Nickname for ${trimmedHostname || macAddress}`}
						aria-describedby={counterId}
						placeholder={trimmedHostname || "Enter device nickname"}
						className="h-7 min-w-0 flex-1 rounded-md px-2 text-xs"
					/>
					<Button
						type="button"
						variant="default"
						size="icon-xs"
						aria-label="Save nickname"
						onClick={handleSave}
						className="shrink-0"
					>
						<CheckIcon className="size-3" aria-hidden="true" />
					</Button>
					<Button
						type="button"
						variant="ghost"
						size="icon-xs"
						aria-label="Cancel editing nickname"
						onClick={handleCancel}
						className="shrink-0"
					>
						<XIcon className="size-3.5" aria-hidden="true" />
					</Button>
				</div>
				<div
					id={counterId}
					className="flex items-center justify-between gap-2 px-0.5 text-[11px] text-muted-foreground"
				>
					<span>Enter / Esc</span>
					<span className="shrink-0 font-mono tabular-nums">
						{draft.length}/{MAX_DEVICE_LABEL_LENGTH}
					</span>
				</div>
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
						className="shrink-0"
					>
						<PencilIcon className="size-3.5" aria-hidden="true" />
					</Button>
				</TooltipTrigger>
				<TooltipContent side="top">Edit nickname</TooltipContent>
			</Tooltip>
		</div>
	);
}
