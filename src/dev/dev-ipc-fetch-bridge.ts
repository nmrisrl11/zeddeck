export type TauriInvokeFn = (cmd: string, args?: Record<string, unknown>) => Promise<unknown>;
export type TauriInternalsLike = NonNullable<Window["__TAURI_INTERNALS__"]>;

export interface TauriInternalsWithRuntime extends TauriInternalsLike {
	runCallback?: (id: number, data: unknown) => void;
}

interface TauriWindowIpcBridge {
	postMessage: (message: string) => void;
}

interface WindowWithTauriIpc extends Window {
	ipc?: TauriWindowIpcBridge;
}

export interface FetchBridgeHandle {
	readonly realFetch: typeof window.fetch;
	readonly realIpcPostMessage: ((message: string) => void) | null;
}

export interface FetchBridgeCallbacks {
	readonly shouldPassthrough: (cmd: string) => boolean;
	readonly mockInvoke: (cmd: string, args: Record<string, unknown>) => Promise<unknown>;
}

const TAURI_IPC_URL_PATTERNS: readonly RegExp[] = [
	/^https?:\/\/ipc\.localhost\/([^?#]+)/i,
	/^ipc:\/\/localhost\/([^?#]+)/i,
];

export function canAssignProperty(target: object, key: PropertyKey): boolean {
	const desc = Object.getOwnPropertyDescriptor(target, key);
	if (!desc) {
		return Object.isExtensible(target);
	}
	return Boolean(desc.writable || desc.set);
}

export function canDeleteProperty(target: object, key: PropertyKey): boolean {
	const desc = Object.getOwnPropertyDescriptor(target, key);
	if (!desc) return true;
	return Boolean(desc.configurable);
}

function extractTauriIpcCommand(url: string): string | null {
	for (const pattern of TAURI_IPC_URL_PATTERNS) {
		const match = pattern.exec(url);
		if (match?.[1]) {
			try {
				return decodeURIComponent(match[1]);
			} catch {
				return match[1];
			}
		}
	}
	return null;
}

function extractRequestUrl(input: RequestInfo | URL): string {
	if (typeof input === "string") return input;
	if (input instanceof URL) return input.href;
	return input.url;
}

function parseIpcJsonBody(body: BodyInit | null | undefined): Record<string, unknown> {
	if (typeof body !== "string" || body.trim().length === 0) {
		return {};
	}
	try {
		const parsed: unknown = JSON.parse(body);
		if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) {
			return parsed as Record<string, unknown>;
		}
	} catch {
		// Fall through to empty payload for non-JSON IPC bodies.
	}
	return {};
}

function createTauriIpcResponse(payload: unknown, ok: boolean): Response {
	const serialized = JSON.stringify(payload === undefined ? null : payload);
	return new Response(serialized, {
		status: 200,
		headers: {
			"content-type": "application/json",
			"Tauri-Response": ok ? "ok" : "error",
		},
	});
}

/**
 * Intercepts Tauri v2's `window.fetch` custom IPC protocol (`http://ipc.localhost/<cmd>` /
 * `ipc://localhost/<cmd>`) and optional `window.ipc.postMessage` fallback without mutating
 * read-only `window.isTauri` or `window.__TAURI_INTERNALS__` properties.
 */
export function installTauriFetchBridge(
	existingInternals: TauriInternalsWithRuntime,
	callbacks: FetchBridgeCallbacks,
): FetchBridgeHandle {
	const originalFetch = window.fetch;
	const boundRealFetch = originalFetch.bind(window);
	const win = window as WindowWithTauriIpc;

	let realIpcPostMessage: ((message: string) => void) | null = null;
	if (
		win.ipc &&
		typeof win.ipc.postMessage === "function" &&
		canAssignProperty(win.ipc, "postMessage")
	) {
		const originalPostMessage = win.ipc.postMessage;
		const boundPostMessage = originalPostMessage.bind(win.ipc);
		realIpcPostMessage = originalPostMessage;

		win.ipc.postMessage = (rawMessage: string) => {
			try {
				const parsed = JSON.parse(rawMessage) as {
					cmd?: string;
					callback?: number;
					error?: number;
					payload?: Record<string, unknown>;
				};
				if (
					typeof parsed.cmd === "string" &&
					typeof parsed.callback === "number" &&
					typeof parsed.error === "number" &&
					!callbacks.shouldPassthrough(parsed.cmd) &&
					typeof existingInternals.runCallback === "function"
				) {
					const runCallback = existingInternals.runCallback.bind(existingInternals);
					const callbackId = parsed.callback;
					const errorId = parsed.error;
					void callbacks.mockInvoke(parsed.cmd, parsed.payload ?? {}).then(
						(result) => runCallback(callbackId, result === undefined ? null : result),
						(err) => runCallback(errorId, err),
					);
					return;
				}
			} catch {
				// Forward unparseable or non-JSON messages directly to native IPC.
			}
			boundPostMessage(rawMessage);
		};
	}

	window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
		const url = extractRequestUrl(input);
		const cmd = extractTauriIpcCommand(url);
		if (!cmd || callbacks.shouldPassthrough(cmd)) {
			return boundRealFetch(input, init);
		}

		const args = parseIpcJsonBody(init?.body);
		try {
			const result = await callbacks.mockInvoke(cmd, args);
			return createTauriIpcResponse(result, true);
		} catch (err: unknown) {
			return createTauriIpcResponse(err, false);
		}
	};

	return { realFetch: originalFetch, realIpcPostMessage };
}

export function createSyntheticTauriInternals(
	invoke: TauriInvokeFn,
	callbacksMap: Map<number, (response: unknown) => void>,
	nextId: () => number,
): TauriInternalsLike {
	return {
		invoke,
		transformCallback(callback?: (response: unknown) => void): number {
			const id = nextId();
			if (callback) callbacksMap.set(id, callback);
			return id;
		},
		unregisterCallback(id: number): void {
			callbacksMap.delete(id);
		},
		convertFileSrc(filePath: string, protocol = "asset"): string {
			return `${protocol}://localhost/${encodeURIComponent(filePath)}`;
		},
		metadata: {
			currentWindow: { label: "main" },
			currentWebview: { label: "main", windowLabel: "main" },
		},
	};
}

export function uninstallTauriFetchBridge(handle: FetchBridgeHandle): void {
	if (canAssignProperty(window, "fetch")) {
		window.fetch = handle.realFetch;
	}
	const win = window as WindowWithTauriIpc;
	if (handle.realIpcPostMessage && win.ipc && canAssignProperty(win.ipc, "postMessage")) {
		win.ipc.postMessage = handle.realIpcPostMessage;
	}
}
