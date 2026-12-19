import { useCallback, useEffect, useRef, useState } from "react";

import type { RouterErrorPayload, WakeOnLanResult } from "@/types/router";

interface UseQuickWakeOnLanOptions {
	sendWakeOnLan: (
		macAddress: string,
		broadcastIp?: string | null,
	) => Promise<{ result: WakeOnLanResult | null; error: RouterErrorPayload | null }>;
	onSent?: (message: string) => void;
}

export function useQuickWakeOnLan({ sendWakeOnLan, onSent }: UseQuickWakeOnLanOptions) {
	const [wolPendingId, setWolPendingId] = useState<string | null>(null);
	const [wolSentId, setWolSentId] = useState<string | null>(null);
	const [wolError, setWolError] = useState<RouterErrorPayload | null>(null);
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

	const triggerQuickWol = useCallback(
		async (deviceId: string, macAddress: string, displayName: string) => {
			setWolPendingId(deviceId);
			setWolError(null);
			const { error } = await sendWakeOnLan(macAddress);
			if (!mountedRef.current) {
				return;
			}
			setWolPendingId((current) => (current === deviceId ? null : current));
			if (error) {
				setWolError(error);
				return;
			}
			setWolSentId(deviceId);
			onSent?.(`Wake-on-LAN magic packet sent to ${displayName}.`);
			if (resetTimerRef.current !== null) {
				window.clearTimeout(resetTimerRef.current);
			}
			resetTimerRef.current = window.setTimeout(() => {
				resetTimerRef.current = null;
				if (mountedRef.current) {
					setWolSentId((current) => (current === deviceId ? null : current));
				}
			}, 2_500);
		},
		[sendWakeOnLan, onSent],
	);

	return {
		wolPendingId,
		wolSentId,
		wolError,
		triggerQuickWol,
	};
}
