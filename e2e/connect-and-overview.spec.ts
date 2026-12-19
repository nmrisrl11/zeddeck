import { expect, test } from "@playwright/test";

import {
	connectViaManualForm,
	connectViaSavedProfile,
	getInvocationsByCommand,
	installMockTauri,
} from "./fixtures/mock-tauri";

test.describe("Connect and Overview flows", () => {
	test("rejects public IP gateway client-side before calling IPC", async ({ page }) => {
		await installMockTauri(page);
		await page.goto("/");

		await page.getByLabel("Gateway URL").fill("https://8.8.8.8");
		await page.getByLabel("Password", { exact: true }).fill("RouterPass123!");
		await page.getByRole("button", { name: /^Sign in to Router$/ }).click();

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
				loginPath: null,
				adapterId: null,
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

		const sidebar = page.getByRole("complementary", { name: "Router navigation" });
		const statusPill = sidebar.getByRole("status").filter({ hasText: "Connected" });
		await expect(statusPill).toContainText("Connected");
		await expect(statusPill).toContainText("192.168.1.1");
		await expect(page.locator("header").getByRole("status")).toHaveCount(0);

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

		await expect(savedRegion.getByRole("button", { name: /Quick Connect/ })).toBeVisible();
		await expect(page.getByRole("button", { name: /^Sign in to Router$/ })).toBeVisible();
		await expect(page.getByRole("button", { name: /^Connect$/ })).toHaveCount(0);

		await connectViaSavedProfile(page);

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

	test("renders 2-column Login layout, neutral input focus, grouped Sidebar, and persistent pinned footer", async ({
		page,
	}) => {
		await page.setViewportSize({ width: 1280, height: 800 });
		await installMockTauri(page);
		await page.goto("/");

		// 2-column desktop split layout on Login
		const brandPanel = page.locator('section[aria-label="ZedDeck overview"]');
		const authPanel = page.locator('section[aria-label="Router authentication"]');
		await expect(brandPanel).toBeVisible();
		await expect(authPanel).toBeVisible();

		const brandBox = await brandPanel.boundingBox();
		const authBox = await authPanel.boundingBox();
		expect(brandBox).not.toBeNull();
		expect(authBox).not.toBeNull();
		expect(brandBox!.x + brandBox!.width).toBeLessThanOrEqual(authBox!.x + 1);

		// Neutral input focus ring (no green/emerald hue)
		const gatewayInput = page.getByLabel("Gateway URL");
		await gatewayInput.focus();
		const focusStyles = await gatewayInput.evaluate((el) => {
			const style = window.getComputedStyle(el);
			return {
				borderColor: style.borderTopColor,
				boxShadow: style.boxShadow,
			};
		});
		const colorMatches = [
			...focusStyles.borderColor.matchAll(/rgba?\((\d+),\s*(\d+),\s*(\d+)/g),
			...focusStyles.boxShadow.matchAll(/rgba?\((\d+),\s*(\d+),\s*(\d+)/g),
		];
		for (const match of colorMatches) {
			const r = Number(match[1]);
			const g = Number(match[2]);
			const b = Number(match[3]);
			// Neutral grayscale/zinc colors have very low channel spread; emerald has huge g - r / g - b delta
			expect(Math.max(r, g, b) - Math.min(r, g, b)).toBeLessThanOrEqual(20);
		}

		// Footer pinned to bottom of Login viewport with Open Source & Support links
		const loginFooter = page.locator("footer");
		const loginFooterBox = await loginFooter.boundingBox();
		expect(loginFooterBox).not.toBeNull();
		expect(Math.abs(loginFooterBox!.y + loginFooterBox!.height - 800)).toBeLessThanOrEqual(2);

		const loginGithubLink = loginFooter.getByRole("link", { name: "Open Source" });
		const loginSupportLink = loginFooter.getByRole("link", { name: "Buy me a coffee" });
		await expect(loginGithubLink).toHaveAttribute("href", "https://github.com/nmrisrl11/zeddeck");
		await expect(loginGithubLink).toHaveAttribute("target", "_blank");
		await expect(loginGithubLink).toHaveAttribute("rel", "noopener noreferrer");
		await expect(loginSupportLink).toHaveAttribute("href", "https://buymeacoffee.com/nmrisrl11");
		await expect(loginSupportLink).toHaveAttribute("target", "_blank");
		await expect(loginSupportLink).toHaveAttribute("rel", "noopener noreferrer");

		await loginGithubLink.click();
		await loginSupportLink.click();
		const loginLinkCalls = await getInvocationsByCommand(page, "open_project_link");
		expect(loginLinkCalls).toEqual([
			{ command: "open_project_link", args: { target: "github" } },
			{ command: "open_project_link", args: { target: "support" } },
		]);

		await connectViaManualForm(page);
		const sidebar = page.getByRole("complementary", { name: "Router navigation" });
		const header = page.locator("header");
		await expect(sidebar.getByRole("status").filter({ hasText: "Connected" })).toBeVisible();
		await expect(sidebar).toContainText(/Updated\s+/);
		const autoSwitch = sidebar.getByRole("switch", { name: "Toggle automatic refresh" });
		await expect(autoSwitch).toBeChecked();
		const refreshButton = sidebar.getByRole("button", { name: "Refresh" });
		await expect(refreshButton).toBeVisible();
		await expect(sidebar.getByRole("group", { name: "Theme" })).toHaveCount(0);

		await expect(header.getByRole("group", { name: "Theme" })).toBeVisible();
		await expect(header.getByRole("status")).toHaveCount(0);
		await expect(header.getByRole("switch", { name: "Toggle automatic refresh" })).toHaveCount(0);
		await expect(header.getByRole("button", { name: "Refresh" })).toHaveCount(0);

		const refreshCallsBefore = (await getInvocationsByCommand(page, "fetch_dashboard_state"))
			.length;
		await refreshButton.click();
		await expect
			.poll(async () => (await getInvocationsByCommand(page, "fetch_dashboard_state")).length)
			.toBeGreaterThan(refreshCallsBefore);
		await autoSwitch.click();
		await expect(autoSwitch).not.toBeChecked();

		// AppShell persistent footer preserves safe Open Source & Support links
		const appFooter = page.locator("footer");
		await expect(appFooter.getByRole("link", { name: "Open Source" })).toHaveAttribute(
			"href",
			"https://github.com/nmrisrl11/zeddeck",
		);
		await expect(appFooter.getByRole("link", { name: "Open Source" })).toHaveAttribute(
			"rel",
			"noopener noreferrer",
		);
		await expect(appFooter.getByRole("link", { name: "Buy me a coffee" })).toHaveAttribute(
			"href",
			"https://buymeacoffee.com/nmrisrl11",
		);
		await expect(appFooter.getByRole("link", { name: "Buy me a coffee" })).toHaveAttribute(
			"rel",
			"noopener noreferrer",
		);

		// Grouped Sidebar navigation
		const primaryNav = page.getByRole("navigation", { name: "Primary navigation" });
		await expect(primaryNav.getByRole("group", { name: "Monitor" })).toBeVisible();
		await expect(primaryNav.getByRole("group", { name: "Network" })).toBeVisible();
		await expect(primaryNav.getByRole("group", { name: "System" })).toBeVisible();

		// Persistent pinned footer on tall page (Overview) stays fixed even when scrolling main content
		const overviewFooterBefore = await page.locator("footer").boundingBox();
		expect(overviewFooterBefore).not.toBeNull();
		expect(
			Math.abs(overviewFooterBefore!.y + overviewFooterBefore!.height - 800),
		).toBeLessThanOrEqual(2);

		await page.evaluate(() => {
			const viewport = document.querySelector<HTMLElement>('[data-slot="scroll-area-viewport"]');
			if (viewport) viewport.scrollTop = viewport.scrollHeight;
		});
		const overviewFooterAfter = await page.locator("footer").boundingBox();
		expect(overviewFooterAfter).not.toBeNull();
		expect(
			Math.abs(overviewFooterAfter!.y + overviewFooterAfter!.height - 800),
		).toBeLessThanOrEqual(2);

		// Persistent pinned footer on short page (Devices) stays anchored to viewport bottom
		await primaryNav.getByRole("button", { name: /Devices/ }).click();
		await expect(page.getByRole("heading", { level: 1, name: "Connected Devices" })).toBeVisible();
		const devicesFooterBox = await page.locator("footer").boundingBox();
		expect(devicesFooterBox).not.toBeNull();
		expect(Math.abs(devicesFooterBox!.y + devicesFooterBox!.height - 800)).toBeLessThanOrEqual(2);
	});

	test("toggles Dark and Light themes across Login, TopBar, and System and persists across reload", async ({
		page,
	}) => {
		await page.setViewportSize({ width: 1280, height: 800 });
		await installMockTauri(page);
		await page.goto("/");

		// Default is dark mode
		await expect(page.locator("html")).toHaveClass(/\bdark\b/);
		await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");

		const loginThemeGroup = page.getByRole("group", { name: "Theme" });
		await expect(loginThemeGroup.getByRole("button", { name: "Dark" })).toHaveAttribute(
			"aria-pressed",
			"true",
		);

		// Switch to Light mode on Login screen
		await loginThemeGroup.getByRole("button", { name: "Light" }).click();
		await expect(page.locator("html")).toHaveClass(/\blight\b/);
		await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
		expect(await page.evaluate(() => localStorage.getItem("zeddeck.theme.v1"))).toBe("light");

		// Persist across reload
		await page.reload();
		await expect(page.locator("html")).toHaveClass(/\blight\b/);
		await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
		const reloadedLoginThemeGroup = page.getByRole("group", { name: "Theme" });
		await expect(reloadedLoginThemeGroup.getByRole("button", { name: "Light" })).toHaveAttribute(
			"aria-pressed",
			"true",
		);
		const loginThemeBox = await reloadedLoginThemeGroup.boundingBox();
		expect(loginThemeBox).not.toBeNull();

		// Connect and verify TopBar theme toggle stays anchored top-right, reflects Light, and syncs with System Preferences
		await connectViaManualForm(page);
		await expect(page.getByRole("status").filter({ hasText: "Connected" })).toBeVisible();

		const sidebar = page.getByRole("complementary", { name: "Router navigation" });
		await expect(sidebar.getByRole("group", { name: "Theme" })).toHaveCount(0);

		const topBarThemeGroup = page.locator("header").getByRole("group", { name: "Theme" });
		await expect(topBarThemeGroup.getByRole("button", { name: "Light" })).toHaveAttribute(
			"aria-pressed",
			"true",
		);
		const topBarThemeBox = await topBarThemeGroup.boundingBox();
		expect(topBarThemeBox).not.toBeNull();
		expect(Math.abs(topBarThemeBox!.x - loginThemeBox!.x)).toBeLessThanOrEqual(2);
		expect(Math.abs(topBarThemeBox!.y - loginThemeBox!.y)).toBeLessThanOrEqual(2);
		expect(Math.abs(topBarThemeBox!.width - loginThemeBox!.width)).toBeLessThanOrEqual(2);
		expect(Math.abs(topBarThemeBox!.height - loginThemeBox!.height)).toBeLessThanOrEqual(2);

		// Switch back to Dark from TopBar
		await topBarThemeGroup.getByRole("button", { name: "Dark" }).click();
		await expect(page.locator("html")).toHaveClass(/\bdark\b/);
		await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");

		// Navigate to System and verify Appearance toggle syncs both ways
		await page
			.getByRole("navigation", { name: "Primary navigation" })
			.getByRole("button", { name: /System/ })
			.click();
		const systemThemeGroup = page.getByRole("main").getByRole("group", { name: "Theme" });
		await expect(systemThemeGroup.getByRole("button", { name: "Dark" })).toHaveAttribute(
			"aria-pressed",
			"true",
		);

		await systemThemeGroup.getByRole("button", { name: "Light" }).click();
		await expect(page.locator("html")).toHaveClass(/\blight\b/);
		await expect(topBarThemeGroup.getByRole("button", { name: "Light" })).toHaveAttribute(
			"aria-pressed",
			"true",
		);
	});

	test("renders Login hardware-console schematic cleanly without overflow in Dark and Light mode at 900x620 and 1280x800", async ({
		page,
	}) => {
		await installMockTauri(page);

		for (const viewport of [
			{ width: 900, height: 620 },
			{ width: 1280, height: 800 },
		]) {
			await page.setViewportSize(viewport);
			await page.goto("/");

			for (const theme of ["Dark", "Light"] as const) {
				await page
					.getByRole("group", { name: "Theme" })
					.getByRole("button", { name: theme })
					.click();
				await expect(page.locator("html")).toHaveAttribute("data-theme", theme.toLowerCase());

				const brandPanel = page.locator('section[aria-label="ZedDeck overview"]');
				await expect(brandPanel).toBeVisible();
				await expect(brandPanel).toContainText("Local Link · Direct");
				await expect(brandPanel).toContainText("This PC");
				await expect(brandPanel).toContainText("Gateway");
				await expect(brandPanel).toContainText("192.168.1.1");
				await expect(brandPanel).toContainText("HTTP/S · LAN");
				await expect(brandPanel).toContainText("RFC1918");
				await expect(brandPanel).toContainText("0 Cloud");
				await expect(brandPanel).toContainText("Direct LAN");
				await expect(brandPanel).toContainText("OS Keychain");
				await expect(brandPanel).toContainText("Zero Cloud");

				const overflow = await page.evaluate(() => {
					const panel = document.querySelector<HTMLElement>(
						'section[aria-label="ZedDeck overview"]',
					);
					return {
						pageX: document.documentElement.scrollWidth > window.innerWidth + 1,
						panelX: panel ? panel.scrollWidth > panel.clientWidth + 1 : true,
						panelY: panel ? panel.scrollHeight > panel.clientHeight + 1 : true,
					};
				});
				expect(overflow, `${theme} @ ${viewport.width}x${viewport.height}`).toEqual({
					pageX: false,
					panelX: false,
					panelY: false,
				});
			}
		}
	});

	test("renders Fiber / PON Optical Signal card with Rx/Tx dBm, Optimal badge, ONT Temp, and GPON O5 in Dark & Light modes", async ({
		page,
	}) => {
		await installMockTauri(page);
		await page.goto("/");

		await connectViaManualForm(page, { username: "adminpldt" });
		await expect(page.getByRole("status").filter({ hasText: "Connected" })).toBeVisible();

		const opticalCard = page
			.locator('[data-slot="card"]')
			.filter({ has: page.getByRole("heading", { name: "Fiber / PON Optical Signal" }) });
		await expect(opticalCard).toBeVisible();
		await expect(opticalCard).toContainText("Optimal");
		await expect(opticalCard).toContainText("O5 Operation");
		await expect(opticalCard).toContainText("-21.42 dBm");
		await expect(opticalCard).toContainText("2.31 dBm");
		await expect(opticalCard).toContainText("44.8 °C");
		await expect(opticalCard).toContainText("3.26 V");
		await expect(opticalCard).toContainText("13.8 mA");
		await expect(opticalCard).toContainText("12");

		// Switch to Light mode and verify clean rendering without horizontal overflow
		await page.getByRole("button", { name: "Light" }).click();
		await expect(page.locator("html")).toHaveClass(/\blight\b/);
		await expect(opticalCard).toBeVisible();
		await expect(opticalCard).toContainText("-21.42 dBm");
		const hasHorizontalOverflow = await page.evaluate(
			() => document.documentElement.scrollWidth > document.documentElement.clientWidth,
		);
		expect(hasHorizontalOverflow).toBe(false);
	});

	test("renders restrained superadmin-only Fiber / PON Optical notice for standard admin in Dark & Light modes", async ({
		page,
	}) => {
		await installMockTauri(page, { ponOpticalUnsupported: true });
		await page.goto("/");

		await connectViaManualForm(page, { username: "admin" });
		await expect(page.getByRole("status").filter({ hasText: "Connected" })).toBeVisible();

		const notice = page.locator('section[aria-label="Fiber optical telemetry"]');
		await expect(notice).toBeVisible();
		await expect(notice).toContainText("Fiber / PON Optical Signal");
		await expect(notice).toContainText("adminpldt");
		await expect(notice).toContainText("Superadmin Only");
		await expect(page.getByRole("alert")).toHaveCount(0);

		// Verify clean Light mode rendering with zero horizontal overflow
		await page.getByRole("button", { name: "Light" }).click();
		await expect(page.locator("html")).toHaveClass(/\blight\b/);
		await expect(notice).toBeVisible();
		const hasHorizontalOverflow = await page.evaluate(
			() => document.documentElement.scrollWidth > document.documentElement.clientWidth,
		);
		expect(hasHorizontalOverflow).toBe(false);
	});
});
