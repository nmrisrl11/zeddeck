import { expect, test } from "@playwright/test";

import {
	connectViaManualForm,
	connectViaSavedProfile,
	getInvocationsByCommand,
	installMockTauri,
} from "./fixtures/mock-tauri";

test.describe("Wi-Fi management and System flows", () => {
	test("updates Wi-Fi SSID and password with redacted diff confirmation and renders offline QR", async ({
		page,
	}) => {
		await installMockTauri(page);
		await page.goto("/");

		await connectViaManualForm(page);
		await expect(page.getByRole("status").filter({ hasText: "Connected" })).toBeVisible();

		await page
			.getByRole("navigation", { name: "Primary navigation" })
			.getByRole("button", { name: /Wi-Fi/ })
			.click();

		const card24g = page
			.locator('[data-slot="card"]')
			.filter({ has: page.getByRole("heading", { name: "2.4 GHz Wi-Fi" }) });

		const saveButton = card24g.getByRole("button", { name: "Save Changes" });
		await expect(saveButton).toBeDisabled();

		await card24g.getByLabel("SSID Name", { exact: true }).fill("HomeWiFi_New");
		await card24g.getByLabel("Wi-Fi Password", { exact: true }).fill("UpdatedPass2026!");
		await expect(saveButton).toBeEnabled();

		await saveButton.click();

		const confirmDialog = page.getByRole("dialog");
		await expect(confirmDialog).toContainText("Apply Wi-Fi Changes?");
		await expect(confirmDialog).toContainText("HomeWiFi");
		await expect(confirmDialog).toContainText("HomeWiFi_New");
		await expect(confirmDialog).toContainText("Updated (16 chars)");
		await expect(confirmDialog).not.toContainText("UpdatedPass2026!");
		await expect(confirmDialog).toContainText("Wireless clients will briefly disconnect");

		await confirmDialog.getByRole("button", { name: "Apply Changes" }).click();
		await expect(confirmDialog).toBeHidden();
		await expect(card24g.getByText("Wi-Fi settings sent to router")).toBeVisible();

		const updateCalls = await getInvocationsByCommand(page, "update_wifi_network");
		expect(updateCalls).toHaveLength(1);
		expect(updateCalls[0].args).toEqual({
			payload: {
				id: "DEV.WIFI.AP1",
				ssid: "HomeWiFi_New",
				password: "UpdatedPass2026!",
				enabled: true,
				hidden: false,
			},
		});

		await card24g.getByRole("button", { name: "Show Wi-Fi QR code for HomeWiFi_New" }).click();

		const qrDialog = page.getByRole("dialog");
		await expect(qrDialog).toContainText("Share Wi-Fi via QR Code");
		const qrImage = qrDialog.getByRole("img", { name: "Wi-Fi QR code for HomeWiFi_New" });
		await expect(qrImage).toBeVisible();
		await expect(qrImage).toHaveAttribute("src", /^data:image\/png;base64,/);

		await expect(qrDialog).toContainText("••••••••••••");
		await expect(qrDialog).not.toContainText("UpdatedPass2026!");
		await qrDialog.getByRole("button", { name: "Reveal Wi-Fi password" }).click();
		await expect(qrDialog).toContainText("UpdatedPass2026!");

		await qrDialog
			.locator('[data-slot="dialog-footer"]')
			.getByRole("button", { name: "Close" })
			.click();
		await expect(qrDialog).toBeHidden();
	});

	test("controls Wi-Fi radios, advanced toggles, channel scan, and nearby RF scan sorted by RSSI", async ({
		page,
	}) => {
		await installMockTauri(page);
		await page.goto("/");

		await connectViaManualForm(page);
		await expect(page.getByRole("status").filter({ hasText: "Connected" })).toBeVisible();

		await page
			.getByRole("navigation", { name: "Primary navigation" })
			.getByRole("button", { name: /Wi-Fi/ })
			.click();

		await page.getByRole("tab", { name: /Radio & Advanced/ }).click();

		const radio24gSwitch = page.getByRole("switch", { name: "2.4 GHz Wi-Fi Radio" });
		await expect(radio24gSwitch).toBeChecked();
		await radio24gSwitch.click();

		const disableDialog = page.getByRole("dialog");
		await expect(disableDialog).toContainText("Disable 2.4 GHz Wi-Fi Radio?");
		await disableDialog.getByRole("button", { name: "Disable Radio" }).click();
		await expect(disableDialog).toBeHidden();
		await expect(radio24gSwitch).not.toBeChecked();

		const radioCalls = await getInvocationsByCommand(page, "set_wifi_radio_enabled");
		expect(radioCalls).toHaveLength(1);
		expect(radioCalls[0].args).toEqual({ radioId: "DEV.WIFI.RD1", enabled: false });

		const bandSteeringSwitch = page.getByRole("switch", { name: "WLAN Band Steering" });
		await bandSteeringSwitch.click();
		await expect(bandSteeringSwitch).toBeChecked();
		expect(await getInvocationsByCommand(page, "set_band_steering_enabled")).toEqual([
			{ command: "set_band_steering_enabled", args: { enabled: true } },
		]);

		const wpsSwitch = page.getByRole("switch", { name: "WPS (Wi-Fi Protected Setup)" });
		await wpsSwitch.click();
		await expect(wpsSwitch).toBeChecked();
		expect(await getInvocationsByCommand(page, "set_wps_enabled")).toEqual([
			{ command: "set_wps_enabled", args: { enabled: true } },
		]);

		await page.getByRole("button", { name: "Trigger Channel Scan" }).click();
		await expect(page.getByText("Automatic channel scan triggered.")).toBeVisible();
		expect(await getInvocationsByCommand(page, "trigger_channel_refresh")).toHaveLength(1);

		await page.getByRole("tab", { name: /Nearby Scan/ }).click();
		await page.getByRole("button", { name: "Scan 2.4 GHz" }).click();

		const scanCalls = await getInvocationsByCommand(page, "scan_surrounding_wifi");
		expect(scanCalls).toEqual([{ command: "scan_surrounding_wifi", args: { band: "2.4G" } }]);

		const rows = page.locator("tbody tr");
		await expect(rows).toHaveCount(3);
		await expect(rows.nth(0)).toContainText("NeighborStrong");
		await expect(rows.nth(0)).toContainText("-48 dBm");
		await expect(rows.nth(1)).toContainText("UpstairsMesh");
		await expect(rows.nth(1)).toContainText("-69 dBm");
		await expect(rows.nth(2)).toContainText("CafeGuest");
		await expect(rows.nth(2)).toContainText("-82 dBm");
	});

	test("tunes manual Wi-Fi RF channel, channel width, and TX power with reconnect confirmation", async ({
		page,
	}) => {
		await installMockTauri(page);
		await page.goto("/");

		await connectViaManualForm(page, { username: "adminpldt" });
		await expect(page.getByRole("status").filter({ hasText: "Connected" })).toBeVisible();

		await page
			.getByRole("navigation", { name: "Primary navigation" })
			.getByRole("button", { name: /Wi-Fi/ })
			.click();

		await page.getByRole("tab", { name: /Radio & Advanced/ }).click();
		await expect(page.getByRole("heading", { name: "RF Channel, Width & TX Power" })).toBeVisible();

		const rfCard = page
			.locator('[data-slot="card"]')
			.filter({ has: page.getByRole("heading", { name: "RF Channel, Width & TX Power" }) });
		const band24 = rfCard
			.locator("div.rounded-lg.border")
			.filter({ hasText: "2.4 GHz Radio" })
			.filter({ has: page.getByRole("button", { name: "Apply 2.4G RF" }) });

		// Switch 2.4 GHz off Auto Channel, pick Ch 11, 20MHz width, 80% TX Power
		const autoSwitch = band24.getByRole("switch", { name: "Auto Channel Selection" });
		await expect(autoSwitch).toBeChecked();
		await autoSwitch.click();
		await expect(autoSwitch).not.toBeChecked();

		await band24.getByRole("combobox", { name: "Manual Channel" }).click();
		await page.getByRole("option", { name: "Ch 11", exact: true }).click();

		await band24.getByRole("combobox", { name: "Channel Width" }).click();
		await page.getByRole("option", { name: "20MHz", exact: true }).click();

		await band24.getByRole("combobox", { name: "TX Power" }).click();
		await page.getByRole("option", { name: "80%", exact: true }).click();

		await expect(band24.getByText("Unsaved changes")).toBeVisible();
		await band24.getByRole("button", { name: "Apply 2.4G RF" }).click();

		const confirmDialog = page.getByRole("dialog");
		await expect(confirmDialog).toContainText("Apply 2.4 GHz RF Settings?");
		await expect(confirmDialog).toContainText("11");
		await expect(confirmDialog).toContainText("20MHz");
		await expect(confirmDialog).toContainText("80%");
		await expect(confirmDialog).toContainText("Brief wireless reconnect");

		await confirmDialog.getByRole("button", { name: "Apply RF Settings" }).click();
		await expect(confirmDialog).toBeHidden();

		const rfCalls = await getInvocationsByCommand(page, "update_wifi_rf_config");
		expect(rfCalls).toHaveLength(1);
		expect(rfCalls[0].args).toEqual({
			payload: {
				id: "DEV.WIFI.RD1",
				autoChannel: false,
				autoChannelSkipDfs: false,
				channel: "11",
				bandwidth: "20MHz",
				txPowerPercent: 80,
			},
		});
	});

	test("handles serial reveal, admin password update, desktop preferences, forgetting credentials, and disconnect", async ({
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

		await connectViaSavedProfile(page);
		await expect(page.getByRole("status").filter({ hasText: "Connected" })).toBeVisible();

		await page
			.getByRole("navigation", { name: "Primary navigation" })
			.getByRole("button", { name: /System/ })
			.click();

		await expect(page.getByText("••••••••1234")).toBeVisible();
		await expect(page.getByText("ZTEGC0001234")).toBeHidden();
		await page.getByRole("button", { name: "Show serial number" }).click();
		await expect(page.getByText("ZTEGC0001234")).toBeVisible();
		await page.getByRole("button", { name: "Hide serial number" }).click();
		await expect(page.getByText("••••••••1234")).toBeVisible();

		// Verify Open Source & Buy me a coffee links in System Hardware card
		const mainArea = page.getByRole("main");
		const sysGithubLink = mainArea.getByRole("link", { name: "Open source on GitHub" });
		const sysSupportLink = mainArea.getByRole("link", { name: "Buy me a coffee" });
		await expect(sysGithubLink).toHaveAttribute("href", "https://github.com/nmrisrl11/zeddeck");
		await expect(sysGithubLink).toHaveAttribute("target", "_blank");
		await expect(sysGithubLink).toHaveAttribute("rel", "noopener noreferrer");
		await expect(sysSupportLink).toHaveAttribute("href", "https://buymeacoffee.com/nmrisrl11");
		await expect(sysSupportLink).toHaveAttribute("target", "_blank");
		await expect(sysSupportLink).toHaveAttribute("rel", "noopener noreferrer");

		await sysGithubLink.click();
		await sysSupportLink.click();
		expect(await getInvocationsByCommand(page, "open_project_link")).toEqual([
			{ command: "open_project_link", args: { target: "github" } },
			{ command: "open_project_link", args: { target: "support" } },
		]);

		const currentPw = page.getByLabel("Current Password", { exact: true });
		const newPw = page.getByLabel("New Password", { exact: true });
		const confirmPw = page.getByLabel("Confirm New Password", { exact: true });

		await currentPw.fill("OldAdminPass1!");
		await newPw.fill("NewAdminPass2@");
		await confirmPw.fill("MismatchPass2@");
		await page.getByRole("button", { name: "Update Admin Password" }).click();

		await expect(page.getByRole("alert")).toContainText(
			"New password and confirmation do not match.",
		);
		expect(await getInvocationsByCommand(page, "change_admin_password")).toHaveLength(0);

		await confirmPw.fill("NewAdminPass2@");
		await page.getByRole("button", { name: "Update Admin Password" }).click();

		const pwDialog = page.getByRole("dialog");
		await expect(pwDialog).toContainText("Update router admin password?");
		await pwDialog.getByRole("button", { name: "Update Password" }).click();
		await expect(pwDialog).toBeHidden();

		await expect(page.getByText(/Router admin password updated/)).toBeVisible();
		await expect(currentPw).toHaveValue("");
		await expect(newPw).toHaveValue("");
		await expect(confirmPw).toHaveValue("");

		const pwCalls = await getInvocationsByCommand(page, "change_admin_password");
		expect(pwCalls).toHaveLength(1);
		expect(pwCalls[0].args).toEqual({
			payload: {
				currentPassword: "OldAdminPass1!",
				newPassword: "NewAdminPass2@",
			},
		});

		const traySwitch = page.getByRole("switch", { name: "Minimize to System Tray" });
		await expect(traySwitch).not.toBeChecked();
		await traySwitch.click();
		await expect(traySwitch).toBeChecked();

		const trayCalls = await getInvocationsByCommand(page, "set_minimize_to_tray");
		expect(trayCalls[trayCalls.length - 1]?.args).toEqual({ enabled: true });

		const alertsSwitch = page.getByRole("switch", { name: "Unknown-Device Alerts" });
		await expect(alertsSwitch).toBeChecked();
		await alertsSwitch.click();
		await expect(alertsSwitch).not.toBeChecked();
		await alertsSwitch.click();
		await expect(alertsSwitch).toBeChecked();

		await page.getByRole("button", { name: "Forget Saved Credentials" }).click();
		await expect(page.getByText(/Saved credentials removed/)).toBeVisible();
		expect(await getInvocationsByCommand(page, "clear_saved_profile")).toHaveLength(1);

		await page.getByRole("main").getByRole("button", { name: "Disconnect" }).click();
		await expect(
			page.getByRole("heading", { level: 1, name: "Connect to your router" }),
		).toBeVisible();
		await expect(page.getByRole("region", { name: "Saved router profile" })).toBeHidden();
		expect(await getInvocationsByCommand(page, "disconnect_router")).toHaveLength(1);
	});

	test("runs Router (F670L) Ping probe, filters & copies System Logs, and renders admin unsupported states cleanly", async ({
		page,
	}) => {
		await installMockTauri(page);
		await page.goto("/");

		await connectViaManualForm(page, { username: "adminpldt" });
		await expect(page.getByRole("status").filter({ hasText: "Connected" })).toBeVisible();

		await page
			.getByRole("navigation", { name: "Primary navigation" })
			.getByRole("button", { name: /System/ })
			.click();

		// 1. Diagnostics -> Probe Source: Router (ZTE F670L) Ping
		await page.getByRole("tab", { name: /Diagnostics/ }).click();
		const sourceGroup = page.getByRole("group", { name: "Probe source" });
		await sourceGroup.getByRole("button", { name: /^Router \(ZTE F670L\)$/ }).click();

		await page.getByLabel("Target Host").fill("1.1.1.1");
		await page.getByRole("button", { name: "Run on Router" }).click();

		await expect(page.getByText("Router Ping · 1.1.1.1")).toBeVisible();
		await expect(page.getByText(/PING 1\.1\.1\.1 \(56 data bytes\)/)).toBeVisible();
		expect(await getInvocationsByCommand(page, "run_router_diagnostic")).toEqual([
			{ command: "run_router_diagnostic", args: { request: { kind: "ping", target: "1.1.1.1" } } },
		]);

		// 2. Logs tab: search, severity filter & Copy
		await page.getByRole("tab", { name: /Logs/ }).click();
		await expect(page.getByRole("heading", { name: "Router System Logs" })).toBeVisible();
		await expect(page.getByText("Showing 4 of 4 lines")).toBeVisible();

		await page.getByRole("searchbox", { name: "Filter router system logs" }).fill("firewall");
		await expect(page.getByText("Showing 1 of 4 lines")).toBeVisible();
		await expect(page.getByText(/Dropped unsolicited WAN probe/)).toBeVisible();

		await page.getByRole("button", { name: "Copy", exact: true }).click();
		await expect(page.getByText("Router logs copied to clipboard.")).toBeAttached();

		// 3. Standard admin unsupported states for Router Diagnostics & System Logs in Dark & Light
		await installMockTauri(page, {
			routerDiagnosticUnsupported: true,
			routerLogsUnsupported: true,
		});
		await page.goto("/");
		await connectViaManualForm(page, { username: "admin" });
		await expect(page.getByRole("status").filter({ hasText: "Connected" })).toBeVisible();

		await page
			.getByRole("navigation", { name: "Primary navigation" })
			.getByRole("button", { name: /System/ })
			.click();

		await page.getByRole("tab", { name: /Diagnostics/ }).click();
		await page
			.getByRole("group", { name: "Probe source" })
			.getByRole("button", { name: /^Router \(ZTE F670L\)$/ })
			.click();
		await page.getByRole("button", { name: "Run on Router" }).click();
		await expect(page.getByText("Superadmin account required")).toBeVisible();
		await expect(page.getByRole("alert")).toHaveCount(0);

		await page.getByRole("tab", { name: /Logs/ }).click();
		await expect(page.getByRole("heading", { name: "Superadmin account required" })).toBeVisible();
		await expect(page.getByRole("alert")).toHaveCount(0);

		await page.getByRole("button", { name: "Light" }).click();
		await expect(page.locator("html")).toHaveClass(/light/);
		await expect(page.getByRole("heading", { name: "Superadmin account required" })).toBeVisible();
	});
});
