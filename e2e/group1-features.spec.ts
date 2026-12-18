import { expect, test } from "@playwright/test";

import {
	connectViaManualForm,
	getInvocationsByCommand,
	installMockTauri,
} from "./fixtures/mock-tauri";

test.describe("Group 1 features — telemetry, devices, Wi-Fi, profiles, diagnostics & backup", () => {
	test("renders Overview CPU/Memory sparklines and Local Traffic Throughput strip cleanly in Dark and Light modes at 900x620", async ({
		page,
	}) => {
		await page.setViewportSize({ width: 900, height: 620 });
		await installMockTauri(page);
		await page.goto("/");

		await connectViaManualForm(page);
		await expect(page.getByRole("status").filter({ hasText: "Connected" })).toBeVisible();

		await expect(page.getByRole("img", { name: /CPU Usage history/ })).toBeVisible();
		await expect(page.getByRole("img", { name: /Memory Usage history/ })).toBeVisible();

		const throughputRegion = page.getByRole("region", { name: "Local network throughput" });
		await expect(throughputRegion).toBeVisible();
		await expect(throughputRegion).toContainText("Local Traffic Throughput");
		await expect(throughputRegion).toContainText("LAN Ethernet");
		await expect(throughputRegion).toContainText("Wi-Fi Clients");
		await expect(throughputRegion).toContainText("Collecting samples…");
		await expect(
			throughputRegion.getByRole("img", { name: /LAN Ethernet Download throughput history/ }),
		).toBeVisible();
		await expect(
			throughputRegion.getByRole("img", { name: /Wi-Fi Clients Upload throughput history/ }),
		).toBeVisible();

		// Trigger a second sample via Refresh button and verify sample counter updates
		await page.getByRole("button", { name: "Refresh", exact: true }).click();
		await expect(throughputRegion).toContainText("1 sample");

		// Switch to Light mode and verify zero horizontal overflow at minimum 900x620 viewport
		await page.getByRole("button", { name: "Light" }).click();
		await expect(page.locator("html")).toHaveClass(/light/);

		const hasHorizontalOverflow = await page.evaluate(
			() => document.documentElement.scrollWidth > document.documentElement.clientWidth,
		);
		expect(hasHorizontalOverflow).toBe(false);
	});

	test("handles Devices keyboard shortcut /, Inspect dialog + Wake-on-LAN, activity log toggle/clear, and CSV/JSON export", async ({
		page,
	}) => {
		await page.addInitScript(() => {
			window.localStorage.setItem(
				"zeddeck.deviceEvents.v1",
				JSON.stringify([
					{
						id: "ev-seed-1",
						type: "joined",
						timestamp: Date.now() - 15_000,
						macAddress: "02:00:00:00:00:11",
						hostname: "studio-laptop",
						ipAddress: "192.168.1.20",
						interface: "wifi_5g",
					},
					{
						id: "ev-seed-2",
						type: "ip_changed",
						timestamp: Date.now() - 60_000,
						macAddress: "02:00:00:00:00:31",
						hostname: "desk-workstation",
						ipAddress: "192.168.1.40",
						previousIp: "192.168.1.44",
						interface: "lan",
					},
				]),
			);
		});

		await installMockTauri(page);
		await page.goto("/");

		await connectViaManualForm(page);
		await expect(page.getByRole("status").filter({ hasText: "Connected" })).toBeVisible();

		// Press '2' keyboard shortcut to switch to Devices, then '/' to focus searchbox
		await page.keyboard.press("2");
		await expect(page.getByRole("heading", { level: 1, name: "Connected Devices" })).toBeVisible();

		const searchBox = page.getByRole("searchbox", { name: "Search connected devices" });
		await expect(searchBox).not.toBeFocused();
		await page.keyboard.press("/");
		await expect(searchBox).toBeFocused();
		await searchBox.blur();

		// Inspect device details dialog + Wake-on-LAN
		await page.getByRole("button", { name: "Inspect studio-laptop" }).click();
		const detailsDialog = page.getByRole("dialog");
		await expect(detailsDialog).toBeVisible();
		await expect(detailsDialog).toContainText("studio-laptop");
		await expect(detailsDialog).toContainText("802.11ac");
		await expect(detailsDialog).toContainText("80MHz");
		await expect(detailsDialog).toContainText("-54 dBm");
		await expect(detailsDialog).toContainText("02:00:00:00:00:11");
		await expect(detailsDialog).toContainText("fe80::200:ff:fe00:11");

		await detailsDialog.getByRole("button", { name: "Wake-on-LAN" }).click();
		await expect(detailsDialog).toContainText("Magic packet sent to 02:00:00:00:00:11");
		const wolCalls = await getInvocationsByCommand(page, "send_wake_on_lan");
		expect(wolCalls).toHaveLength(1);
		expect(wolCalls[0].args).toEqual({
			macAddress: "02:00:00:00:00:11",
			broadcastIp: null,
		});

		await detailsDialog
			.locator('[data-slot="dialog-footer"]')
			.getByRole("button", { name: "Close" })
			.click();
		await expect(detailsDialog).toBeHidden();

		// Export CSV & JSON downloads
		const csvDownloadPromise = page.waitForEvent("download");
		await page.getByRole("button", { name: "Export devices as CSV" }).click();
		const csvDownload = await csvDownloadPromise;
		expect(csvDownload.suggestedFilename()).toMatch(/^zeddeck-devices-\d{4}-\d{2}-\d{2}\.csv$/);

		const jsonDownloadPromise = page.waitForEvent("download");
		await page.getByRole("button", { name: "Export devices as JSON" }).click();
		const jsonDownload = await jsonDownloadPromise;
		expect(jsonDownload.suggestedFilename()).toMatch(/^zeddeck-devices-\d{4}-\d{2}-\d{2}\.json$/);

		// Expand and clear local Device Activity Log
		const activityToggle = page.getByRole("button", { name: /Recent Activity/ });
		await expect(activityToggle).toHaveAttribute("aria-expanded", "false");
		await activityToggle.click();
		await expect(activityToggle).toHaveAttribute("aria-expanded", "true");

		const eventList = page.getByRole("list", { name: "Device activity events" });
		await expect(eventList).toContainText("studio-laptop");
		await expect(eventList).toContainText("192.168.1.44 → 192.168.1.40");

		await page.getByRole("button", { name: "Clear device activity log" }).click();
		await expect(page.getByText(/No join, leave, or IP change events recorded yet/)).toBeVisible();
	});

	test("saves per-SSID isolation & max clients, Wi-Fi Radio Sleep Schedule, and Band Steering tuning", async ({
		page,
	}) => {
		await installMockTauri(page);
		await page.goto("/");

		await connectViaManualForm(page);
		await expect(page.getByRole("status").filter({ hasText: "Connected" })).toBeVisible();

		// Switch to Wi-Fi via keyboard shortcut '3'
		await page.keyboard.press("3");
		await expect(page.getByRole("heading", { level: 1, name: "Wi-Fi Networks" })).toBeVisible();

		// 1. Per-SSID Client Isolation + Max Clients diff & save
		const card24g = page
			.locator('[data-slot="card"]')
			.filter({ has: page.getByRole("heading", { name: "2.4 GHz Wi-Fi" }) });

		await card24g.getByRole("switch", { name: "Client Isolation (AP Isolation)" }).click();
		const maxClientsInput = card24g.getByLabel("Max Clients", { exact: true });
		await maxClientsInput.fill("16");

		await card24g.getByRole("button", { name: "Save Changes" }).click();
		const confirmDialog = page.getByRole("dialog");
		await expect(confirmDialog).toContainText("Client Isolation");
		await expect(confirmDialog).toContainText("Max Clients");
		await expect(confirmDialog).toContainText("16");
		await confirmDialog.getByRole("button", { name: "Apply Changes" }).click();
		await expect(confirmDialog).toBeHidden();

		const wifiUpdateCalls = await getInvocationsByCommand(page, "update_wifi_network");
		expect(wifiUpdateCalls).toHaveLength(1);
		expect(wifiUpdateCalls[0].args).toEqual({
			payload: {
				id: "DEV.WIFI.AP1",
				ssid: "HomeWiFi",
				password: "SyntheticPass24",
				enabled: true,
				hidden: false,
				vapIsolationEnabled: true,
				maxClients: 16,
			},
		});

		// 2. Radio & Advanced tab -> Wi-Fi Radio Schedule + Band Steering Tuning
		await page.getByRole("tab", { name: /Radio & Advanced/ }).click();

		const scheduleCard = page
			.locator('[data-slot="card"]')
			.filter({ has: page.getByRole("heading", { name: "Wi-Fi Radio Schedule" }) });

		await scheduleCard.getByRole("switch", { name: "Enable Wi-Fi Schedule" }).click();
		await expect(scheduleCard).toContainText("Wi-Fi radios turn off during the scheduled window");
		await scheduleCard.getByRole("button", { name: "Save Schedule" }).click();
		await expect(scheduleCard.getByText("Wi-Fi radio schedule saved to router")).toBeVisible();

		const scheduleCalls = await getInvocationsByCommand(page, "set_wifi_radio_schedule");
		expect(scheduleCalls).toHaveLength(1);
		expect(scheduleCalls[0].args).toEqual({
			schedule: {
				enabled: true,
				startTime: "23:00",
				endTime: "06:00",
			},
		});

		const steeringCard = page
			.locator('[data-slot="card"]')
			.filter({ has: page.getByRole("heading", { name: "Band Steering Tuning" }) });

		await steeringCard.getByRole("switch", { name: "Load Balancing" }).click();
		await steeringCard.getByLabel("2.4 GHz RSSI Threshold").fill("-72");
		await steeringCard.getByLabel("5 GHz RSSI Threshold").fill("-65");
		await steeringCard.getByRole("button", { name: "Save Tuning" }).click();
		await expect(steeringCard.getByText("Band Steering tuning saved to router")).toBeVisible();

		const steeringCalls = await getInvocationsByCommand(page, "update_band_steering_config");
		expect(steeringCalls).toHaveLength(1);
		expect(steeringCalls[0].args).toEqual({
			config: {
				enabled: false,
				loadBalanceEnabled: true,
				rssiLimit24g: -72,
				rssiLimit5g: -65,
			},
		});
	});

	test("manages multi-router profiles, Desktop preferences & Sync Dock interval, Local Diagnostics, and Updates & Backup", async ({
		page,
	}) => {
		await installMockTauri(page, {
			savedProfiles: {
				activeProfileId: "prof-home",
				profiles: [
					{
						id: "prof-home",
						name: "Home Fiber",
						gatewayUrl: "https://192.168.1.1",
						username: "admin",
						hasSavedPassword: true,
						lastConnectedAt: 1_700_000_000,
					},
					{
						id: "prof-office",
						name: "Office Router",
						gatewayUrl: "https://192.168.100.1",
						username: "admin",
						hasSavedPassword: true,
						lastConnectedAt: 1_700_000_100,
					},
				],
			},
		});
		await page.goto("/");

		// Multi-profile list on Connect screen -> Quick Connect Office Router
		const profilesSection = page.getByRole("region", { name: "Saved router profiles" });
		await expect(profilesSection).toBeVisible();
		await expect(profilesSection).toContainText("Home Fiber");
		await expect(profilesSection).toContainText("Office Router");

		const officeItem = profilesSection.locator("li").filter({ hasText: "Office Router" });
		await officeItem.getByRole("button", { name: /Quick Connect/ }).click();
		await expect(page.getByRole("status").filter({ hasText: "Connected" })).toBeVisible();
		expect(await getInvocationsByCommand(page, "connect_saved_profile")).toEqual([
			{ command: "connect_saved_profile", args: { profileId: "prof-office" } },
		]);

		// Privacy invariant: autoCheckUpdates defaults to false -> zero updater calls on launch
		expect(await getInvocationsByCommand(page, "check_for_app_update")).toHaveLength(0);

		// Switch to System via keyboard shortcut '5'
		await page.keyboard.press("5");
		await expect(page.getByRole("heading", { level: 1, name: "System" })).toBeVisible();

		// 1. General tab: Rename & Forget saved router profiles
		const officeRow = page.locator("li").filter({ hasText: "Office Router" });
		await officeRow.getByRole("button", { name: "Rename" }).click();
		const renameDialog = page.getByRole("dialog");
		await expect(renameDialog).toContainText("Rename router profile");
		await renameDialog.getByLabel("Profile Name").fill("Branch Office");
		await renameDialog.getByRole("button", { name: "Save Profile" }).click();
		await expect(renameDialog).toBeHidden();
		await expect(page.getByText("Branch Office", { exact: true })).toBeVisible();
		expect(await getInvocationsByCommand(page, "save_router_profile")).toHaveLength(1);

		await page.getByRole("button", { name: "Forget Home Fiber" }).click();
		expect(await getInvocationsByCommand(page, "delete_router_profile")).toEqual([
			{ command: "delete_router_profile", args: { profileId: "prof-home" } },
		]);

		// 2. General tab: Auto-Refresh Interval updates Sidebar GatewaySyncDock + Autostart + WAN Alerts
		const sidebar = page.locator("aside");
		await expect(sidebar).toContainText("Auto");
		await expect(sidebar).toContainText("15s");

		await page.getByLabel("Auto-Refresh Interval").click();
		await page.getByRole("option", { name: "30s" }).click();
		await expect(sidebar).toContainText("30s");

		const autostartSwitch = page.getByRole("switch", { name: "Launch at OS Login" });
		await autostartSwitch.click();
		await expect(autostartSwitch).toBeChecked();
		expect(await getInvocationsByCommand(page, "set_autostart_enabled")).toEqual([
			{ command: "set_autostart_enabled", args: { enabled: true } },
		]);

		const wanAlertsSwitch = page.getByRole("switch", { name: "WAN Outage & Recovery" });
		await expect(wanAlertsSwitch).toBeChecked();
		await wanAlertsSwitch.click();
		await expect(wanAlertsSwitch).not.toBeChecked();
		await wanAlertsSwitch.click();
		await expect(wanAlertsSwitch).toBeChecked();

		// 3. Diagnostics tab: Gateway Latency + Ping with non-RFC1918 caution
		await page.getByRole("tab", { name: /Diagnostics/ }).click();
		await page.getByRole("button", { name: "Run" }).click();
		await expect(page.getByText(/gatewayLatency succeeded/)).toBeVisible();

		await page
			.getByRole("group", { name: "Diagnostic tool" })
			.getByRole("button", { name: "Ping" })
			.click();
		await page.getByRole("button", { name: "1.1.1.1" }).click();
		await expect(page.getByText(/outside your local RFC1918 network/)).toBeVisible();
		await page.getByRole("button", { name: "Run" }).click();
		await expect(page.getByText(/ping succeeded for 1\.1\.1\.1/)).toBeVisible();

		const diagCalls = await getInvocationsByCommand(page, "run_local_diagnostic");
		expect(diagCalls).toHaveLength(2);
		expect(diagCalls[0].args).toEqual({
			request: { kind: "gatewayLatency", target: "https://192.168.100.1" },
		});
		expect(diagCalls[1].args).toEqual({
			request: { kind: "ping", target: "1.1.1.1" },
		});

		// 4. Updates & Backup tab: Check for updates, opt-in toggle, Export & Validated Import
		await page.getByRole("tab", { name: /Updates & Backup/ }).click();

		const autoUpdateSwitch = page.getByRole("switch", { name: "Check for updates on startup" });
		await expect(autoUpdateSwitch).not.toBeChecked();
		await page.getByRole("button", { name: "Check for updates" }).click();
		await expect(page.getByText("You are running the latest version of ZedDeck.")).toBeVisible();
		expect(await getInvocationsByCommand(page, "check_for_app_update")).toHaveLength(1);

		await autoUpdateSwitch.click();
		await expect(autoUpdateSwitch).toBeChecked();

		const backupDownloadPromise = page.waitForEvent("download");
		await page.getByRole("button", { name: "Export Backup (.json)" }).click();
		const backupDownload = await backupDownloadPromise;
		expect(backupDownload.suggestedFilename()).toMatch(/^zeddeck-backup-\d{4}-\d{2}-\d{2}\.json$/);

		// Reject backup containing forbidden secret key
		const fileInput = page.getByLabel("Import local backup JSON file");
		await fileInput.setInputFiles({
			name: "bad-backup.json",
			mimeType: "application/json",
			buffer: Buffer.from(
				JSON.stringify({
					version: 1,
					password: "leaked",
					deviceLabels: {},
					knownMacs: [],
					preferences: {
						theme: "dark",
						pollingIntervalMs: 15_000,
						minimizeToTray: false,
						unknownDeviceAlerts: false,
						wanAlerts: false,
						autoCheckUpdates: false,
					},
				}),
			),
		});
		await expect(page.getByRole("alert")).toContainText("must not contain passwords");

		// Accept valid v1 backup and apply Light theme + 60s polling interval
		await fileInput.setInputFiles({
			name: "valid-backup.json",
			mimeType: "application/json",
			buffer: Buffer.from(
				JSON.stringify({
					version: 1,
					exportedAt: "2026-12-16T00:00:00.000Z",
					deviceLabels: { "02:00:00:00:00:11": "Main MacBook" },
					knownMacs: ["02:00:00:00:00:11"],
					preferences: {
						theme: "light",
						pollingIntervalMs: 60_000,
						minimizeToTray: false,
						unknownDeviceAlerts: false,
						wanAlerts: false,
						autoCheckUpdates: false,
					},
				}),
			),
		});
		await expect(page.getByText(/Backup restored \(1 nicknames, 1 known MACs/)).toBeVisible();
		await expect(page.locator("html")).toHaveClass(/light/);
		await expect(sidebar).toContainText("60s");
	});

	test("isolates Live localStorage from Demo Session activity events and disables Dev Simulator during live sessions", async ({
		page,
	}) => {
		await page.addInitScript(() => {
			window.localStorage.setItem(
				"zeddeck.deviceEvents.v1",
				JSON.stringify([
					{
						id: "live-only-event",
						type: "joined",
						timestamp: Date.now() - 30_000,
						macAddress: "02:00:00:00:00:31",
						hostname: "live-nas-only",
						ipAddress: "192.168.1.40",
						interface: "lan",
					},
				]),
			);
			window.localStorage.setItem(
				"zeddeck.deviceLabels.v1",
				JSON.stringify({ "02:00:00:00:00:31": "Live NAS Label" }),
			);
		});

		await installMockTauri(page);
		await page.goto("/");

		// 1. Live login -> Dev Simulator shortcut Ctrl+Shift+D is completely ignored
		await connectViaManualForm(page);
		await expect(page.getByRole("status").filter({ hasText: "Connected" })).toBeVisible();
		await page.keyboard.press("Control+Shift+D");
		await expect(page.getByRole("complementary", { name: "ZedDeck Dev Simulator" })).toBeHidden();

		// 2. Disconnect -> back on Connect screen -> open Dev Simulator and enter Demo Session
		await page.getByRole("button", { name: "Disconnect" }).click();
		await expect(page.getByRole("button", { name: /^Sign in to Router$/ })).toBeVisible();

		await page.keyboard.press("Control+Shift+D");
		const devDrawer = page.getByRole("complementary", { name: "ZedDeck Dev Simulator" });
		await expect(devDrawer).toBeVisible();
		await devDrawer.getByRole("button", { name: "Enter Demo Session" }).click();
		await expect(devDrawer).toContainText("Demo Session — Sandbox");

		// 3. Inside Demo Session, Devices Recent Activity shows ONLY synthetic demo events
		await devDrawer.getByRole("button", { name: "Devices", exact: true }).click();
		await devDrawer.getByRole("button", { name: "Close Dev Simulator" }).click();
		await expect(devDrawer).toBeHidden();

		const demoActivityToggle = page.getByRole("button", { name: /Recent Activity/ });
		await demoActivityToggle.click();
		const demoEventList = page.getByRole("list", { name: "Device activity events" });
		await expect(demoEventList).toContainText("pixel-handset");
		await expect(demoEventList).not.toContainText("live-nas-only");

		// 4. Exit Demo Session -> reconnect to Live -> ONLY original live event & label remain
		await page.keyboard.press("Control+Shift+D");
		await expect(devDrawer).toBeVisible();
		await devDrawer.getByRole("button", { name: /^Exit Demo$/ }).click();
		await expect(devDrawer).not.toContainText("Demo Session — Sandbox");
		await devDrawer.getByRole("button", { name: "Close Dev Simulator" }).click();

		await connectViaManualForm(page);
		await expect(page.getByRole("status").filter({ hasText: "Connected" })).toBeVisible();
		await page.keyboard.press("2");
		await expect(page.getByText("Live NAS Label")).toBeVisible();

		await page.getByRole("button", { name: /Recent Activity/ }).click();
		const liveEventList = page.getByRole("list", { name: "Device activity events" });
		await expect(liveEventList).toContainText("Live NAS Label");
		await expect(liveEventList).toContainText("192.168.1.40");
		await expect(liveEventList).not.toContainText("pixel-handset");
		await expect(liveEventList).not.toContainText("guest-ereader");
	});
});
