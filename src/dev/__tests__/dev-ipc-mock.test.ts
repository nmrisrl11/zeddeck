import { afterEach, describe, expect, it, vi } from "vitest";

import {
	applyConnectPreset,
	applyDiagnosticPreset,
	applyNotificationStatusPreset,
	applyUpdaterPreset,
	enterDemoSession,
	exitDemoSession,
	injectSyntheticDeviceEvent,
	setDevAutoNavigate,
} from "@/dev/actions/session-actions";
import {
	applyAccessControlPreset,
	applyDevicePreset,
	applyTelemetryPreset,
	applyWifiPreset,
} from "@/dev/actions/telemetry-actions";
import {
	getDevIpcMockSnapshot,
	installDevIpcMock,
	invokeRealNativeNotification,
	setDevForceNextMutationError,
	setDevMockLatency,
	setDevPassthroughNativeNotification,
	setDevPrivilegeMode,
	uninstallDevIpcMock,
} from "@/dev/ipc/mock";
import { DEV_ROUTER_INFO } from "@/dev/scenarios/session";
import { readKnownMacs, writeKnownMacs } from "@/hooks/use-unknown-device-alerts";
import {
	DEVICE_EVENTS_STORAGE_KEY,
	readDeviceEvents,
	writeDeviceEvents,
} from "@/lib/device-events";
import { setDeviceLabel } from "@/lib/device-labels";
import {
	clearDemoStorage,
	getScopedStorageItem,
	getStorageScope,
	setStorageScope,
} from "@/lib/storage-scope";
import {
	PREF_POLLING_INTERVAL_MS_KEY,
	PREF_WAN_ALERTS_KEY,
	useRouterStore,
} from "@/stores/router-store";

describe("dev IPC mock shim, sim actions & live/demo isolation", () => {
	const originalFetch = window.fetch;

	afterEach(() => {
		exitDemoSession();
		uninstallDevIpcMock();
		clearDemoStorage();
		setStorageScope("live");
		window.localStorage.clear();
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
		useRouterStore.getState().rehydrateScopedState();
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

		expect(enterDemoSession()).toBe(true);
		expect(useRouterStore.getState().connection.status).toBe("connected");
		expect(useRouterStore.getState().autoRefresh).toBe(false);

		applyDevicePreset("highDensity");
		expect(useRouterStore.getState().activeView).toBe("devices");
		expect(useRouterStore.getState().dashboard?.devices).toHaveLength(26);

		applyWifiPreset("radiosOff");
		expect(useRouterStore.getState().activeView).toBe("wifi");

		applyAccessControlPreset("whitelistLockout");
		expect(useRouterStore.getState().activeView).toBe("parental");

		applyAccessControlPreset("portForwardingUnsupported");
		expect(useRouterStore.getState().activeView).toBe("parental");
		expect(useRouterStore.getState().portForwardingStatus).toBe("unsupported");
		expect(getDevIpcMockSnapshot().privilegeMode).toBe("admin");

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

		exitDemoSession();
		expect(useRouterStore.getState().connection.status).toBe("idle");
		expect(useRouterStore.getState().autoRefresh).toBe(true);
		expect(useRouterStore.getState().portForwardingStatus).toBe("idle");
		expect(getStorageScope()).toBe("live");
	});

	it("mocks Port Forwarding CRUD under adminpldt and throws unsupportedPrivilege under admin", async () => {
		expect(enterDemoSession()).toBe(true);
		expect(getDevIpcMockSnapshot().privilegeMode).toBe("adminpldt");

		const initial = (await window.__TAURI_INTERNALS__?.invoke(
			"get_port_forwarding_rules",
			{},
		)) as Array<{ id: string; name: string; enabled: boolean; externalPortStart: number }>;
		expect(initial.length).toBeGreaterThanOrEqual(2);

		await window.__TAURI_INTERNALS__?.invoke("save_port_forwarding_rule", {
			payload: {
				id: null,
				name: "HTTPS-ReverseProxy",
				enabled: true,
				protocol: "tcp",
				internalClient: "192.168.1.60",
				externalPortStart: 443,
				externalPortEnd: 443,
				internalPortStart: 8443,
				internalPortEnd: 8443,
			},
		});

		const afterAdd = (await window.__TAURI_INTERNALS__?.invoke(
			"get_port_forwarding_rules",
			{},
		)) as Array<{ id: string; name: string; enabled: boolean; externalPortStart: number }>;
		const created = afterAdd.find((r) => r.name === "HTTPS-ReverseProxy");
		expect(created).toBeDefined();
		expect(created?.externalPortStart).toBe(443);

		await window.__TAURI_INTERNALS__?.invoke("save_port_forwarding_rule", {
			payload: {
				id: created?.id ?? null,
				name: "HTTPS-ReverseProxy",
				enabled: false,
				protocol: "tcp",
				internalClient: "192.168.1.60",
				externalPortStart: 443,
				externalPortEnd: 443,
				internalPortStart: 8443,
				internalPortEnd: 8443,
			},
		});
		const afterEdit = (await window.__TAURI_INTERNALS__?.invoke(
			"get_port_forwarding_rules",
			{},
		)) as Array<{ id: string; enabled: boolean }>;
		expect(afterEdit.find((r) => r.id === created?.id)?.enabled).toBe(false);

		await window.__TAURI_INTERNALS__?.invoke("delete_port_forwarding_rule", {
			id: created?.id ?? "",
		});
		const afterDelete = (await window.__TAURI_INTERNALS__?.invoke(
			"get_port_forwarding_rules",
			{},
		)) as Array<{ id: string }>;
		expect(afterDelete.some((r) => r.id === created?.id)).toBe(false);

		setDevPrivilegeMode("admin");
		await expect(
			window.__TAURI_INTERNALS__?.invoke("get_port_forwarding_rules", {}),
		).rejects.toMatchObject({ code: "unsupportedPrivilege" });
		await expect(
			window.__TAURI_INTERNALS__?.invoke("save_port_forwarding_rule", {
				payload: {
					id: null,
					name: "Blocked",
					enabled: true,
					protocol: "tcp",
					internalClient: "192.168.1.60",
					externalPortStart: 80,
					externalPortEnd: 80,
					internalPortStart: 80,
					internalPortEnd: 80,
				},
			}),
		).rejects.toMatchObject({ code: "unsupportedPrivilege" });
		await expect(
			window.__TAURI_INTERNALS__?.invoke("delete_port_forwarding_rule", { id: "IGD.FWPM1" }),
		).rejects.toMatchObject({ code: "unsupportedPrivilege" });
		await expect(window.__TAURI_INTERNALS__?.invoke("reboot_router", {})).rejects.toMatchObject({
			code: "unsupportedPrivilege",
		});
	});

	it("completely isolates Live localStorage from Demo events, nicknames, known MACs, and preferences", async () => {
		setStorageScope("live");
		writeDeviceEvents([
			{
				id: "live-evt-1",
				type: "joined",
				timestamp: 1_750_000_000_000,
				macAddress: "02:00:00:00:AA:11",
				hostname: "real-workstation",
				ipAddress: "192.168.1.15",
				interface: "lan",
			},
		]);
		setDeviceLabel("02:00:00:00:AA:11", "Real Workstation");
		writeKnownMacs(["02:00:00:00:AA:11"]);
		window.localStorage.setItem(PREF_POLLING_INTERVAL_MS_KEY, "30000");
		window.localStorage.setItem(PREF_WAN_ALERTS_KEY, "true");
		useRouterStore.getState().rehydrateScopedState();

		expect(useRouterStore.getState().deviceEvents.map((e) => e.id)).toEqual(["live-evt-1"]);
		expect(useRouterStore.getState().pollingIntervalMs).toBe(30_000);
		expect(useRouterStore.getState().wanAlertsEnabled).toBe(true);

		// Snapshot raw live localStorage before entering Demo Session
		const liveEventsRawBefore = window.localStorage.getItem(DEVICE_EVENTS_STORAGE_KEY);
		const liveLabelsRawBefore = window.localStorage.getItem("zeddeck.deviceLabels.v1");

		// Enter Demo Session and aggressively mutate every persisted domain
		expect(enterDemoSession()).toBe(true);
		expect(getStorageScope()).toBe("demo");
		expect(useRouterStore.getState().deviceEvents.length).toBe(3);
		expect(useRouterStore.getState().deviceEvents.every((e) => e.id.startsWith("sim-evt-"))).toBe(
			true,
		);

		injectSyntheticDeviceEvent("joined");
		applyDevicePreset("worstCase");
		setDeviceLabel("02:00:00:00:DD:99", "Demo Only Label");
		writeKnownMacs(["02:00:00:00:DD:99"]);
		useRouterStore.getState().setPollingIntervalMs(60_000);
		await useRouterStore.getState().setWanAlertsEnabled(false);

		// Real window.localStorage must be 100% untouched even while Demo is active
		expect(window.localStorage.getItem(DEVICE_EVENTS_STORAGE_KEY)).toBe(liveEventsRawBefore);
		expect(window.localStorage.getItem("zeddeck.deviceLabels.v1")).toBe(liveLabelsRawBefore);
		expect(window.localStorage.getItem(PREF_POLLING_INTERVAL_MS_KEY)).toBe("30000");
		expect(window.localStorage.getItem(PREF_WAN_ALERTS_KEY)).toBe("true");

		// Exit Demo Session -> Live session sees ONLY original real data and ZERO demo records
		exitDemoSession();
		expect(getStorageScope()).toBe("live");
		expect(useRouterStore.getState().deviceEvents.map((e) => e.id)).toEqual(["live-evt-1"]);
		expect(readDeviceEvents().map((e) => e.id)).toEqual(["live-evt-1"]);
		expect(JSON.parse(getScopedStorageItem("zeddeck.deviceLabels.v1") ?? "{}")).toEqual({
			"02:00:00:00:AA:11": "Real Workstation",
		});
		expect(Array.from(readKnownMacs())).toEqual(["02:00:00:00:AA:11"]);
		expect(useRouterStore.getState().pollingIntervalMs).toBe(30_000);
		expect(useRouterStore.getState().wanAlertsEnabled).toBe(true);
		expect(useRouterStore.getState().telemetryHistory.cpuHistory).toHaveLength(0);
	});

	it("refuses to hijack an active real live session and exits Demo cleanly on disconnect_router", async () => {
		useRouterStore.setState({
			connection: { status: "connected", info: { ...DEV_ROUTER_INFO } },
		});

		expect(enterDemoSession()).toBe(false);
		expect(getDevIpcMockSnapshot().active).toBe(false);
		expect(getStorageScope()).toBe("live");

		applyConnectPreset("multiProfile");
		expect(getDevIpcMockSnapshot().active).toBe(false);
		expect(useRouterStore.getState().connection.status).toBe("connected");

		// Reset to idle, enter Demo Session, then trigger disconnect_router IPC
		useRouterStore.setState({ connection: { status: "idle" } });
		expect(enterDemoSession()).toBe(true);
		expect(getDevIpcMockSnapshot().active).toBe(true);
		expect(getStorageScope()).toBe("demo");

		await window.__TAURI_INTERNALS__?.invoke("disconnect_router", {});
		await Promise.resolve();
		expect(getDevIpcMockSnapshot().active).toBe(false);
		expect(getStorageScope()).toBe("live");
	});

	it("aborts in-flight delayed mock IPC when exiting Demo Session so stale mutations never leak into live state", async () => {
		vi.useFakeTimers();
		try {
			expect(enterDemoSession()).toBe(true);
			setDevMockLatency(400);

			const pendingMutation = window.__TAURI_INTERNALS__?.invoke("save_port_forwarding_rule", {
				payload: {
					id: null,
					name: "Stale-Demo-Rule",
					enabled: true,
					protocol: "tcp",
					internalClient: "192.168.1.99",
					externalPortStart: 9000,
					externalPortEnd: 9000,
					internalPortStart: 9000,
					internalPortEnd: 9000,
				},
			});
			const assertion = expect(pendingMutation).rejects.toMatchObject({ code: "sessionExpired" });

			// Exit Demo while the 400ms mock IPC is still sleeping
			exitDemoSession();
			expect(getDevIpcMockSnapshot().active).toBe(false);
			expect(getStorageScope()).toBe("live");

			await vi.advanceTimersByTimeAsync(400);
			await assertion;

			// Stale demo mutation must not have populated live store state
			expect(useRouterStore.getState().portForwardingRules).toEqual([]);
			expect(useRouterStore.getState().portForwardingStatus).toBe("idle");
			expect(useRouterStore.getState().connection.status).toBe("idle");
		} finally {
			setDevMockLatency(0);
			vi.useRealTimers();
		}
	});
});
