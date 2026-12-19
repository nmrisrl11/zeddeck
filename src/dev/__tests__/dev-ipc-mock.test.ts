import { afterEach, describe, expect, it, vi } from "vitest";

import {
	applyDdnsSimAction,
	applyDhcpSimAction,
	applyPortForwardingSimAction,
	applyRouterDiagSimAction,
	applyRouterLogsSimAction,
	applySecuritySimAction,
	applyUrlFilterSimAction,
	applyWifiRfSimAction,
	applyWorstCaseStressPreset,
} from "@/dev/actions/group2-actions";
import { triggerSyntheticNotification } from "@/dev/actions/notification-actions";
import {
	applyConnectPreset,
	applyDiagnosticPreset,
	applyNotificationStatusPreset,
	applyRouterPreset,
	applyUpdaterPreset,
	enterDemoSession,
	exitDemoSession,
	setDevAutoNavigate,
} from "@/dev/actions/session-actions";
import {
	applyAccessControlPreset,
	applyDevicePreset,
	applyPonOpticalPreset,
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
	setDevRouterPreset,
	setDevSimulateUnsupportedRouter,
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

	it("mocks get_pon_optical_info under adminpldt and throws unsupportedPrivilege under admin", async () => {
		expect(enterDemoSession()).toBe(true);
		expect(getDevIpcMockSnapshot().privilegeMode).toBe("adminpldt");

		const optical = (await window.__TAURI_INTERNALS__?.invoke("get_pon_optical_info", {})) as {
			rxPowerDbm: number;
			txPowerDbm: number;
			temperatureC: number;
			voltageMv: number;
			biasCurrentMa: number;
			losActive: boolean;
			onuId: number;
			regStatusCode: number;
			ponUptimeSeconds: number;
		};
		expect(optical).toEqual({
			rxPowerDbm: -21.42,
			txPowerDbm: 2.31,
			temperatureC: 44.8,
			voltageMv: 3260,
			biasCurrentMa: 13.8,
			losActive: false,
			onuId: 12,
			regStatusCode: 5,
			ponUptimeSeconds: 345_600,
		});

		applyPonOpticalPreset("los");
		expect(useRouterStore.getState().ponOpticalInfo?.losActive).toBe(true);

		applyPonOpticalPreset("unsupported");
		expect(useRouterStore.getState().ponOpticalStatus).toBe("unsupported");
		expect(getDevIpcMockSnapshot().privilegeMode).toBe("admin");

		await expect(
			window.__TAURI_INTERNALS__?.invoke("get_pon_optical_info", {}),
		).rejects.toMatchObject({ code: "unsupportedPrivilege" });
	});

	it("mocks Wave 1 DHCP, Wi-Fi RF, and Security/UPnP IPC commands and enforces adminpldt privilege gating", async () => {
		expect(enterDemoSession()).toBe(true);
		expect(getDevIpcMockSnapshot().privilegeMode).toBe("adminpldt");

		// 1. DHCP pool & static leases CRUD
		const dhcpInitial = (await window.__TAURI_INTERNALS__?.invoke("get_dhcp_state", {})) as {
			pool: { minAddress: string; maxAddress: string; dnsServer1: string };
			staticLeases: Array<{ id: string; name: string; macAddress: string; ipAddress: string }>;
		};
		expect(dhcpInitial.pool.minAddress).toBe("192.168.1.10");
		expect(dhcpInitial.pool.dnsServer1).toBe("198.51.100.53");
		expect(dhcpInitial.staticLeases.length).toBeGreaterThanOrEqual(2);

		await window.__TAURI_INTERNALS__?.invoke("save_dhcp_static_lease", {
			payload: {
				id: null,
				name: "Printer-Office",
				macAddress: "02:00:00:00:00:71",
				ipAddress: "192.168.1.71",
			},
		});
		const dhcpAfterAdd = (await window.__TAURI_INTERNALS__?.invoke("get_dhcp_state", {})) as {
			staticLeases: Array<{ id: string; name: string; macAddress: string; ipAddress: string }>;
		};
		const createdLease = dhcpAfterAdd.staticLeases.find((l) => l.name === "Printer-Office");
		expect(createdLease).toBeDefined();
		expect(createdLease?.ipAddress).toBe("192.168.1.71");

		await window.__TAURI_INTERNALS__?.invoke("delete_dhcp_static_lease", {
			id: createdLease?.id ?? "",
		});
		const dhcpAfterDelete = (await window.__TAURI_INTERNALS__?.invoke("get_dhcp_state", {})) as {
			staticLeases: Array<{ id: string }>;
		};
		expect(dhcpAfterDelete.staticLeases.some((l) => l.id === createdLease?.id)).toBe(false);

		// 2. Manual Wi-Fi RF configuration
		const rfInitial = (await window.__TAURI_INTERNALS__?.invoke(
			"get_wifi_rf_configs",
			{},
		)) as Array<{
			id: string;
			band: string;
			autoChannel: boolean;
			channel: string;
			bandwidth: string;
			txPowerPercent: number;
		}>;
		expect(rfInitial).toHaveLength(2);
		await window.__TAURI_INTERNALS__?.invoke("update_wifi_rf_config", {
			payload: {
				id: "DEV.WIFI.RD1",
				autoChannel: false,
				autoChannelSkipDfs: false,
				channel: "11",
				bandwidth: "20MHz",
				txPowerPercent: 80,
			},
		});
		const rfAfter = (await window.__TAURI_INTERNALS__?.invoke("get_wifi_rf_configs", {})) as Array<{
			id: string;
			autoChannel: boolean;
			channel: string;
			bandwidth: string;
			txPowerPercent: number;
		}>;
		expect(rfAfter.find((r) => r.id === "DEV.WIFI.RD1")).toMatchObject({
			autoChannel: false,
			channel: "11",
			bandwidth: "20MHz",
			txPowerPercent: 80,
		});

		// 3. Firewall, DMZ & UPnP configuration
		const secInitial = (await window.__TAURI_INTERNALS__?.invoke(
			"get_router_security_state",
			{},
		)) as {
			dmz: { enabled: boolean; internalClient: string };
			firewall: { enabled: boolean; level: string; dosEnabled: boolean; dosThreshold: number };
			upnp: { enabled: boolean; advertisementPeriodMinutes: number; ttl: number };
		};
		expect(secInitial.firewall.level).toBe("medium");
		expect(secInitial.dmz.enabled).toBe(false);
		expect(secInitial.upnp.enabled).toBe(true);

		await window.__TAURI_INTERNALS__?.invoke("update_dmz_config", {
			payload: { enabled: true, internalClient: "192.168.1.40" },
		});
		await window.__TAURI_INTERNALS__?.invoke("update_firewall_config", {
			payload: { enabled: true, level: "high", dosEnabled: true, dosThreshold: 150 },
		});
		await window.__TAURI_INTERNALS__?.invoke("update_upnp_config", {
			payload: { enabled: false, advertisementPeriodMinutes: 60, ttl: 8 },
		});

		const secAfter = (await window.__TAURI_INTERNALS__?.invoke(
			"get_router_security_state",
			{},
		)) as typeof secInitial;
		expect(secAfter.dmz).toMatchObject({ enabled: true, internalClient: "192.168.1.40" });
		expect(secAfter.firewall).toEqual({
			enabled: true,
			level: "high",
			dosEnabled: true,
			dosThreshold: 150,
		});
		expect(secAfter.upnp).toEqual({
			enabled: false,
			advertisementPeriodMinutes: 60,
			ttl: 8,
		});

		// 4. Standard admin rejects adminpldt-gated DHCP & Security/UPnP commands
		setDevPrivilegeMode("admin");
		await expect(window.__TAURI_INTERNALS__?.invoke("get_dhcp_state", {})).rejects.toMatchObject({
			code: "unsupportedPrivilege",
		});
		await expect(
			window.__TAURI_INTERNALS__?.invoke("save_dhcp_static_lease", {
				payload: {
					id: null,
					name: "Blocked",
					macAddress: "02:00:00:00:00:71",
					ipAddress: "192.168.1.71",
				},
			}),
		).rejects.toMatchObject({ code: "unsupportedPrivilege" });
		await expect(
			window.__TAURI_INTERNALS__?.invoke("delete_dhcp_static_lease", { id: "IGD.DHCPBIND1" }),
		).rejects.toMatchObject({ code: "unsupportedPrivilege" });
		await expect(
			window.__TAURI_INTERNALS__?.invoke("get_router_security_state", {}),
		).rejects.toMatchObject({ code: "unsupportedPrivilege" });
		await expect(
			window.__TAURI_INTERNALS__?.invoke("update_dmz_config", {
				payload: { enabled: false, internalClient: "" },
			}),
		).rejects.toMatchObject({ code: "unsupportedPrivilege" });
		await expect(
			window.__TAURI_INTERNALS__?.invoke("update_firewall_config", {
				payload: { enabled: true, level: "medium", dosEnabled: true, dosThreshold: 200 },
			}),
		).rejects.toMatchObject({ code: "unsupportedPrivilege" });
		await expect(
			window.__TAURI_INTERNALS__?.invoke("update_upnp_config", {
				payload: { enabled: true, advertisementPeriodMinutes: 30, ttl: 4 },
			}),
		).rejects.toMatchObject({ code: "unsupportedPrivilege" });

		exitDemoSession();
		expect(useRouterStore.getState().dhcpStatus).toBe("idle");
		expect(useRouterStore.getState().wifiRfStatus).toBe("idle");
		expect(useRouterStore.getState().securityStatus).toBe("idle");
	});

	it("mocks Wave 2 URL Filter, Router Diagnostics, Syslog, and DDNS IPC commands with adminpldt gating", async () => {
		expect(enterDemoSession()).toBe(true);
		expect(getDevIpcMockSnapshot().privilegeMode).toBe("adminpldt");

		// 1. URL Filter policy & rules CRUD
		const urlInitial = (await window.__TAURI_INTERNALS__?.invoke("get_url_filter_state", {})) as {
			enabled: boolean;
			mode: string;
			rules: Array<{ id: string; name: string; url: string }>;
		};
		expect(urlInitial.enabled).toBe(true);
		expect(urlInitial.mode).toBe("blacklist");
		expect(urlInitial.rules.length).toBeGreaterThanOrEqual(2);

		await window.__TAURI_INTERNALS__?.invoke("set_url_filter_policy", {
			payload: { enabled: true, mode: "whitelist" },
		});
		await window.__TAURI_INTERNALS__?.invoke("save_url_filter_rule", {
			payload: { id: null, name: "Docs-Site", url: "docs.example.org" },
		});
		const urlAfterAdd = (await window.__TAURI_INTERNALS__?.invoke("get_url_filter_state", {})) as {
			mode: string;
			rules: Array<{ id: string; name: string; url: string }>;
		};
		expect(urlAfterAdd.mode).toBe("whitelist");
		const createdRule = urlAfterAdd.rules.find((r) => r.name === "Docs-Site");
		expect(createdRule?.url).toBe("docs.example.org");

		await window.__TAURI_INTERNALS__?.invoke("delete_url_filter_rule", {
			id: createdRule?.id ?? "",
		});
		const urlAfterDel = (await window.__TAURI_INTERNALS__?.invoke("get_url_filter_state", {})) as {
			rules: Array<{ id: string }>;
		};
		expect(urlAfterDel.rules.some((r) => r.id === createdRule?.id)).toBe(false);

		// 2. Router-side diagnostic & router syslog
		const diagRes = (await window.__TAURI_INTERNALS__?.invoke("run_router_diagnostic", {
			request: { kind: "ping", target: "1.1.1.1" },
		})) as { kind: string; target: string; completed: boolean; output: string };
		expect(diagRes.kind).toBe("ping");
		expect(diagRes.target).toBe("1.1.1.1");
		expect(diagRes.completed).toBe(true);
		expect(diagRes.output).toContain("PING 1.1.1.1");

		const logs = (await window.__TAURI_INTERNALS__?.invoke("get_router_logs", {})) as {
			enabled: boolean;
			entries: string[];
		};
		expect(logs.enabled).toBe(true);
		expect(logs.entries.length).toBeGreaterThanOrEqual(3);

		// 3. DDNS update never returns plaintext password
		const ddnsInitial = (await window.__TAURI_INTERNALS__?.invoke("get_ddns_config", {})) as {
			enabled: boolean;
			hasPassword: boolean;
			supportedProviders: string[];
		};
		expect(ddnsInitial.enabled).toBe(false);
		expect(ddnsInitial.hasPassword).toBe(false);
		expect(ddnsInitial.supportedProviders).toContain("No-IP");

		await window.__TAURI_INTERNALS__?.invoke("update_ddns_config", {
			payload: {
				enabled: true,
				provider: "No-IP",
				username: "demo-user",
				password: "SyntheticDdnsPassword1!",
				domainName: "home.example.net",
			},
		});
		const ddnsAfter = (await window.__TAURI_INTERNALS__?.invoke("get_ddns_config", {})) as Record<
			string,
			unknown
		>;
		expect(ddnsAfter.enabled).toBe(true);
		expect(ddnsAfter.hasPassword).toBe(true);
		expect(ddnsAfter.domainName).toBe("home.example.net");
		expect("password" in ddnsAfter).toBe(false);

		// 4. Standard admin rejects all 8 Wave 2 commands with unsupportedPrivilege
		setDevPrivilegeMode("admin");
		await expect(
			window.__TAURI_INTERNALS__?.invoke("get_url_filter_state", {}),
		).rejects.toMatchObject({ code: "unsupportedPrivilege" });
		await expect(
			window.__TAURI_INTERNALS__?.invoke("set_url_filter_policy", {
				payload: { enabled: false, mode: "blacklist" },
			}),
		).rejects.toMatchObject({ code: "unsupportedPrivilege" });
		await expect(
			window.__TAURI_INTERNALS__?.invoke("save_url_filter_rule", {
				payload: { id: null, name: "Blocked", url: "blocked.example.com" },
			}),
		).rejects.toMatchObject({ code: "unsupportedPrivilege" });
		await expect(
			window.__TAURI_INTERNALS__?.invoke("delete_url_filter_rule", { id: "IGD.FWURL1" }),
		).rejects.toMatchObject({ code: "unsupportedPrivilege" });
		await expect(
			window.__TAURI_INTERNALS__?.invoke("run_router_diagnostic", {
				request: { kind: "ping", target: "1.1.1.1" },
			}),
		).rejects.toMatchObject({ code: "unsupportedPrivilege" });
		await expect(window.__TAURI_INTERNALS__?.invoke("get_router_logs", {})).rejects.toMatchObject({
			code: "unsupportedPrivilege",
		});
		await expect(window.__TAURI_INTERNALS__?.invoke("get_ddns_config", {})).rejects.toMatchObject({
			code: "unsupportedPrivilege",
		});
		await expect(
			window.__TAURI_INTERNALS__?.invoke("update_ddns_config", {
				payload: {
					enabled: false,
					provider: "No-IP",
					username: "",
					password: null,
					domainName: "",
				},
			}),
		).rejects.toMatchObject({ code: "unsupportedPrivilege" });

		exitDemoSession();
		expect(useRouterStore.getState().urlFilterStatus).toBe("idle");
		expect(useRouterStore.getState().routerLogsStatus).toBe("idle");
		expect(useRouterStore.getState().ddnsStatus).toBe("idle");
	});

	it("executes all Group 2 Dev Simulator UI actions & worst-case stress preset strictly inside demo scope", async () => {
		// Seed a live nickname first so we prove worst-case stress never leaks into live localStorage
		setStorageScope("live");
		setDeviceLabel("02:00:00:00:AA:11", "Live Only Label");
		const liveLabelsBefore = window.localStorage.getItem("zeddeck.deviceLabels.v1");

		// Refuses to hijack an active real live session
		useRouterStore.setState({
			connection: { status: "connected", info: { ...DEV_ROUTER_INFO } },
		});
		applyDhcpSimAction("clear");
		expect(getDevIpcMockSnapshot().active).toBe(false);
		useRouterStore.setState({ connection: { status: "idle" } });

		// Enter Demo Session and test every Group 2 simulator action
		expect(enterDemoSession()).toBe(true);
		expect(getStorageScope()).toBe("demo");

		applyDhcpSimAction("clear");
		expect(useRouterStore.getState().dhcpState?.staticLeases).toEqual([]);
		applyDhcpSimAction("seed");
		expect(useRouterStore.getState().dhcpState?.staticLeases.length).toBeGreaterThanOrEqual(2);
		applyDhcpSimAction("toggleUnsupported");
		expect(useRouterStore.getState().dhcpStatus).toBe("unsupported");
		applyDhcpSimAction("toggleUnsupported");
		expect(useRouterStore.getState().dhcpStatus).toBe("ready");

		applyWifiRfSimAction("manual80");
		expect(useRouterStore.getState().wifiRfConfigs[0]?.autoChannel).toBe(false);
		expect(useRouterStore.getState().wifiRfConfigs[1]?.bandwidth).toBe("80MHz");
		applyWifiRfSimAction("toggleUnsupported");
		expect(useRouterStore.getState().wifiRfStatus).toBe("unsupported");
		applyWifiRfSimAction("auto");
		expect(useRouterStore.getState().wifiRfStatus).toBe("ready");

		applyPortForwardingSimAction("clear");
		expect(useRouterStore.getState().portForwardingRules).toEqual([]);
		applyPortForwardingSimAction("seed");
		expect(useRouterStore.getState().portForwardingRules.length).toBeGreaterThanOrEqual(2);
		applyPortForwardingSimAction("toggleUnsupported");
		expect(useRouterStore.getState().portForwardingStatus).toBe("unsupported");

		applyUrlFilterSimAction("toggleWhitelist");
		expect(useRouterStore.getState().urlFilterState?.mode).toBe("whitelist");
		applyUrlFilterSimAction("clear");
		expect(useRouterStore.getState().urlFilterState?.rules).toEqual([]);
		applyUrlFilterSimAction("toggleUnsupported");
		expect(useRouterStore.getState().urlFilterStatus).toBe("unsupported");
		await expect(
			window.__TAURI_INTERNALS__?.invoke("get_url_filter_state", {}),
		).rejects.toMatchObject({ code: "unsupportedPrivilege" });
		applyUrlFilterSimAction("seed");
		expect(useRouterStore.getState().urlFilterStatus).toBe("ready");

		applySecuritySimAction("toggleDmz");
		expect(useRouterStore.getState().securityState?.dmz.enabled).toBe(true);
		const prevFw = useRouterStore.getState().securityState?.firewall.level;
		applySecuritySimAction("cycleFirewall");
		expect(useRouterStore.getState().securityState?.firewall.level).not.toBe(prevFw);
		applySecuritySimAction("toggleUpnp");
		expect(useRouterStore.getState().securityState?.upnp.enabled).toBe(false);
		applySecuritySimAction("toggleUnsupported");
		expect(useRouterStore.getState().securityStatus).toBe("unsupported");

		applyDdnsSimAction("cycleStatus");
		expect(useRouterStore.getState().ddnsConfig?.status).toBe("Authentication Failed");
		applyDdnsSimAction("toggleUnsupported");
		expect(useRouterStore.getState().ddnsStatus).toBe("unsupported");

		applyRouterDiagSimAction("slowLoss");
		expect(useRouterStore.getState().routerDiagnosticResult?.output).toContain("75% packet loss");
		applyRouterDiagSimAction("toggleUnsupported");
		expect(useRouterStore.getState().routerDiagnosticUnsupported).toBe(true);
		applyRouterDiagSimAction("normal");
		expect(useRouterStore.getState().routerDiagnosticResult?.target).toBe("1.1.1.1");

		applyRouterLogsSimAction("errorBurst");
		expect(useRouterStore.getState().routerLogs?.entries.some((e) => e.includes("[ERROR]"))).toBe(
			true,
		);
		applyRouterLogsSimAction("empty");
		expect(useRouterStore.getState().routerLogs?.entries).toEqual([]);
		applyRouterLogsSimAction("toggleUnsupported");
		expect(useRouterStore.getState().routerLogsStatus).toBe("unsupported");

		// Worst-case stress preset populates every Group 2 view without touching live localStorage
		applyWorstCaseStressPreset();
		expect(useRouterStore.getState().dhcpState?.staticLeases[0]?.name).toContain("Unbreakable");
		expect(useRouterStore.getState().portForwardingRules[0]?.name).toContain("Unbreakable");
		expect(useRouterStore.getState().urlFilterState?.rules[0]?.url).toContain("overflow-stress");
		expect(useRouterStore.getState().ddnsConfig?.domainName).toContain("ultra-long");
		expect(useRouterStore.getState().routerLogs?.entries.length).toBeGreaterThanOrEqual(4);
		expect(window.localStorage.getItem("zeddeck.deviceLabels.v1")).toBe(liveLabelsBefore);

		exitDemoSession();
		expect(getStorageScope()).toBe("live");
		expect(window.localStorage.getItem("zeddeck.deviceLabels.v1")).toBe(liveLabelsBefore);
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

		triggerSyntheticNotification("device_joined");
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

	it("round-trips loginPath and adapterId across saved profiles and connect commands with strict validation", async () => {
		expect(enterDemoSession()).toBe(true);

		const saved = (await window.__TAURI_INTERNALS__?.invoke("save_router_profile", {
			payload: {
				name: "FiberHome Lab",
				gatewayUrl: "https://192.168.10.1",
				username: "admin",
				savePassword: true,
				loginPath: " /fh/ ",
				adapterId: "zte_lua_v9",
			},
		})) as { id: string; loginPath: string | null; adapterId: string | null };
		expect(saved.loginPath).toBe("/fh");
		expect(saved.adapterId).toBe("zte_lua_v9");

		const legacyProfile = (await window.__TAURI_INTERNALS__?.invoke("get_saved_profile", {})) as {
			gatewayUrl: string;
			loginPath: string | null;
			adapterId: string | null;
		};
		expect(legacyProfile.gatewayUrl).toBe("https://192.168.10.1");
		expect(legacyProfile.loginPath).toBe("/fh");
		expect(legacyProfile.adapterId).toBe("zte_lua_v9");

		const allProfiles = (await window.__TAURI_INTERNALS__?.invoke("get_saved_profiles", {})) as {
			activeProfileId: string | null;
			profiles: Array<{ id: string; loginPath?: string | null; adapterId?: string | null }>;
		};
		expect(allProfiles.activeProfileId).toBe(saved.id);
		expect(allProfiles.profiles.find((p) => p.id === saved.id)?.loginPath).toBe("/fh");

		// Root "/" normalizes to null on save
		const rootSaved = (await window.__TAURI_INTERNALS__?.invoke("save_router_profile", {
			payload: {
				id: saved.id,
				name: "FiberHome Root",
				gatewayUrl: "https://192.168.10.1",
				username: "admin",
				loginPath: "/",
			},
		})) as { loginPath: string | null; adapterId: string | null };
		expect(rootSaved.loginPath).toBeNull();
		expect(rootSaved.adapterId).toBe("zte_lua_v9");

		// Invalid loginPath values reject with validationError
		await expect(
			window.__TAURI_INTERNALS__?.invoke("save_router_profile", {
				payload: {
					name: "Bad Path",
					gatewayUrl: "https://192.168.10.1",
					username: "admin",
					loginPath: "/../admin",
				},
			}),
		).rejects.toMatchObject({ code: "validationError" });

		await expect(
			window.__TAURI_INTERNALS__?.invoke("connect_router", {
				payload: {
					gateway: "https://192.168.1.1",
					username: "admin",
					password: "secret",
					save: false,
					loginPath: "no-leading-slash",
				},
			}),
		).rejects.toMatchObject({ code: "validationError" });

		// Valid connect_router returns RouterInfo with capabilities and saves loginPath when save: true
		const connected = (await window.__TAURI_INTERNALS__?.invoke("connect_router", {
			payload: {
				gateway: "https://192.168.50.1",
				username: "adminpldt",
				password: "synthetic-password",
				save: true,
				profileName: "PLDT Custom Portal",
				loginPath: "/PLDTadminLogin",
				adapterId: "zte_lua_v9",
			},
		})) as {
			model: string;
			gatewayUrl: string;
			capabilities?: { adapterId: string; ponOptical: boolean };
		};
		expect(connected.model).toBe("F670L");
		expect(connected.gatewayUrl).toBe("https://192.168.50.1");
		expect(connected.capabilities?.adapterId).toBe("zte_lua_v9");
		expect(connected.capabilities?.ponOptical).toBe(true);

		const savedAfterConnect = (await window.__TAURI_INTERNALS__?.invoke(
			"get_saved_profile",
			{},
		)) as { gatewayUrl: string; loginPath: string | null; adapterId: string | null };
		expect(savedAfterConnect.gatewayUrl).toBe("https://192.168.50.1");
		expect(savedAfterConnect.loginPath).toBe("/PLDTadminLogin");
		expect(savedAfterConnect.adapterId).toBe("zte_lua_v9");

		// connect_saved_router & connect_saved_profile return capabilities and honor active preset
		setDevRouterPreset("genericF6600p");
		const viaSaved = (await window.__TAURI_INTERNALS__?.invoke("connect_saved_router", {})) as {
			model: string;
			gatewayUrl: string;
			capabilities?: { adapterId: string; adapterLabel: string };
		};
		expect(viaSaved.model).toBe("F6600P");
		expect(viaSaved.gatewayUrl).toBe("https://192.168.50.1");
		expect(viaSaved.capabilities?.adapterId).toBe("zte_lua_v9");
		expect(viaSaved.capabilities?.adapterLabel).toBe("ZTE Lua/XML (V9+)");

		const viaProfile = (await window.__TAURI_INTERNALS__?.invoke("connect_saved_profile", {
			profileId: saved.id,
		})) as { model: string; gatewayUrl: string; capabilities?: { adapterId: string } };
		expect(viaProfile.model).toBe("F6600P");
		expect(viaProfile.gatewayUrl).toBe("https://192.168.10.1");
		expect(viaProfile.capabilities?.adapterId).toBe("zte_lua_v9");
	});

	it("enforces simulated RouterCapabilities with unsupportedFeature errors on Restricted ISP preset and allows supported features", async () => {
		expect(enterDemoSession()).toBe(true);
		expect(applyRouterPreset("restrictedIsp")).toBe(true);

		expect(getDevIpcMockSnapshot().routerPreset).toBe("restrictedIsp");
		expect(useRouterStore.getState().dashboard?.info.model).toBe("F670L (ISP-Locked)");
		expect(useRouterStore.getState().ponOpticalStatus).toBe("unsupported");
		expect(useRouterStore.getState().dhcpStatus).toBe("unsupported");
		expect(useRouterStore.getState().wifiRfStatus).toBe("unsupported");
		expect(useRouterStore.getState().portForwardingStatus).toBe("unsupported");
		expect(useRouterStore.getState().urlFilterStatus).toBe("unsupported");
		expect(useRouterStore.getState().securityStatus).toBe("unsupported");
		expect(useRouterStore.getState().ddnsStatus).toBe("unsupported");
		expect(useRouterStore.getState().routerLogsStatus).toBe("unsupported");
		expect(useRouterStore.getState().routerDiagnosticUnsupported).toBe(true);

		// fetch_dashboard_state returns capabilities on RouterInfo
		const dash = (await window.__TAURI_INTERNALS__?.invoke("fetch_dashboard_state", {})) as {
			info: { model: string; capabilities?: { ponOptical: boolean; wifiNetworks: boolean } };
		};
		expect(dash.info.model).toBe("F670L (ISP-Locked)");
		expect(dash.info.capabilities?.ponOptical).toBe(false);
		expect(dash.info.capabilities?.wifiNetworks).toBe(true);

		// All disabled capabilities throw structured unsupportedFeature errors matching Rust
		const disabledCalls: Array<[string, Record<string, unknown>]> = [
			["get_pon_optical_info", {}],
			["get_dhcp_state", {}],
			[
				"save_dhcp_static_lease",
				{
					payload: {
						id: null,
						name: "NAS",
						macAddress: "02:00:00:00:00:55",
						ipAddress: "192.168.1.55",
					},
				},
			],
			["get_wifi_rf_configs", {}],
			["get_port_forwarding_rules", {}],
			["get_url_filter_state", {}],
			["get_router_security_state", {}],
			["get_ddns_config", {}],
			["run_router_diagnostic", { request: { kind: "ping", target: "1.1.1.1" } }],
			["get_router_logs", {}],
			["reboot_router", {}],
		];

		for (const [cmd, args] of disabledCalls) {
			await expect(window.__TAURI_INTERNALS__?.invoke(cmd, args)).rejects.toMatchObject({
				code: "unsupportedFeature",
				message: expect.stringContaining("Not supported on this router model or firmware:"),
			});
		}

		// Enabled capabilities continue to work on Restricted ISP
		await expect(
			window.__TAURI_INTERNALS__?.invoke("get_wifi_advanced_settings", {}),
		).resolves.toBeDefined();
		await expect(
			window.__TAURI_INTERNALS__?.invoke("scan_surrounding_wifi", { band: "5G" }),
		).resolves.toBeDefined();
		await expect(
			window.__TAURI_INTERNALS__?.invoke("get_wlan_mac_filter_state", {}),
		).resolves.toBeDefined();
		await expect(
			window.__TAURI_INTERNALS__?.invoke("change_admin_password", {
				payload: { currentPassword: "oldPassword1!", newPassword: "newPassword2!" },
			}),
		).resolves.toBeUndefined();

		// Switching to Generic F6600P restores full capabilities cleanly
		expect(applyRouterPreset("genericF6600p")).toBe(true);
		expect(useRouterStore.getState().dashboard?.info.model).toBe("F6600P");
		expect(useRouterStore.getState().ponOpticalStatus).toBe("ready");
		await expect(
			window.__TAURI_INTERNALS__?.invoke("get_pon_optical_info", {}),
		).resolves.toBeDefined();
		await expect(window.__TAURI_INTERNALS__?.invoke("reboot_router", {})).resolves.toBeUndefined();
	});

	it("simulates unsupportedRouter on connect fault toggle, unknown adapterId, and Connect Screen preset", async () => {
		expect(enterDemoSession()).toBe(true);

		// Unknown explicit adapterId fails with unsupportedRouter
		await expect(
			window.__TAURI_INTERNALS__?.invoke("connect_router", {
				payload: {
					gateway: "https://192.168.1.1",
					username: "admin",
					password: "secret",
					save: false,
					adapterId: "unknown_vendor_v1",
				},
			}),
		).rejects.toMatchObject({ code: "unsupportedRouter" });

		// Fault toggle forces unsupportedRouter across all connect IPC commands
		setDevSimulateUnsupportedRouter(true);
		expect(getDevIpcMockSnapshot().simulateUnsupportedRouter).toBe(true);
		await expect(
			window.__TAURI_INTERNALS__?.invoke("connect_router", {
				payload: {
					gateway: "https://192.168.1.1",
					username: "admin",
					password: "secret",
					save: false,
				},
			}),
		).rejects.toMatchObject({ code: "unsupportedRouter" });
		await expect(
			window.__TAURI_INTERNALS__?.invoke("connect_saved_router", {}),
		).rejects.toMatchObject({ code: "unsupportedRouter" });
		await expect(
			window.__TAURI_INTERNALS__?.invoke("connect_saved_profile", { profileId: "sim-profile-1" }),
		).rejects.toMatchObject({ code: "unsupportedRouter" });

		setDevSimulateUnsupportedRouter(false);
		await expect(
			window.__TAURI_INTERNALS__?.invoke("connect_saved_router", {}),
		).resolves.toMatchObject({ model: "F670L" });

		// Connect screen preset applies unsupportedRouter error directly
		applyConnectPreset("unsupportedRouter");
		expect(useRouterStore.getState().connection).toMatchObject({
			status: "error",
			error: { code: "unsupportedRouter" },
		});

		// Exiting Demo resets preset and fault flags cleanly
		exitDemoSession();
		expect(getDevIpcMockSnapshot().routerPreset).toBe("pldtF670l");
		expect(getDevIpcMockSnapshot().simulateUnsupportedRouter).toBe(false);
	});
});
