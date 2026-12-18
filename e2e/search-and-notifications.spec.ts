import { expect, test } from "@playwright/test";

import { connectViaManualForm, installMockTauri } from "./fixtures/mock-tauri";

test.describe("Global Search, Notification Center & Notifications/Sound Settings", () => {
	test("opens Global Search via TopBar and Ctrl+K, deep-links devices/sub-tabs, runs Quick Actions, and handles / local-first fallback", async ({
		page,
	}) => {
		await page.addInitScript(() => {
			window.localStorage.setItem(
				"zeddeck.deviceLabels.v1",
				JSON.stringify({ "02:00:00:00:00:11": "Studio MacBook" }),
			);
		});

		await installMockTauri(page);
		await page.goto("/");

		await connectViaManualForm(page, { username: "adminpldt" });
		await expect(page.getByRole("status").filter({ hasText: "Connected" })).toBeVisible();

		// 1. Open Global Search via TopBar button, verify empty-query group order & Esc close
		await page.getByRole("button", { name: "Open global search" }).click();
		const searchDialog = page.getByRole("dialog", { name: "Global Search" });
		await expect(searchDialog).toBeVisible();

		const searchInput = searchDialog.getByRole("combobox");
		await expect(searchInput).toBeFocused();

		const emptyGroupHeadings = await searchDialog.locator("[cmdk-group-heading]").allTextContents();
		expect(emptyGroupHeadings.slice(0, 2)).toEqual(["Views & Sections", "Quick Actions"]);

		await page.keyboard.press("Escape");
		await expect(searchDialog).toBeHidden();

		// 2. Toggle open and closed with Ctrl+K
		await page.keyboard.press("Control+k");
		await expect(searchDialog).toBeVisible();
		await page.keyboard.press("Control+k");
		await expect(searchDialog).toBeHidden();

		// 3. On Overview (no local searchbox), `/` falls back to opening Global Search
		await page.keyboard.press("/");
		await expect(searchDialog).toBeVisible();

		// Search connected device by custom nickname -> deep-link to DeviceDetailsDialog
		await searchInput.fill("Studio MacBook");
		await expect(searchDialog.getByRole("option", { name: /Studio MacBook/ })).toBeVisible();
		await searchDialog.getByRole("option", { name: /Studio MacBook/ }).click();

		await expect(searchDialog).toBeHidden();

		const detailsDialog = page.getByRole("dialog");
		await expect(detailsDialog).toBeVisible();
		await expect(detailsDialog).toContainText("Studio MacBook");
		await expect(detailsDialog).toContainText("02:00:00:00:00:11");
		await detailsDialog
			.locator('[data-slot="dialog-footer"]')
			.getByRole("button", { name: "Close" })
			.click();
		await expect(detailsDialog).toBeHidden();
		await expect(page.getByRole("heading", { level: 1, name: "Connected Devices" })).toBeVisible();

		// 4. On Devices view (local searchbox mounted), `/` focuses local searchbox instead of Global Search
		const localDeviceSearch = page.getByRole("searchbox", { name: "Search connected devices" });
		await expect(localDeviceSearch).not.toBeFocused();
		await page.keyboard.press("/");
		await expect(localDeviceSearch).toBeFocused();
		await expect(searchDialog).toBeHidden();
		await localDeviceSearch.blur();

		// 5. Search connected device by IP and colon-free MAC fragment
		await page.keyboard.press("Control+k");
		await expect(searchDialog).toBeVisible();
		await searchInput.fill("192.168.1.30");
		await expect(searchDialog.getByRole("option", { name: /kitchen-speaker/ })).toBeVisible();

		await searchInput.fill("020000000031");
		const macOption = searchDialog.getByRole("option", { name: /desk-workstation/ });
		await expect(macOption).toBeVisible();
		await macOption.click();

		const lanDetails = page.getByRole("dialog");
		await expect(lanDetails).toBeVisible();
		await expect(lanDetails).toContainText("desk-workstation");
		await expect(lanDetails).toContainText("02:00:00:00:00:31");
		await lanDetails
			.locator('[data-slot="dialog-footer"]')
			.getByRole("button", { name: "Close" })
			.click();
		await expect(lanDetails).toBeHidden();

		// 6. Search sub-tabs: DHCP Static Leases -> Devices DHCP tab; Port Forwarding -> Access Control NAT tab
		await page.keyboard.press("Control+k");
		await searchInput.fill("DHCP Static Leases");
		await searchDialog.getByRole("option", { name: /DHCP & Static Leases/ }).click();
		await expect(page.getByRole("heading", { level: 1, name: "Connected Devices" })).toBeVisible();
		await expect(page.getByRole("tab", { name: /DHCP & Static Leases/ })).toHaveAttribute(
			"aria-selected",
			"true",
		);

		await page.keyboard.press("Control+k");
		await searchInput.fill("Port Forwarding");
		await searchDialog.getByRole("option", { name: /Port Forwarding \(NAT\)/ }).click();
		await expect(page.getByRole("heading", { level: 1, name: "Access Control" })).toBeVisible();
		await expect(page.getByRole("tab", { name: /Port Forwarding/ })).toHaveAttribute(
			"aria-selected",
			"true",
		);

		// 7. Quick Actions: Switch Theme (Dark -> Light) & Open Notification Center
		await expect(page.locator("html")).toHaveClass(/dark/);
		await page.keyboard.press("Control+k");
		await searchInput.fill("Switch Theme");
		await searchDialog.getByRole("option", { name: /Switch Theme \(Dark \/ Light\)/ }).click();
		await expect(searchDialog).toBeHidden();
		await expect(page.locator("html")).toHaveClass(/light/);

		await page.keyboard.press("Control+k");
		await searchInput.fill("Open Notification Center");
		await searchDialog.getByRole("option", { name: /Open Notification Center/ }).click();
		await expect(searchDialog).toBeHidden();
		await expect(page.getByRole("heading", { level: 2, name: "Notifications" })).toBeVisible();
	});

	test("manages Notification Center dropdown, keeps <main> banner-free, and shows GatewaySyncDock sync-error indicator", async ({
		page,
	}) => {
		const now = Date.now();
		await page.addInitScript(
			({ seedNow }) => {
				window.localStorage.setItem(
					"zeddeck.notifications.v1",
					JSON.stringify([
						{
							id: "notif-unknown-1",
							type: "unknown_device",
							category: "unknown_device",
							title: "New device joined your network",
							description: "studio-laptop (02:00:00:00:00:11)",
							detail: "192.168.1.20 · HomeWiFi_5G",
							timestamp: seedNow - 45_000,
							read: false,
							target: {
								view: "devices",
								tab: "connected",
								deviceMac: "02:00:00:00:00:11",
							},
						},
						{
							id: "notif-wan-1",
							type: "wan_offline",
							category: "wan",
							title: "WAN connection offline",
							description: "Primary internet uplink disconnected.",
							detail: "1_INTERNET_R_VID_1030",
							timestamp: seedNow - 180_000,
							read: false,
							target: { view: "overview" },
						},
						{
							id: "notif-update-1",
							type: "app_update",
							category: "app_update",
							title: "ZedDeck 1.1.0 available",
							description: "Signed release v1.1.0 is ready to install.",
							detail: "Current: v1.0.0",
							timestamp: seedNow - 600_000,
							read: true,
							target: { view: "system", tab: "updates-backup" },
						},
					]),
				);
			},
			{ seedNow: now },
		);

		await installMockTauri(page, { failDashboardOnCalls: [2] });
		await page.goto("/");

		await connectViaManualForm(page);
		await expect(page.getByRole("status").filter({ hasText: "Connected" })).toBeVisible();

		// <main> has zero alert banners
		await expect(page.getByRole("main").getByRole("alert")).toHaveCount(0);

		// Unread badge shows 2
		const bellTrigger = page.getByRole("button", { name: /^Notifications/ });
		await expect(bellTrigger).toContainText("2");
		await expect(bellTrigger).toHaveAccessibleName("Notifications (2 unread)");

		// Open Notification Center popover and verify monochrome icon wells, timestamps, and items
		await bellTrigger.click();
		const popover = page.locator('[data-slot="popover-content"]');
		await expect(popover).toBeVisible();
		await expect(popover.getByRole("heading", { level: 2, name: "Notifications" })).toBeVisible();

		const list = popover.getByRole("list", { name: "Notification list" });
		await expect(list.locator("li")).toHaveCount(3);
		await expect(list.locator("li").first().locator("svg")).toHaveCount(1);
		await expect(list.locator("li").first()).toContainText("New device joined your network");
		await expect(list.locator("li").first()).toContainText("192.168.1.20 · HomeWiFi_5G");
		await expect(list.locator("li").first()).toContainText(/\d+s ago|Just now|\d+m ago/);

		// Toggle Sound Mute/Unmute from popover header
		await expect(popover).toContainText("Sound on");
		await popover.getByRole("button", { name: "Mute notification sounds" }).click();
		await expect(popover).toContainText("Muted");
		await popover.getByRole("button", { name: "Unmute notification sounds" }).click();
		await expect(popover).toContainText("Sound on");

		// Click first notification -> marks read, closes popover, deep-links to DeviceDetailsDialog
		await list.getByRole("button", { name: /New device joined your network/ }).click();
		await expect(popover).toBeHidden();

		const detailsDialog = page.getByRole("dialog");
		await expect(detailsDialog).toBeVisible();
		await expect(detailsDialog).toContainText("studio-laptop");
		await detailsDialog
			.locator('[data-slot="dialog-footer"]')
			.getByRole("button", { name: "Close" })
			.click();
		await expect(detailsDialog).toBeHidden();

		// Once modal closes, verify view switched to Connected Devices and unread badge decremented (2 -> 1)
		await expect(page.getByRole("heading", { level: 1, name: "Connected Devices" })).toBeVisible();
		await expect(bellTrigger).toContainText("1");
		await expect(bellTrigger).toHaveAccessibleName("Notifications (1 unread)");

		// Re-open popover -> Mark all read -> badge disappears
		await bellTrigger.click();
		await expect(popover).toBeVisible();
		await popover.getByRole("button", { name: "Mark all read" }).click();
		await expect(popover.getByRole("button", { name: "Mark all read" })).toBeDisabled();
		await expect(bellTrigger).toHaveAccessibleName("Notifications");

		// Clear all -> calm empty state
		await popover.getByRole("button", { name: "Clear all" }).click();
		await expect(popover.getByText("All caught up — no notifications yet.")).toBeVisible();
		await expect(popover.getByRole("button", { name: "Clear all" })).toBeDisabled();
		await page.keyboard.press("Escape");
		await expect(popover).toBeHidden();

		// Trigger a failing refresh -> <main> stays banner-free, GatewaySyncDock shows sync-error indicator, NotificationCenter logs sync_error
		await page.getByRole("button", { name: "Refresh", exact: true }).click();

		const sidebar = page.locator("aside");
		const retrySyncBtn = sidebar.getByRole("button", { name: /Retry router sync/ });
		await expect(retrySyncBtn).toBeVisible();
		await expect(retrySyncBtn).toContainText("Retry");
		await expect(page.getByRole("main").getByRole("alert")).toHaveCount(0);

		await expect(bellTrigger).toContainText("1");
		await bellTrigger.click();
		await expect(popover).toContainText("Router sync failed");
		await expect(popover).toContainText("Unable to reach gateway on the local network.");
		await page.keyboard.press("Escape");

		// Click GatewaySyncDock Retry button -> recovers cleanly and clears indicator
		await retrySyncBtn.click();
		await expect(retrySyncBtn).toBeHidden();
		await expect(page.getByRole("status").filter({ hasText: "Connected" })).toBeVisible();
	});

	test("configures System Notifications & Sound card controls, category toggles, and Reset known devices", async ({
		page,
	}) => {
		await installMockTauri(page);
		await page.goto("/");

		await connectViaManualForm(page);
		await expect(page.getByRole("status").filter({ hasText: "Connected" })).toBeVisible();

		// Navigate via Notification Center footer "Notification settings" link -> System General
		await page.getByRole("button", { name: /^Notifications/ }).click();
		await page.getByRole("button", { name: "Notification settings" }).click();

		await expect(page.getByRole("heading", { level: 1, name: "System" })).toBeVisible();
		const card = page
			.locator('[data-slot="card"]')
			.filter({ has: page.getByRole("heading", { name: "Notifications & Sound" }) });
		await expect(card).toBeVisible();

		const soundSwitch = card.getByRole("switch", { name: "Notification Sounds" });
		const volumeSelect = card.getByLabel("Sound Volume");
		const styleSelect = card.getByLabel("Sound Style");
		const testSoundBtn = card.getByRole("button", { name: "Test sound" });

		// Defaults: enabled, medium, console
		await expect(soundSwitch).toBeChecked();
		await expect(volumeSelect).toBeEnabled();
		await expect(styleSelect).toBeEnabled();
		await expect(testSoundBtn).toBeEnabled();

		// Change Volume to High and Style to Crisp, and preview sound
		await volumeSelect.click();
		await page.getByRole("option", { name: "High" }).click();
		await expect(volumeSelect).toContainText("High");

		await styleSelect.click();
		await page.getByRole("option", { name: "Crisp" }).click();
		await expect(styleSelect).toContainText("Crisp");

		await testSoundBtn.click();

		// Disabling Notification Sounds disables Volume, Style, and Test sound
		await soundSwitch.click();
		await expect(soundSwitch).not.toBeChecked();
		await expect(volumeSelect).toBeDisabled();
		await expect(styleSelect).toBeDisabled();
		await expect(testSoundBtn).toBeDisabled();

		// Re-enable sound
		await soundSwitch.click();
		await expect(soundSwitch).toBeChecked();
		await expect(testSoundBtn).toBeEnabled();

		// Category toggles
		const activitySwitch = card.getByRole("switch", { name: "Device Join / Leave / IP Changes" });
		const ponLosSwitch = card.getByRole("switch", { name: "Fiber / PON Optical LOS" });
		const appUpdateSwitch = card.getByRole("switch", { name: "App Update Alerts" });
		const syncErrorSwitch = card.getByRole("switch", { name: "Router Sync Errors" });

		await expect(activitySwitch).not.toBeChecked();
		await activitySwitch.click();
		await expect(activitySwitch).toBeChecked();

		await expect(ponLosSwitch).toBeChecked();
		await ponLosSwitch.click();
		await expect(ponLosSwitch).not.toBeChecked();

		await expect(appUpdateSwitch).toBeChecked();
		await expect(syncErrorSwitch).toBeChecked();

		// Reset known devices confirmation
		await card.getByRole("button", { name: "Reset known devices" }).click();
		await expect(card.getByText("Known devices re-baselined")).toBeVisible();
	});
});
