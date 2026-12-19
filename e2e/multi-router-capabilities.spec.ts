import { expect, test } from "@playwright/test";

import {
	connectViaManualForm,
	connectViaSavedProfile,
	getInvocationsByCommand,
	installMockTauri,
} from "./fixtures/mock-tauri";

test.describe("Multi-Router Capabilities, Login Portal Path & Unsupported Gateway Flows", () => {
	test("validates Connect Advanced Login Portal Path, connects with custom path, and displays saved loginPath badges", async ({
		page,
	}) => {
		await installMockTauri(page);
		await page.goto("/");

		// Advanced panel is collapsed by default
		const advancedToggle = page.getByRole("button", { name: /^Advanced/ });
		await expect(advancedToggle).toHaveAttribute("aria-expanded", "false");
		await expect(page.getByLabel(/Login Portal Path/)).toBeHidden();

		// Expand Advanced -> invalid path shows inline validation error and blocks IPC
		await advancedToggle.click();
		await expect(advancedToggle).toHaveAttribute("aria-expanded", "true");

		const loginPathInput = page.getByLabel(/Login Portal Path/);
		await expect(loginPathInput).toBeVisible();
		await loginPathInput.fill("../bad");
		await page.getByLabel("Password", { exact: true }).fill("RouterPass123!");
		await page.getByRole("button", { name: /^Sign in to Router$/ }).click();

		await expect(loginPathInput).toHaveAttribute("aria-invalid", "true");
		await expect(page.getByText(/Login portal path must start with '\/'/)).toBeVisible();
		expect(await getInvocationsByCommand(page, "connect_router")).toHaveLength(0);

		// Valid custom loginPath + Save credentials connects cleanly and persists metadata
		await loginPathInput.fill("/isp-admin");
		await expect(loginPathInput).toHaveAttribute("aria-invalid", "false");
		await page.getByRole("checkbox").check();
		await page.getByRole("button", { name: /^Sign in to Router$/ }).click();

		await expect(page.getByRole("status").filter({ hasText: "Connected" })).toBeVisible();

		const connectCalls = await getInvocationsByCommand(page, "connect_router");
		expect(connectCalls).toHaveLength(1);
		expect(connectCalls[0].args).toEqual({
			payload: {
				gateway: "https://192.168.1.1",
				username: "admin",
				password: "RouterPass123!",
				save: true,
				loginPath: "/isp-admin",
				adapterId: null,
			},
		});

		// System -> General shows detected adapter label and saved profile loginPath badge
		await page
			.getByRole("navigation", { name: "Primary navigation" })
			.getByRole("button", { name: /System/ })
			.click();
		await expect(page.getByRole("heading", { level: 1, name: "System" })).toBeVisible();
		await expect(page.getByText("ZTE Lua/XML (V9+)")).toBeVisible();
		await expect(page.getByText("/isp-admin")).toBeVisible();

		// Disconnect -> Quick Connect card displays saved loginPath badge and reconnects cleanly
		await page
			.getByRole("complementary", { name: "Router navigation" })
			.getByRole("button", { name: "Disconnect" })
			.click();
		const savedRegion = page.getByRole("region", { name: "Saved router profile" });
		await expect(savedRegion).toBeVisible();
		await expect(savedRegion).toContainText("/isp-admin");

		await connectViaSavedProfile(page);
		await expect(page.getByRole("status").filter({ hasText: "Connected" })).toBeVisible();
		expect(await getInvocationsByCommand(page, "connect_saved_router")).toHaveLength(1);
	});

	test("surfaces calm actionable guidance when connecting to an unsupported router gateway", async ({
		page,
	}) => {
		await installMockTauri(page, { failConnectWith: "unsupportedRouter" });
		await page.goto("/");

		await connectViaManualForm(page, { gateway: "https://192.168.1.1", username: "admin" });

		const alert = page.getByRole("alert");
		await expect(alert).toBeVisible();
		await expect(alert).toContainText("Unsupported router or firmware");
		await expect(alert).toContainText("Local gateway did not match a supported GPON adapter.");
		await expect(page.getByRole("button", { name: /^Sign in to Router$/ })).toBeVisible();
	});

	test("gates views calmly, filters Global Search, and keeps Notification Center clean on Restricted ISP firmware", async ({
		page,
	}) => {
		await installMockTauri(page, {
			info: {
				model: "F670L (ISP-Locked)",
				gatewayUrl: "https://192.168.1.1",
				firmwareVersion: "V9.0.10P1N1-ISP",
				hardwareVersion: "V9.0",
				serialNumber: "ZTEGC0009099",
			},
			capabilities: {
				ponOptical: false,
				dhcpStaticLeases: false,
				wifiNetworks: true,
				wifiRadioAdvanced: true,
				wifiManualRf: false,
				wifiNearbyScan: true,
				wlanMacFilter: true,
				scheduledBlocking: true,
				portForwarding: false,
				urlFilter: false,
				routerSecurity: false,
				ddns: false,
				routerDiagnostics: false,
				routerLogs: false,
				adminPasswordChange: true,
				reboot: false,
			},
		});
		await page.goto("/");

		await connectViaManualForm(page, { username: "admin" });
		await expect(page.getByRole("status").filter({ hasText: "Connected" })).toBeVisible();

		// 1. Overview: PON Optical & Router Reboot show passive role="note" capability alerts (zero runtime errors)
		await expect(
			page.getByRole("note").filter({
				hasText:
					/Fiber \/ PON Optical Signal is not supported on this router model or ISP firmware/,
			}),
		).toBeVisible();
		await expect(
			page.getByRole("note").filter({
				hasText: /Router Reboot is not supported on this router model or ISP firmware/,
			}),
		).toBeVisible();
		await expect(page.getByRole("main").getByRole("alert")).toHaveCount(0);
		expect(await getInvocationsByCommand(page, "get_pon_optical_info")).toHaveLength(0);

		const primaryNav = page.getByRole("navigation", { name: "Primary navigation" });

		// 2. Devices -> DHCP tab shows passive role="note" capability alert and skips IPC
		await primaryNav.getByRole("button", { name: /Devices/ }).click();
		await page.getByRole("tab", { name: /DHCP & Static Leases/ }).click();
		await expect(
			page.getByRole("note").filter({
				hasText: /DHCP & Static Leases is not supported on this router model or ISP firmware/,
			}),
		).toBeVisible();
		await expect(page.getByRole("main").getByRole("alert")).toHaveCount(0);
		expect(await getInvocationsByCommand(page, "get_dhcp_state")).toHaveLength(0);

		// 3. Access Control -> Port Forwarding & URL Filter show passive role="note" alerts
		await primaryNav.getByRole("button", { name: /Access Control/ }).click();
		await page.getByRole("tab", { name: /Port Forwarding/ }).click();
		await expect(
			page.getByRole("note").filter({
				hasText: /Port Forwarding.*is not supported on this router model or ISP firmware/i,
			}),
		).toBeVisible();
		await page.getByRole("tab", { name: /URL Filter/ }).click();
		await expect(
			page.getByRole("note").filter({
				hasText: /URL.*Filter.*is not supported on this router model or ISP firmware/i,
			}),
		).toBeVisible();
		await expect(page.getByRole("main").getByRole("alert")).toHaveCount(0);

		// 4. System -> Diagnostics (Router probe) & Logs show passive role="note" alerts
		await primaryNav.getByRole("button", { name: /System/ }).click();
		await page.getByRole("tab", { name: /Diagnostics/ }).click();
		await page
			.getByRole("group", { name: "Probe source" })
			.getByRole("button", { name: /^Router \(F670L \(ISP-Locked\)\)$/ })
			.click();
		await expect(
			page.getByRole("note").filter({
				hasText: /not supported on this router model or ISP firmware/i,
			}),
		).toBeVisible();

		await page.getByRole("tab", { name: /Logs/ }).click();
		await expect(
			page.getByRole("note").filter({
				hasText: /not supported on this router model or ISP firmware/i,
			}),
		).toBeVisible();
		await expect(page.getByRole("main").getByRole("alert")).toHaveCount(0);

		// 5. Global Search (Ctrl+K) omits capability-disabled sections while retaining supported ones
		await page.keyboard.press("Control+k");
		const searchDialog = page.getByRole("dialog", { name: "Global Search" });
		await expect(searchDialog).toBeVisible();
		const searchInput = searchDialog.getByRole("combobox");

		for (const unavailableQuery of ["pon", "port forwarding", "syslog", "url filter"]) {
			await searchInput.fill(unavailableQuery);
			await expect(
				searchDialog.getByRole("option", {
					name: /Fiber \/ PON Optical Signal|Port Forwarding \(NAT\)|Router Logs \(Syslog\)|URL & Website Filter/,
				}),
			).toHaveCount(0);
		}

		await searchInput.fill("MAC Filter");
		await expect(searchDialog.getByRole("option", { name: /WLAN MAC Filter/ })).toBeVisible();

		await searchInput.fill("Wi-Fi Networks");
		await expect(searchDialog.getByRole("option", { name: /Wi-Fi Networks/ })).toBeVisible();

		await page.keyboard.press("Escape");
		await expect(searchDialog).toBeHidden();

		// 6. Notification Center opens cleanly with zero false-positive sync-error alerts
		const bellTrigger = page.getByRole("button", { name: /^Notifications/ });
		await expect(bellTrigger).toHaveAccessibleName("Notifications");
		await bellTrigger.click();
		const popover = page.locator('[data-slot="popover-content"]');
		await expect(popover).toBeVisible();
		await expect(popover.getByText("All caught up — no notifications yet.")).toBeVisible();
		await expect(popover).not.toContainText("Router sync failed");
		await page.keyboard.press("Escape");
		await expect(popover).toBeHidden();
	});
});
