import { expect, test } from "@playwright/test";

import {
	connectViaManualForm,
	getInvocationsByCommand,
	installMockTauri,
} from "./fixtures/mock-tauri";

test.describe("Connect and Overview flows", () => {
	test("rejects public IP gateway client-side before calling IPC", async ({ page }) => {
		await installMockTauri(page);
		await page.goto("/");

		await page.getByLabel("Gateway URL").fill("https://8.8.8.8");
		await page.getByLabel("Password", { exact: true }).fill("RouterPass123!");
		await page.getByRole("button", { name: /^Connect$/ }).click();

		await expect(page.getByRole("alert")).toContainText("Only private RFC1918 LAN IPv4 addresses");
		const connectCalls = await getInvocationsByCommand(page, "connect_router");
		expect(connectCalls).toHaveLength(0);
	});

	test("surfaces actionable alert for invalid credentials", async ({ page }) => {
		await installMockTauri(page, { failConnectWith: "invalidCredentials" });
		await page.goto("/");

		await connectViaManualForm(page, { password: "WrongPassword1!" });

		const alert = page.getByRole("alert");
		await expect(alert).toContainText("Invalid username or password");
		await expect(alert).toContainText("Check the router login credentials");

		const connectCalls = await getInvocationsByCommand(page, "connect_router");
		expect(connectCalls).toHaveLength(1);
		expect(connectCalls[0].args).toEqual({
			payload: {
				gateway: "https://192.168.1.1",
				username: "admin",
				password: "WrongPassword1!",
				save: false,
			},
		});
	});

	test("surfaces single-session guidance when router session is locked", async ({ page }) => {
		await installMockTauri(page, { failConnectWith: "sessionLocked" });
		await page.goto("/");

		await connectViaManualForm(page);

		const alert = page.getByRole("alert");
		await expect(alert).toContainText("Another admin session is active");
		await expect(alert).toContainText("Close the router web admin panel");
	});

	test("connects manually, renders overview metrics and WAN/LAN telemetry, and filters Devices via 5 GHz card", async ({
		page,
	}) => {
		await installMockTauri(page);
		await page.goto("/");

		await connectViaManualForm(page);

		const statusPill = page.getByRole("status").filter({ hasText: "Connected" });
		await expect(statusPill).toContainText("Connected");
		await expect(statusPill).toContainText("192.168.1.1");

		const metricsRegion = page.getByRole("region", { name: "Connected client counts" });
		await expect(metricsRegion.getByRole("button", { name: /Total Connected/ })).toContainText("4");
		await expect(metricsRegion.getByRole("button", { name: /5 GHz Clients/ })).toContainText("2");
		await expect(metricsRegion.getByRole("button", { name: /2\.4 GHz Clients/ })).toContainText(
			"1",
		);
		await expect(metricsRegion.getByRole("button", { name: /Wired LAN/ })).toContainText("1");

		const wanSection = page.getByRole("region", { name: "WAN uplink telemetry" });
		await expect(wanSection).toContainText("1_INTERNET_R_VID_1030");
		await expect(wanSection).toContainText("Online");
		await expect(wanSection).toContainText("198.51.100.42");
		await expect(wanSection).toContainText("PPPoE");

		const lanSection = page.getByRole("region", { name: "Ethernet LAN ports" });
		await expect(lanSection).toContainText("LAN1");
		await expect(lanSection).toContainText("1 Gbps Full");
		await expect(lanSection).toContainText("LAN2");
		await expect(lanSection).toContainText("LAN3");
		await expect(lanSection).toContainText("100 Mbps Full");
		await expect(lanSection).toContainText("LAN4");

		await metricsRegion.getByRole("button", { name: /5 GHz Clients/ }).click();

		await expect(page.getByRole("heading", { level: 1, name: "Connected Devices" })).toBeVisible();
		const bandGroup = page.getByRole("group", { name: "Filter devices by network band" });
		await expect(bandGroup.getByRole("button", { name: /^5G\b/ })).toHaveAttribute(
			"aria-pressed",
			"true",
		);
		await expect(page.getByText("studio-laptop")).toBeVisible();
		await expect(page.getByText("living-tv")).toBeVisible();
		await expect(page.getByText("kitchen-speaker")).toBeHidden();
		await expect(page.getByText("desk-workstation")).toBeHidden();
	});

	test("quick-connects via saved profile in one click without exposing a password field", async ({
		page,
	}) => {
		await installMockTauri(page, {
			savedProfile: {
				gatewayUrl: "https://192.168.1.1",
				username: "admin",
				hasSavedPassword: true,
			},
		});
		await page.goto("/");

		const savedRegion = page.getByRole("region", { name: "Saved router profile" });
		await expect(savedRegion).toBeVisible();
		await expect(savedRegion).toContainText("192.168.1.1");
		await expect(savedRegion).toContainText("admin");
		await expect(savedRegion.locator('input[type="password"]')).toHaveCount(0);

		await savedRegion.getByRole("button", { name: /^Connect$/ }).click();

		const statusPill = page.getByRole("status").filter({ hasText: "Connected" });
		await expect(statusPill).toContainText("192.168.1.1");

		const savedConnectCalls = await getInvocationsByCommand(page, "connect_saved_router");
		const manualConnectCalls = await getInvocationsByCommand(page, "connect_router");
		expect(savedConnectCalls).toHaveLength(1);
		expect(manualConnectCalls).toHaveLength(0);
	});

	test("surfaces unsupported privilege error on reboot without disconnecting", async ({ page }) => {
		await installMockTauri(page, { rebootUnsupported: true });
		await page.goto("/");

		await connectViaManualForm(page);
		await expect(page.getByRole("status").filter({ hasText: "Connected" })).toBeVisible();

		await page.getByRole("button", { name: "Reboot Router" }).click();

		const dialog = page.getByRole("dialog");
		await expect(dialog).toContainText("Reboot Router?");
		await expect(dialog).toContainText("192.168.1.1");

		await dialog.getByRole("button", { name: "Reboot Router" }).click();

		await expect(dialog.getByRole("alert")).toContainText("Insufficient router permissions");
		await expect(dialog.getByRole("alert")).toContainText("Sign in with an administrator account");

		const rebootCalls = await getInvocationsByCommand(page, "reboot_router");
		expect(rebootCalls).toHaveLength(1);

		await dialog.getByRole("button", { name: "Cancel" }).click();
		await expect(dialog).toBeHidden();
		await expect(page.getByRole("status").filter({ hasText: "Connected" })).toContainText(
			"192.168.1.1",
		);
	});
});
