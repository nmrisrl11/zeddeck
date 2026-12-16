import { useCallback, useEffect, useRef, useState } from "react";

export interface UseCopyToClipboardResult {
	copiedKey: string | null;
	copy: (key: string, text: string) => Promise<boolean>;
}

/**
 * Copies text to the system clipboard and tracks the last copied key
 * until `resetDelayMs` elapses.
 */
export function useCopyToClipboard(resetDelayMs = 1600): UseCopyToClipboardResult {
	const [copiedKey, setCopiedKey] = useState<string | null>(null);
	const resetTimerRef = useRef<number | null>(null);
	const mountedRef = useRef(true);

	useEffect(() => {
		mountedRef.current = true;
		return () => {
			mountedRef.current = false;
			if (resetTimerRef.current !== null) {
				window.clearTimeout(resetTimerRef.current);
				resetTimerRef.current = null;
			}
		};
	}, []);

	const copy = useCallback(
		async (key: string, text: string): Promise<boolean> => {
			if (typeof navigator === "undefined" || !navigator.clipboard?.writeText) {
				return false;
			}

			try {
				await navigator.clipboard.writeText(text);
			} catch {
				return false;
			}

			if (!mountedRef.current) {
				return true;
			}

			if (resetTimerRef.current !== null) {
				window.clearTimeout(resetTimerRef.current);
			}

			setCopiedKey(key);
			resetTimerRef.current = window.setTimeout(() => {
				resetTimerRef.current = null;
				if (mountedRef.current) {
					setCopiedKey(null);
				}
			}, resetDelayMs);

			return true;
		},
		[resetDelayMs],
	);

	return { copiedKey, copy };
}
