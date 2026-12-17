import { afterEach, describe, expect, it, vi } from "vitest";

import {
	getDevIpcMockSnapshot,
	installDevIpcMock,
	invokeRealNativeNotification,
	setDevForceNextMutationError,
	setDevMockLatency,
	setDevPassthroughNativeNotification,
	uninstallDevIpcMock,
} from "@/dev/dev-ipc-mock";
import {
	applyDiagnosticPreset,
	applyNotificationStatusPreset,
	applyUpdaterPreset,
	enterDemoSession,
	exitSimulationAndRestoreReal,
	setDevAutoNavigate,
} from "@/dev/sim-actions";
import {
	applyAccessControlPreset,
	applyDevicePreset,
	applyTelemetryPreset,
	applyWifiPreset,
} from "@/dev/sim-telemetry-actions";
import { useRouterStore } from "@/stores/router-store";

describe("dev IPC mock shim & sim actions", () => {
	const originalFetch = window.fetch;

	afterEach(() => {
		uninstallDevIpcMock();
		window.fetch = originalFetch;
		delete window.isTauri;
		delete window.__TAURI_INTERNALS__;
		setDevAutoNavigate(true);
		useRouterStore.setState({
			connection: { status: "idle" },
			dashboard: null,
			autoRefresh: true,
			activeView: "overview",
			unknownDeviceAlerts: false,
			wanAlertsEnabled: false,
		});
	});

	it("saves and cleanly restores writable Tauri internals, handles forced mutation errors, and passthrough", async () => {
		const realInvoke = vi.fn(async (cmd: string) =>
			cmd === "send_native_notification" ? true : "real",
		);
		const originalInternals = {
			invoke: realInvoke,
			transformCallback: () => 1,
			unregisterCallback: () => {},
			convertFileSrc: (p: string) => p,
			metadata: {
				currentWindow: { label: "main" },
				currentWebview: { label: "main", windowLabel: "main" },
			},
		};
		window.isTauri = true;
		window.__TAURI_INTERNALS__ = originalInternals;

		installDevIpcMock();
		expect(getDevIpcMockSnapshot().active).toBe(true);
		expect(getDevIpcMockSnapshot().mode).toBe("internals");
		expect(getDevIpcMockSnapshot().hasRealTauri).toBe(true);

		setDevMockLatency(0);
		setDevForceNextMutationError(true);
		await expect(
			window.__TAURI_INTERNALS__?.invoke("trigger_channel_refresh", {}),
		).rejects.toMatchObject({ code: "httpError" });
		expect(getDevIpcMockSnapshot().forceNextMutationError).toBe(false);

		setDevPassthroughNativeNotification(true);
		await window.__TAURI_INTERNALS__?.invoke("send_native_notification", {
			title: "T",
			body: "B",
		});
		expect(realInvoke).toHaveBeenCalledWith("send_native_notification", { title: "T", body: "B" });

		const directResult = await invokeRealNativeNotification("Title", "Body");
		expect(directResult).toBe(true);

		uninstallDevIpcMock();
		expect(getDevIpcMockSnapshot().active).toBe(false);
		expect(window.__TAURI_INTERNALS__).toBe(originalInternals);
		expect(window.isTauri).toBe(true);
	});

	it("handles read-only Tauri v2 globals via window.fetch IPC protocol interception without throwing", async () => {
		const realFetch = vi.fn(async (input: RequestInfo | URL) => {
			const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
			if (url.includes("send_native_notification")) {
				return new Response("true", {
					status: 200,
					headers: { "content-type": "application/json", "Tauri-Response": "ok" },
				});
			}
			return new Response(JSON.stringify({ passthrough: url }), {
				status: 200,
				headers: { "content-type": "application/json", "Tauri-Response": "ok" },
			});
		});
		window.fetch = realFetch as typeof window.fetch;

		const lockedInternals = {
			invoke: async (cmd: string, args: Record<string, unknown> = {}) => {
				const resp = await window.fetch(`http://ipc.localhost/${encodeURIComponent(cmd)}`, {
					method: "POST",
					body: JSON.stringify(args),
				});
				const data: unknown = await resp.json();
				if (resp.headers.get("Tauri-Response") === "ok") {
					return data;
				}
				throw data;
			},
			transformCallback: () => 1,
			unregisterCallback: () => {},
			convertFileSrc: (p: string, proto = "asset") => `http://${proto}.localhost/${p}`,
			metadata: {
				currentWindow: { label: "main" },
				currentWebview: { label: "main", windowLabel: "main" },
			},
		};
		Object.defineProperty(window, "isTauri", {
			value: true,
			writable: false,
			configurable: true,
		});
		Object.defineProperty(window, "__TAURI_INTERNALS__", {
			value: lockedInternals,
			writable: false,
			configurable: true,
		});

		expect(() => installDevIpcMock()).not.toThrow();
		expect(getDevIpcMockSnapshot().active).toBe(true);
		expect(getDevIpcMockSnapshot().mode).toBe("fetch");
		expect(getDevIpcMockSnapshot().hasRealTauri).toBe(true);

		const dash = (await window.__TAURI_INTERNALS__?.invoke("fetch_dashboard_state", {})) as {
			devices: unknown[];
		};
		expect(Array.isArray(dash.devices)).toBe(true);
		expect(realFetch).not.toHaveBeenCalled();

		setDevForceNextMutationError(true);
		await expect(
			window.__TAURI_INTERNALS__?.invoke("trigger_channel_refresh", {}),
		).rejects.toMatchObject({ code: "httpError" });

		const pluginRes = (await window.__TAURI_INTERNALS__?.invoke("plugin:event|listen", {})) as {
			passthrough: string;
		};
		expect(pluginRes.passthrough).toContain("plugin%3Aevent%7Clisten");
		expect(realFetch).toHaveBeenCalledTimes(1);

		const realToast = await invokeRealNativeNotification("Dev", "Real OS toast");
		expect(realToast).toBe(true);
		expect(realFetch).toHaveBeenCalledTimes(2);

		setDevPassthroughNativeNotification(true);
		await window.__TAURI_INTERNALS__?.invoke("send_native_notification", {
			title: "T",
			body: "B",
		});
		expect(realFetch).toHaveBeenCalledTimes(3);

		await window.__TAURI_INTERNALS__?.invoke("get_native_notification_status", {});
		expect(realFetch).toHaveBeenCalledTimes(3);

		uninstallDevIpcMock();
		expect(getDevIpcMockSnapshot().active).toBe(false);
		expect(window.fetch).toBe(realFetch);
	});

	it("pauses autoRefresh in Demo Session, auto-focuses affected views, and restores cleanly on exit", () => {
		useRouterStore.setState({
			autoRefresh: true,
			unknownDeviceAlerts: false,
			wanAlertsEnabled: false,
		});

		enterDemoSession();
		expect(useRouterStore.getState().connection.status).toBe("connected");
		expect(useRouterStore.getState().autoRefresh).toBe(false);

		applyDevicePreset("highDensity");
		expect(useRouterStore.getState().activeView).toBe("devices");
		expect(useRouterStore.getState().dashboard?.devices).toHaveLength(26);

		applyWifiPreset("radiosOff");
		expect(useRouterStore.getState().activeView).toBe("wifi");

		applyAccessControlPreset("whitelistLockout");
		expect(useRouterStore.getState().activeView).toBe("parental");

		applyTelemetryPreset("highLoad");
		expect(useRouterStore.getState().activeView).toBe("overview");

		applyUpdaterPreset("available");
		expect(useRouterStore.getState().activeView).toBe("system");
		expect(useRouterStore.getState().appUpdateStatus?.latestVersion).toBe("1.1.0");

		applyDiagnosticPreset("traceroute");
		expect(useRouterStore.getState().activeView).toBe("system");
		expect(useRouterStore.getState().diagnosticResult?.kind).toBe("traceroute");

		applyNotificationStatusPreset("denied");
		expect(useRouterStore.getState().activeView).toBe("system");
		expect(useRouterStore.getState().unknownDeviceAlerts).toBe(true);

		setDevAutoNavigate(false);
		useRouterStore.setState({ activeView: "overview" });
		applyDevicePreset("empty");
		expect(useRouterStore.getState().activeView).toBe("overview");

		exitSimulationAndRestoreReal();
		expect(useRouterStore.getState().connection.status).toBe("idle");
		expect(useRouterStore.getState().autoRefresh).toBe(true);
	});
});
