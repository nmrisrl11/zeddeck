/// <reference types="vite/client" />

interface TauriInternalsWindowBridge {
	invoke: (cmd: string, args?: Record<string, unknown>) => Promise<unknown>;
	transformCallback: (callback?: (response: unknown) => void, once?: boolean) => number;
	unregisterCallback: (id: number) => void;
	convertFileSrc: (filePath: string, protocol?: string) => string;
	metadata: {
		currentWindow: { label: string };
		currentWebview: { label: string; windowLabel: string };
	};
}

interface Window {
	isTauri?: boolean;
	__TAURI_INTERNALS__?: TauriInternalsWindowBridge;
}
