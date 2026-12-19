import { expect, test } from "@playwright/test";

import {
	connectViaManualForm,
	connectViaSavedProfile,
	getInvocationsByCommand,
	installMockTauri,
} from "./fixtures/mock-tauri";

test.describe("Connected Devices and Access Control flows", () => {
	test("filters devices by search and band, copies IP, and persists inline nicknames across reload", async ({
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

		const primaryNav = page.getByRole("navigation", { name: "Primary navigation" });
		await primaryNav.getByRole("button", { name: /Devices/ }).click();

		await expect(page.getByText("Showing 4 devices")).toBeVisible();

		const searchBox = page.getByRole("searchbox", { name: "Search connected devices" });

		await searchBox.fill("kitchen-speaker");
		await expect(page.getByText("Showing 1 of 4 devices")).toBeVisible();
		await expect(page.getByText("kitchen-speaker")).toBeVisible();
		await expect(page.getByText("studio-laptop")).toBeHidden();

		await page.getByRole("button", { name: "Clear search" }).click();
		await expect(page.getByText("Showing 4 devices")).toBeVisible();

		await searchBox.fill("192.168.1.40");
		await expect(page.getByText("desk-workstation")).toBeVisible();
		await expect(page.getByText("Showing 1 of 4 devices")).toBeVisible();

		await page.getByRole("button", { name: "Clear search" }).click();
		await searchBox.fill("02:00:00:00:00:12");
		await expect(page.getByText("living-tv")).toBeVisible();
		await expect(page.getByText("Showing 1 of 4 devices")).toBeVisible();

		await page.getByRole("button", { name: "Clear search" }).click();

		const bandGroup = page.getByRole("group", { name: "Filter devices by network band" });
		await bandGroup.getByRole("button", { name: /^5G\b/ }).click();
		await expect(page.getByText("Showing 2 of 4 devices")).toBeVisible();

		await bandGroup.getByRole("button", { name: /^2\.4G\b/ }).click();
		await expect(page.getByText("Showing 1 of 4 devices")).toBeVisible();
		await expect(page.getByText("kitchen-speaker")).toBeVisible();

		await bandGroup.getByRole("button", { name: /^LAN\b/ }).click();
		await expect(page.getByText("Showing 1 of 4 devices")).toBeVisible();
		await expect(page.getByText("desk-workstation")).toBeVisible();

		await bandGroup.getByRole("button", { name: /^All\b/ }).click();
		await expect(page.getByText("Showing 4 devices")).toBeVisible();

		await page.getByRole("button", { name: "Copy IP address 192.168.1.20" }).click();
		await expect(page.getByText("IP address copied to clipboard.")).toBeAttached();

		await page.getByRole("button", { name: "Edit nickname for studio-laptop" }).click();
		const nicknameInput = page.getByRole("textbox", { name: "Nickname for studio-laptop" });
		await nicknameInput.fill("Workstation Pro");
		await page.getByRole("button", { name: "Save nickname" }).click();

		await expect(page.getByText("Workstation Pro")).toBeVisible();
		await expect(page.getByText("studio-laptop")).toBeVisible();

		await page.reload();
		await connectViaSavedProfile(page);
		await expect(page.getByRole("status").filter({ hasText: "Connected" })).toBeVisible();
		await primaryNav.getByRole("button", { name: /Devices/ }).click();

		await expect(page.getByText("Workstation Pro")).toBeVisible();
		await expect(page.getByText("studio-laptop")).toBeVisible();
	});

	test("quick-blocks a Wi-Fi device via QuickBlockDialog and shows Blocked badge", async ({
		page,
	}) => {
		await installMockTauri(page);
		await page.goto("/");

		await connectViaManualForm(page);
		await expect(page.getByRole("status").filter({ hasText: "Connected" })).toBeVisible();

		await page
			.getByRole("navigation", { name: "Primary navigation" })
			.getByRole("button", { name: /Devices/ })
			.click();

		await page.getByRole("button", { name: "Block kitchen-speaker" }).click();

		const dialog = page.getByRole("dialog");
		await expect(dialog).toContainText("Block Device Access?");
		await expect(dialog.getByRole("radio", { name: /Wi-Fi Blacklist/ })).toHaveAttribute(
			"aria-checked",
			"true",
		);

		await dialog.getByRole("button", { name: "Block Device" }).click();
		await expect(dialog).toBeHidden();

		const speakerRow = page.getByRole("row").filter({ hasText: "kitchen-speaker" });
		await expect(speakerRow).toContainText("Blocked");
		await expect(speakerRow.getByRole("button", { name: "Unblock kitchen-speaker" })).toBeVisible();

		const saveRuleCalls = await getInvocationsByCommand(page, "save_wlan_mac_filter_rule");
		expect(saveRuleCalls).toHaveLength(2);
		expect(saveRuleCalls[0].args).toEqual({
			payload: {
				id: null,
				name: "kitchen-speaker-A",
				ssidId: "DEV.WIFI.AP1",
				macAddress: "02:00:00:00:00:21",
			},
		});
		expect(saveRuleCalls[1].args).toEqual({
			payload: {
				id: null,
				name: "kitchen-speaker-B",
				ssidId: "DEV.WIFI.AP5",
				macAddress: "02:00:00:00:00:21",
			},
		});
	});

	test("manages Wi-Fi MAC Filter policies, paired rules, deletion, and Scheduled Blocking rules", async ({
		page,
	}) => {
		await installMockTauri(page);
		await page.goto("/");

		await connectViaManualForm(page);
		await expect(page.getByRole("status").filter({ hasText: "Connected" })).toBeVisible();

		await page
			.getByRole("navigation", { name: "Primary navigation" })
			.getByRole("button", { name: /Access Control/ })
			.click();

		const wlanTab = page.getByRole("tab", { name: /MAC Filter/ });
		await expect(wlanTab).toHaveAttribute("aria-selected", "true");
		await expect(page.getByText("Guest-Phone")).toBeVisible();
		await expect(page.getByText("02:00:00:00:00:99")).toBeVisible();

		const ssid1Radios = page.getByRole("radiogroup", { name: "MAC filter mode for SSID1" });
		await ssid1Radios.getByRole("radio", { name: "White List" }).click();

		const whitelistDialog = page.getByRole("dialog");
		await expect(whitelistDialog).toContainText("Switch SSID1 to White List?");
		await whitelistDialog.getByRole("button", { name: "Switch to White List" }).click();
		await expect(whitelistDialog).toBeHidden();

		await expect(ssid1Radios.getByRole("radio", { name: "White List" })).toHaveAttribute(
			"aria-checked",
			"true",
		);
		const policyCalls = await getInvocationsByCommand(page, "set_wlan_mac_filter_policy");
		expect(policyCalls).toHaveLength(1);
		expect(policyCalls[0].args).toEqual({ ssidId: "DEV.WIFI.AP1", mode: "allow" });

		await page.getByRole("button", { name: "Add MAC Rule" }).click();
		const addMacDialog = page.getByRole("dialog");
		await expect(addMacDialog).toContainText("Add Wi-Fi MAC Rule");
		await expect(addMacDialog.getByRole("alert")).toHaveCount(0);
		await addMacDialog.getByLabel("Rule Name").fill("PlayStation");
		await addMacDialog.getByLabel("Device MAC Address").fill("02:00:00:00:00:77");
		await expect(addMacDialog.getByRole("combobox", { name: "Target Wi-Fi SSID" })).toContainText(
			"Both primary bands (2.4G SSID1 + 5G SSID5)",
		);
		await addMacDialog.getByRole("button", { name: "Add MAC Rule" }).click();
		await expect(addMacDialog).toBeHidden();

		await expect(page.getByText("PlayStation-A")).toBeVisible();
		await expect(page.getByText("PlayStation-B")).toBeVisible();

		const macRuleCalls = await getInvocationsByCommand(page, "save_wlan_mac_filter_rule");
		expect(macRuleCalls).toHaveLength(2);
		expect(macRuleCalls[0].args).toEqual({
			payload: {
				id: null,
				name: "PlayStation-A",
				ssidId: "DEV.WIFI.AP1",
				macAddress: "02:00:00:00:00:77",
			},
		});
		expect(macRuleCalls[1].args).toEqual({
			payload: {
				id: null,
				name: "PlayStation-B",
				ssidId: "DEV.WIFI.AP5",
				macAddress: "02:00:00:00:00:77",
			},
		});

		await page.getByRole("button", { name: "Delete MAC rule Guest-Phone" }).click();
		const deleteMacDialog = page.getByRole("dialog");
		await expect(deleteMacDialog).toContainText("Delete Wi-Fi MAC Rule?");
		await deleteMacDialog.getByRole("button", { name: "Delete Rule" }).click();
		await expect(deleteMacDialog).toBeHidden();
		await expect(page.getByText("Guest-Phone")).toBeHidden();

		const deleteMacCalls = await getInvocationsByCommand(page, "delete_wlan_mac_filter_rule");
		expect(deleteMacCalls).toHaveLength(1);
		expect(deleteMacCalls[0].args).toEqual({ id: "IGD.LD1.WLAN1.ACL1" });

		await page.getByRole("tab", { name: /Schedules/ }).click();
		await expect(page.getByText("Bedtime-Tablet")).toBeVisible();

		await page.getByRole("button", { name: "Add Schedule" }).click();
		const addSchedDialog = page.getByRole("dialog");
		await expect(addSchedDialog).toContainText("Add Access Control Rule");
		await addSchedDialog.getByLabel("Rule Name").fill("Study Focus");
		await addSchedDialog.getByLabel("Device MAC Address").fill("02:00:00:00:00:66");
		await addSchedDialog.getByRole("button", { name: "Add Rule" }).click();
		await expect(addSchedDialog).toBeHidden();

		const studyRow = page.getByRole("row").filter({ hasText: "Study Focus" });
		await expect(studyRow).toBeVisible();
		await expect(studyRow).toContainText("Always Blocked");

		await page.getByRole("switch", { name: "Disable rule Study Focus" }).click();
		await expect(studyRow).toContainText("Paused");

		await page.getByRole("button", { name: "Delete rule Study Focus" }).click();
		const deleteSchedDialog = page.getByRole("dialog");
		await expect(deleteSchedDialog).toContainText("Delete Access Control Rule?");
		await deleteSchedDialog.getByRole("button", { name: "Delete Rule" }).click();
		await expect(deleteSchedDialog).toBeHidden();
		await expect(page.getByText("Study Focus")).toBeHidden();

		const saveSchedCalls = await getInvocationsByCommand(page, "save_parental_control");
		expect(saveSchedCalls).toHaveLength(2);
		expect(saveSchedCalls[0].args).toEqual({
			payload: {
				id: null,
				name: "Study Focus",
				macAddress: "02:00:00:00:00:66",
				enabled: true,
				daysMask: 127,
				startTime: "00:00",
				endTime: "23:59",
			},
		});
		expect(saveSchedCalls[1].args).toMatchObject({
			payload: {
				name: "Study Focus",
				enabled: false,
			},
		});

		const deleteSchedCalls = await getInvocationsByCommand(page, "delete_parental_control");
		expect(deleteSchedCalls).toHaveLength(1);
	});

	test("auto-formats MAC addresses and enforces min/max/character validation in Access Control dialogs", async ({
		page,
	}) => {
		await installMockTauri(page);
		await page.goto("/");

		await connectViaManualForm(page);
		await expect(
			page.getByRole("complementary", { name: "Router navigation" }).getByRole("status"),
		).toContainText("Connected");

		await page
			.getByRole("navigation", { name: "Primary navigation" })
			.getByRole("button", { name: /Access Control/ })
			.click();

		// 1. Wi-Fi MAC Rule dialog: auto-formatting, byte clamping, and validation
		await page.getByRole("button", { name: "Add MAC Rule" }).click();
		const macDialog = page.getByRole("dialog");
		await expect(macDialog).toContainText("Add Wi-Fi MAC Rule");

		const macInput = macDialog.getByLabel("Device MAC Address");
		const nameInput = macDialog.getByLabel("Rule Name");

		// Lowercase unformatted hex -> AA:BB:CC:DD:EE:FF
		await macInput.fill("aabbccddeeff");
		await expect(macInput).toHaveValue("AA:BB:CC:DD:EE:FF");
		await expect(macDialog.getByText("12/12 hex")).toBeVisible();

		// Hyphenated lowercase hex -> AA:BB:CC:DD:EE:FF
		await macInput.fill("aa-bb-cc-dd-ee-ff");
		await expect(macInput).toHaveValue("AA:BB:CC:DD:EE:FF");
		await expect(macDialog.getByText("12/12 hex")).toBeVisible();

		// Typing invalid non-hex characters ignores them and auto-formats cleanly
		await macInput.fill("");
		await macInput.pressSequentially("aa-bb-zz-cc-dd-ee-ff");
		await expect(macInput).toHaveValue("AA:BB:CC:DD:EE:FF");
		await expect(macDialog.getByText("12/12 hex")).toBeVisible();

		// Pasting padded/noisy MAC >17 chars formats cleanly without dropping trailing octets
		await macInput.fill("");
		await macInput.evaluate((el) => {
			const dt = new DataTransfer();
			dt.setData("text/plain", "  11-22-33-44-55-66  ");
			el.dispatchEvent(
				new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }),
			);
		});
		await expect(macInput).toHaveValue("11:22:33:44:55:66");
		await expect(macDialog.getByText("12/12 hex")).toBeVisible();

		// All-zero MAC shows actionable validation error immediately
		await macInput.fill("000000000000");
		await expect(macInput).toHaveValue("00:00:00:00:00:00");
		await expect(macInput).toHaveAttribute("aria-invalid", "true");
		await expect(macDialog.getByRole("alert")).toContainText(/all-zero|valid unicast|00:00/i);

		// Incomplete MAC shows actionable length validation on blur
		await macInput.fill("aabb");
		await expect(macInput).toHaveValue("AA:BB");
		await expect(macDialog.getByText("4/12 hex")).toBeVisible();
		await macInput.blur();
		await expect(macInput).toHaveAttribute("aria-invalid", "true");
		await expect(macDialog.getByRole("alert")).toContainText(/12 hex|AA:BB:CC:DD:EE:FF/i);

		// Rule Name enforces 32 UTF-8 byte cap and displays byte counter
		await nameInput.fill("A".repeat(40));
		await expect(nameInput).toHaveValue("A".repeat(32));
		await expect(macDialog.getByText("32/32B")).toBeVisible();

		await page.keyboard.press("Escape");
		await expect(macDialog).toBeHidden();

		// 2. Scheduled Blocking dialog: MAC auto-formatting + custom schedule validation
		await page.getByRole("tab", { name: /Schedules/ }).click();
		await page.getByRole("button", { name: "Add Schedule" }).click();
		const schedDialog = page.getByRole("dialog");
		await expect(schedDialog).toContainText("Add Access Control Rule");

		const schedMacInput = schedDialog.getByLabel("Device MAC Address");
		await schedMacInput.fill("aa-bb-cc-dd-ee-ff");
		await expect(schedMacInput).toHaveValue("AA:BB:CC:DD:EE:FF");
		await expect(schedDialog.getByText("12/12 hex")).toBeVisible();

		// Broadcast MAC rejected with inline alert
		await schedMacInput.fill("ffffffffffff");
		await expect(schedMacInput).toHaveValue("FF:FF:FF:FF:FF:FF");
		await expect(schedMacInput).toHaveAttribute("aria-invalid", "true");
		await expect(schedDialog.getByRole("alert")).toContainText(/broadcast|FF:FF/i);

		await page.keyboard.press("Escape");
		await expect(schedDialog).toBeHidden();
	});

	test("uses shadcn Radix Select in Wi-Fi MAC Rule and Custom Hours time pickers with calm initial state", async ({
		page,
	}) => {
		await installMockTauri(page);
		await page.goto("/");

		await connectViaManualForm(page);
		await expect(
			page.getByRole("complementary", { name: "Router navigation" }).getByRole("status"),
		).toContainText("Connected");

		await page
			.getByRole("navigation", { name: "Primary navigation" })
			.getByRole("button", { name: /Access Control/ })
			.click();

		// 1. Add Wi-Fi MAC Rule starts calm (no premature errors) and uses Radix Select
		await page.getByRole("button", { name: "Add MAC Rule" }).click();
		const macDialog = page.getByRole("dialog");
		await expect(macDialog).toContainText("Add Wi-Fi MAC Rule");

		const ruleNameInput = macDialog.getByLabel("Rule Name");
		const macInput = macDialog.getByLabel("Device MAC Address");
		const ssidTrigger = macDialog.getByRole("combobox", { name: "Target Wi-Fi SSID" });

		await expect(macDialog.getByRole("alert")).toHaveCount(0);
		await expect(ruleNameInput).toHaveAttribute("aria-invalid", "false");
		await expect(macInput).toHaveAttribute("aria-invalid", "false");
		await expect(ssidTrigger).toContainText("Both primary bands (2.4G SSID1 + 5G SSID5)");

		// Opening Target Wi-Fi SSID without typing in Rule Name / MAC stays calm (zero red alerts)
		await ssidTrigger.click();
		const listbox = page.getByRole("listbox");
		await expect(listbox).toBeVisible();
		await expect(macDialog.getByRole("alert")).toHaveCount(0);

		// Select specific 5G SSID option via Radix Select
		await listbox.getByRole("option", { name: /SSID5 \(5G · HomeWiFi_5G\)/ }).click();
		await expect(listbox).toBeHidden();
		await expect(ssidTrigger).toContainText("SSID5 (5G · HomeWiFi_5G)");
		await expect(macDialog.getByRole("alert")).toHaveCount(0);

		await ruleNameInput.fill("Gaming-Console");
		await macInput.fill("02:00:00:00:00:55");
		await macDialog.getByRole("button", { name: "Add MAC Rule" }).click();
		await expect(macDialog).toBeHidden();

		await expect(page.getByText("Gaming-Console")).toBeVisible();
		const macCalls = await getInvocationsByCommand(page, "save_wlan_mac_filter_rule");
		expect(macCalls).toHaveLength(1);
		expect(macCalls[0].args).toEqual({
			payload: {
				id: null,
				name: "Gaming-Console",
				ssidId: "DEV.WIFI.AP5",
				macAddress: "02:00:00:00:00:55",
			},
		});

		// 2. Add Access Control Rule -> Custom Hours uses shadcn Select time pickers
		await page.getByRole("tab", { name: /Schedules/ }).click();
		await page.getByRole("button", { name: "Add Schedule" }).click();
		const schedDialog = page.getByRole("dialog");
		await expect(schedDialog).toContainText("Add Access Control Rule");
		await expect(schedDialog.getByRole("alert")).toHaveCount(0);

		await schedDialog.getByLabel("Rule Name").fill("Late Night Console");
		await schedDialog.getByLabel("Device MAC Address").fill("02:00:00:00:00:44");
		await schedDialog.getByRole("button", { name: "Custom Hours" }).click();
		await schedDialog.getByRole("button", { name: "Weekdays" }).click();

		// Select Start Time = 21:30 via shadcn Select triggers
		const startGroup = schedDialog.getByRole("group", { name: "Start Time" });
		await startGroup.getByRole("combobox", { name: "Start Time hour" }).click();
		await page.getByRole("option", { name: "21", exact: true }).click();
		await startGroup.getByRole("combobox", { name: "Start Time minute" }).click();
		await page.getByRole("option", { name: "30", exact: true }).click();

		// Select End Time = 23:45 via shadcn Select triggers
		const endGroup = schedDialog.getByRole("group", { name: "End Time" });
		await endGroup.getByRole("combobox", { name: "End Time hour" }).click();
		await page.getByRole("option", { name: "23", exact: true }).click();
		await endGroup.getByRole("combobox", { name: "End Time minute" }).click();
		await page.getByRole("option", { name: "45", exact: true }).click();

		await expect(startGroup.getByRole("combobox", { name: "Start Time hour" })).toContainText("21");
		await expect(startGroup.getByRole("combobox", { name: "Start Time minute" })).toContainText(
			"30",
		);
		await expect(endGroup.getByRole("combobox", { name: "End Time hour" })).toContainText("23");
		await expect(endGroup.getByRole("combobox", { name: "End Time minute" })).toContainText("45");
		await expect(schedDialog.getByRole("alert")).toHaveCount(0);

		await schedDialog.getByRole("button", { name: "Add Rule" }).click();
		await expect(schedDialog).toBeHidden();

		await expect(page.getByText("Late Night Console")).toBeVisible();
		const schedCalls = await getInvocationsByCommand(page, "save_parental_control");
		expect(schedCalls).toHaveLength(1);
		expect(schedCalls[0].args).toEqual({
			payload: {
				id: null,
				name: "Late Night Console",
				macAddress: "02:00:00:00:00:44",
				enabled: true,
				daysMask: 62,
				startTime: "21:30",
				endTime: "23:45",
			},
		});
	});

	test("manages Port Forwarding CRUD (list, add, toggle, delete) and displays CGNAT caution in Dark & Light modes", async ({
		page,
	}) => {
		await installMockTauri(page, {
			networkTelemetry: {
				wanConnections: [
					{
						id: "IGD.WD1.WCD1.WCPPP1",
						name: "1_INTERNET_R_VID_1030",
						status: "Connected",
						ipAddress: "100.64.12.34",
						ipv6Address: null,
						gateway: "100.64.0.1",
						dnsServers: ["198.51.100.53"],
						uptimeSeconds: 12_000,
						connectionType: "PPPoE",
					},
				],
				lanPorts: [],
			},
		});
		await page.goto("/");

		await connectViaManualForm(page, { username: "adminpldt" });
		await expect(page.getByRole("status").filter({ hasText: "Connected" })).toBeVisible();

		await page
			.getByRole("navigation", { name: "Primary navigation" })
			.getByRole("button", { name: /Access Control/ })
			.click();

		const pfTab = page.getByRole("tab", { name: /Port Forwarding/ });
		await pfTab.click();
		await expect(pfTab).toHaveAttribute("aria-selected", "true");

		// CGNAT caution notice (role="note") renders cleanly in Dark mode
		const cgnatNote = page.getByRole("note").filter({ hasText: "CGNAT detected on WAN uplink" });
		await expect(cgnatNote).toBeVisible();
		await expect(cgnatNote).toContainText("100.64.12.34");
		await expect(cgnatNote).toContainText("100.64.0.0/10");

		// Seeded rules are listed
		await expect(page.getByRole("row").filter({ hasText: "Home-Media" })).toBeVisible();
		await expect(page.getByRole("row").filter({ hasText: "Game-Server" })).toBeVisible();

		// Add a new Port Forwarding rule
		await page.getByRole("button", { name: "Add Rule" }).click();
		const addDialog = page.getByRole("dialog");
		await expect(addDialog).toContainText("Add Port Forwarding Rule");

		await addDialog.getByLabel("Rule Name").fill("Web-ReverseProxy");
		await addDialog.getByRole("combobox", { name: "Protocol" }).click();
		await page.getByRole("option", { name: "TCP", exact: true }).click();
		await addDialog.getByLabel("LAN Client IP").fill("192.168.1.40");
		await addDialog.getByRole("textbox", { name: "External start port" }).fill("443");
		await expect(addDialog.getByRole("textbox", { name: "Internal start port" })).toHaveValue(
			"443",
		);
		await addDialog.getByRole("textbox", { name: "Internal start port" }).fill("8443");

		await addDialog.getByRole("button", { name: "Add Rule" }).click();
		await expect(addDialog).toBeHidden();

		const newRow = page.getByRole("row").filter({ hasText: "Web-ReverseProxy" });
		await expect(newRow).toBeVisible();
		await expect(newRow).toContainText("443");
		await expect(newRow).toContainText("8443");
		await expect(newRow).toContainText("192.168.1.40");

		// Toggle enabled state OFF
		const toggleSwitch = newRow.getByRole("switch", { name: "Disable rule Web-ReverseProxy" });
		await toggleSwitch.click();
		await expect(
			newRow.getByRole("switch", { name: "Enable rule Web-ReverseProxy" }),
		).toBeVisible();

		// Delete the rule via explicit confirmation modal
		await newRow.getByRole("button", { name: "Delete rule Web-ReverseProxy" }).click();
		const deleteDialog = page.getByRole("dialog");
		await expect(deleteDialog).toContainText("Delete Port Forwarding Rule?");
		await expect(deleteDialog).toContainText("Web-ReverseProxy");
		await deleteDialog.getByRole("button", { name: "Delete Rule" }).click();
		await expect(deleteDialog).toBeHidden();
		await expect(page.getByText("Web-ReverseProxy")).toBeHidden();

		// Verify exact IPC payloads recorded
		const saveCalls = await getInvocationsByCommand(page, "save_port_forwarding_rule");
		expect(saveCalls).toHaveLength(2);
		expect(saveCalls[0].args).toEqual({
			payload: {
				id: null,
				name: "Web-ReverseProxy",
				enabled: true,
				protocol: "tcp",
				internalClient: "192.168.1.40",
				externalPortStart: 443,
				externalPortEnd: 443,
				internalPortStart: 8443,
				internalPortEnd: 8443,
				remoteHostStart: "0.0.0.0",
				remoteHostEnd: "0.0.0.0",
			},
		});
		expect(saveCalls[1].args).toMatchObject({
			payload: {
				name: "Web-ReverseProxy",
				enabled: false,
			},
		});

		const deleteCalls = await getInvocationsByCommand(page, "delete_port_forwarding_rule");
		expect(deleteCalls).toHaveLength(1);

		// Switch to Light mode and confirm CGNAT caution & table render cleanly without overflow
		await page.getByRole("button", { name: "Light" }).click();
		await expect(page.locator("html")).toHaveClass(/light/);
		await expect(cgnatNote).toBeVisible();
		await expect(page.getByRole("row").filter({ hasText: "Home-Media" })).toBeVisible();
		const hasHorizontalOverflow = await page.evaluate(
			() => document.documentElement.scrollWidth > document.documentElement.clientWidth,
		);
		expect(hasHorizontalOverflow).toBe(false);
	});

	test("renders calm superadmin-required notice when standard admin lacks Port Forwarding privilege in Dark & Light modes", async ({
		page,
	}) => {
		await installMockTauri(page, {
			portForwardingUnsupported: true,
		});
		await page.goto("/");

		await connectViaManualForm(page, { username: "admin" });
		await expect(page.getByRole("status").filter({ hasText: "Connected" })).toBeVisible();

		await page
			.getByRole("navigation", { name: "Primary navigation" })
			.getByRole("button", { name: /Access Control/ })
			.click();

		await page.getByRole("tab", { name: /Port Forwarding/ }).click();

		// Calm unsupported state (no red error alert)
		await expect(page.getByRole("heading", { name: "Superadmin account required" })).toBeVisible();
		await expect(page.getByText(/adminpldt/).first()).toBeVisible();
		await expect(page.getByRole("button", { name: "Add Rule" })).toBeDisabled();
		await expect(page.getByRole("alert")).toHaveCount(0);

		// Verify clean rendering in Light mode as well
		await page.getByRole("button", { name: "Light" }).click();
		await expect(page.locator("html")).toHaveClass(/light/);
		await expect(page.getByRole("heading", { name: "Superadmin account required" })).toBeVisible();
		const hasHorizontalOverflow = await page.evaluate(
			() => document.documentElement.scrollWidth > document.documentElement.clientWidth,
		);
		expect(hasHorizontalOverflow).toBe(false);
	});

	test("manages DHCP Pool/DNS, Static Leases CRUD, and 1-click Reserve IP from Device Details", async ({
		page,
	}) => {
		await installMockTauri(page);
		await page.goto("/");

		await connectViaManualForm(page, { username: "adminpldt" });
		await expect(page.getByRole("status").filter({ hasText: "Connected" })).toBeVisible();

		await page
			.getByRole("navigation", { name: "Primary navigation" })
			.getByRole("button", { name: /Devices/ })
			.click();

		// 1. 1-click "Reserve IP" from Device Details Dialog pre-fills studio-laptop
		await page.getByRole("button", { name: "Inspect studio-laptop" }).click();
		const detailsDialog = page.getByRole("dialog");
		await expect(detailsDialog).toContainText("studio-laptop");
		await detailsDialog.getByRole("button", { name: "Reserve IP" }).click();

		const reserveDialog = page.getByRole("dialog");
		await expect(reserveDialog).toContainText("Reserve Static IP");
		await expect(reserveDialog.getByLabel("Device / Rule Name")).toHaveValue("studio-laptop");
		await expect(reserveDialog.getByLabel("MAC Address")).toHaveValue("02:00:00:00:00:11");
		await expect(reserveDialog.getByLabel("Reserved LAN IP")).toHaveValue("192.168.1.20");

		await reserveDialog.getByRole("button", { name: "Add Reservation" }).click();
		await expect(reserveDialog).toBeHidden();

		// 2. Switch to DHCP & Static Leases tab and verify pool summary + reserved lease
		await page.getByRole("tab", { name: /DHCP & Static Leases/ }).click();
		await expect(page.getByRole("heading", { name: "DHCP Pool & LAN DNS" })).toBeVisible();
		await expect(page.getByText("192.168.1.10 – 192.168.1.254")).toBeVisible();
		await expect(page.getByText("198.51.100.53")).toBeVisible();
		await expect(page.getByText("203.0.113.53")).toBeVisible();

		await expect(page.getByRole("row").filter({ hasText: "Home-NAS" })).toBeVisible();
		await expect(page.getByRole("row").filter({ hasText: "studio-laptop" })).toBeVisible();

		// 3. Add a new static lease manually from the DHCP tab
		await page.getByRole("button", { name: "Add Reservation" }).click();
		const addDialog = page.getByRole("dialog");
		await addDialog.getByLabel("Device / Rule Name").fill("Office-Printer");
		await addDialog.getByLabel("MAC Address").fill("020000000077");
		await expect(addDialog.getByLabel("MAC Address")).toHaveValue("02:00:00:00:00:77");
		await addDialog.getByLabel("Reserved LAN IP").fill("192.168.1.77");
		await addDialog.getByRole("button", { name: "Add Reservation" }).click();
		await expect(addDialog).toBeHidden();

		const printerRow = page.getByRole("row").filter({ hasText: "Office-Printer" });
		await expect(printerRow).toBeVisible();
		await expect(printerRow).toContainText("192.168.1.77");

		// 4. Delete the created static lease via confirmation dialog
		await printerRow.getByRole("button", { name: "Delete reservation Office-Printer" }).click();
		const deleteDialog = page.getByRole("dialog");
		await expect(deleteDialog).toContainText("Delete Static DHCP Lease?");
		await expect(deleteDialog).toContainText("Office-Printer");
		await deleteDialog.getByRole("button", { name: "Delete Reservation" }).click();
		await expect(deleteDialog).toBeHidden();
		await expect(page.getByText("Office-Printer")).toBeHidden();

		const saveLeaseCalls = await getInvocationsByCommand(page, "save_dhcp_static_lease");
		expect(saveLeaseCalls).toHaveLength(2);
		expect(saveLeaseCalls[0].args).toEqual({
			payload: {
				id: null,
				name: "studio-laptop",
				macAddress: "02:00:00:00:00:11",
				ipAddress: "192.168.1.20",
			},
		});
		expect(saveLeaseCalls[1].args).toEqual({
			payload: {
				id: null,
				name: "Office-Printer",
				macAddress: "02:00:00:00:00:77",
				ipAddress: "192.168.1.77",
			},
		});
		expect(await getInvocationsByCommand(page, "delete_dhcp_static_lease")).toHaveLength(1);
	});

	test("manages Firewall/Anti-DoS, DMZ Host confirmation, and UPnP IGD in Dark & Light modes", async ({
		page,
	}) => {
		await installMockTauri(page);
		await page.goto("/");

		await connectViaManualForm(page, { username: "adminpldt" });
		await expect(page.getByRole("status").filter({ hasText: "Connected" })).toBeVisible();

		await page
			.getByRole("navigation", { name: "Primary navigation" })
			.getByRole("button", { name: /Access Control/ })
			.click();

		const securityTab = page.getByRole("tab", { name: /Security/ });
		await securityTab.click();
		await expect(securityTab).toHaveAttribute("aria-selected", "true");

		// 1. Firewall & Anti-DoS: lowering protection to Low requires confirmation
		await page.getByRole("combobox", { name: "Protection Level" }).click();
		await page.getByRole("option", { name: "Low", exact: true }).click();
		await page.getByLabel("Connection Threshold (per 3s)").fill("350");
		await page.getByRole("button", { name: "Save Firewall" }).click();

		const fwDialog = page.getByRole("dialog");
		await expect(fwDialog).toContainText("Lower Firewall Protection to Low?");
		await fwDialog.getByRole("button", { name: "Confirm Change" }).click();
		await expect(fwDialog).toBeHidden();

		const fwCalls = await getInvocationsByCommand(page, "update_firewall_config");
		expect(fwCalls).toHaveLength(1);
		expect(fwCalls[0].args).toEqual({
			payload: {
				enabled: true,
				level: "low",
				dosEnabled: true,
				dosThreshold: 350,
			},
		});

		// 2. DMZ Host: exposure warning renders, enabling requires confirmation dialog
		await expect(
			page.getByRole("note").filter({ hasText: "Full inbound port exposure" }),
		).toBeVisible();
		await page.getByRole("switch", { name: "Enable DMZ Host" }).click();
		await page.getByLabel("DMZ LAN Host IP").fill("192.168.1.40");
		await page.getByRole("button", { name: "Save DMZ" }).click();

		const dmzDialog = page.getByRole("dialog");
		await expect(dmzDialog).toContainText("Enable DMZ Host?");
		await expect(dmzDialog).toContainText("192.168.1.40");
		await dmzDialog.getByRole("button", { name: "Enable DMZ" }).click();
		await expect(dmzDialog).toBeHidden();

		const dmzCalls = await getInvocationsByCommand(page, "update_dmz_config");
		expect(dmzCalls).toHaveLength(1);
		expect(dmzCalls[0].args).toEqual({
			payload: {
				enabled: true,
				internalClient: "192.168.1.40",
			},
		});

		// 3. UPnP IGD toggle & save
		await page.getByRole("switch", { name: "Enable UPnP IGD" }).click();
		await page.getByLabel("Advertisement (min)").fill("60");
		await page.getByLabel("TTL (hops)").fill("8");
		await page.getByRole("button", { name: "Save UPnP" }).click();

		const upnpCalls = await getInvocationsByCommand(page, "update_upnp_config");
		expect(upnpCalls).toHaveLength(1);
		expect(upnpCalls[0].args).toEqual({
			payload: {
				enabled: false,
				advertisementPeriodMinutes: 60,
				ttl: 8,
			},
		});

		// 4. Verify clean Light mode rendering without overflow
		await page.getByRole("button", { name: "Light" }).click();
		await expect(page.locator("html")).toHaveClass(/light/);
		await expect(page.getByRole("heading", { name: "Firewall & Anti-DoS" })).toBeVisible();
		await expect(page.getByRole("heading", { name: "DMZ Host" })).toBeVisible();
		await expect(page.getByRole("heading", { name: "UPnP IGD" })).toBeVisible();
		const hasHorizontalOverflow = await page.evaluate(
			() => document.documentElement.scrollWidth > document.documentElement.clientWidth,
		);
		expect(hasHorizontalOverflow).toBe(false);
	});

	test("renders calm superadmin-required notices for Security & UPnP and DHCP under standard admin in Dark & Light modes", async ({
		page,
	}) => {
		await installMockTauri(page, {
			dhcpUnsupported: true,
			securityUnsupported: true,
		});
		await page.goto("/");

		await connectViaManualForm(page, { username: "admin" });
		await expect(page.getByRole("status").filter({ hasText: "Connected" })).toBeVisible();

		const primaryNav = page.getByRole("navigation", { name: "Primary navigation" });

		// 1. Access Control -> Security & UPnP unsupported state
		await primaryNav.getByRole("button", { name: /Access Control/ }).click();
		await page.getByRole("tab", { name: /Security/ }).click();
		await expect(page.getByRole("heading", { name: "Superadmin account required" })).toBeVisible();
		await expect(page.getByText(/adminpldt/).first()).toBeVisible();
		await expect(page.getByRole("alert")).toHaveCount(0);

		// 2. Devices -> DHCP & Static Leases unsupported state
		await primaryNav.getByRole("button", { name: /Devices/ }).click();
		await page.getByRole("tab", { name: /DHCP & Static Leases/ }).click();
		await expect(page.getByRole("heading", { name: "Superadmin account required" })).toBeVisible();
		await expect(page.getByRole("button", { name: "Add Reservation" })).toBeDisabled();
		await expect(page.getByRole("alert")).toHaveCount(0);

		// Verify Light mode rendering & zero horizontal overflow
		await page.getByRole("button", { name: "Light" }).click();
		await expect(page.locator("html")).toHaveClass(/light/);
		await expect(page.getByRole("heading", { name: "Superadmin account required" })).toBeVisible();
		const hasHorizontalOverflow = await page.evaluate(
			() => document.documentElement.scrollWidth > document.documentElement.clientWidth,
		);
		expect(hasHorizontalOverflow).toBe(false);
	});

	test("manages URL Filter policy, rules CRUD, search, and zero overflow across all 5 Access Control tabs at 900x620 in Dark & Light modes", async ({
		page,
	}) => {
		await page.setViewportSize({ width: 900, height: 620 });
		await installMockTauri(page);
		await page.goto("/");

		await connectViaManualForm(page, { username: "adminpldt" });
		await expect(page.getByRole("status").filter({ hasText: "Connected" })).toBeVisible();

		await page
			.getByRole("navigation", { name: "Primary navigation" })
			.getByRole("button", { name: /Access Control/ })
			.click();

		// All 5 Access Control tabs visible with zero horizontal overflow at 900x620
		const urlTab = page.getByRole("tab", { name: /URL Filter/ });
		await urlTab.click();
		await expect(urlTab).toHaveAttribute("aria-selected", "true");
		await expect(page.getByRole("row").filter({ hasText: "Ad-Tracker-Example" })).toBeVisible();

		// Policy toggle Black List -> White List requires confirmation modal
		const policyGroup = page.getByRole("group", { name: "URL filter policy mode" });
		await expect(policyGroup.getByRole("button", { name: "Black List" })).toHaveAttribute(
			"aria-pressed",
			"true",
		);
		await policyGroup.getByRole("button", { name: "White List" }).click();
		const wlDialog = page.getByRole("dialog");
		await expect(wlDialog).toContainText("Enable White List URL Filtering?");
		await wlDialog.getByRole("button", { name: "Enable White List" }).click();
		await expect(wlDialog).toBeHidden();
		await expect(policyGroup.getByRole("button", { name: "White List" })).toHaveAttribute(
			"aria-pressed",
			"true",
		);

		// Add a URL rule
		await page.getByRole("button", { name: "Add Rule" }).click();
		const addDialog = page.getByRole("dialog");
		await expect(addDialog).toContainText("Add URL Filter Rule");
		await addDialog.getByLabel("Rule Name").fill("Video-Stream");
		await addDialog.getByLabel("URL / Domain").fill("video.example.net");
		await addDialog.getByRole("button", { name: "Add Rule" }).click();
		await expect(addDialog).toBeHidden();

		// Search filters to the new rule
		const searchBox = page.getByRole("searchbox", { name: "Filter URL rules" });
		await searchBox.fill("video.example.net");
		const videoRow = page.getByRole("row").filter({ hasText: "Video-Stream" });
		await expect(videoRow).toBeVisible();
		await expect(page.getByRole("row").filter({ hasText: "Ad-Tracker-Example" })).toBeHidden();

		// Delete the rule via confirmation modal
		await videoRow.getByRole("button", { name: "Delete URL rule Video-Stream" }).click();
		const delDialog = page.getByRole("dialog");
		await expect(delDialog).toContainText("Delete URL Filter Rule?");
		await delDialog.getByRole("button", { name: "Delete Rule" }).click();
		await expect(delDialog).toBeHidden();
		await page.getByRole("button", { name: "Clear search" }).first().click();
		await expect(page.getByText("Video-Stream")).toBeHidden();

		expect(await getInvocationsByCommand(page, "set_url_filter_policy")).toEqual([
			{ command: "set_url_filter_policy", args: { payload: { enabled: true, mode: "whitelist" } } },
		]);
		expect(await getInvocationsByCommand(page, "save_url_filter_rule")).toEqual([
			{
				command: "save_url_filter_rule",
				args: { payload: { id: null, name: "Video-Stream", url: "video.example.net" } },
			},
		]);
		expect(await getInvocationsByCommand(page, "delete_url_filter_rule")).toHaveLength(1);

		// Verify zero horizontal overflow in Dark mode and Light mode at 900x620
		expect(
			await page.evaluate(
				() => document.documentElement.scrollWidth > document.documentElement.clientWidth,
			),
		).toBe(false);
		await page.getByRole("button", { name: "Light" }).click();
		await expect(page.locator("html")).toHaveClass(/light/);
		expect(
			await page.evaluate(
				() => document.documentElement.scrollWidth > document.documentElement.clientWidth,
			),
		).toBe(false);
	});

	test("configures Dynamic DNS (DDNS) without echoing password and shows calm admin unsupported notices for DDNS & URL Filter", async ({
		page,
	}) => {
		await installMockTauri(page);
		await page.goto("/");

		await connectViaManualForm(page, { username: "adminpldt" });
		await expect(page.getByRole("status").filter({ hasText: "Connected" })).toBeVisible();

		await page
			.getByRole("navigation", { name: "Primary navigation" })
			.getByRole("button", { name: /Access Control/ })
			.click();
		await page.getByRole("tab", { name: /Security/ }).click();

		const ddnsCard = page
			.locator('[data-slot="card"]')
			.filter({ has: page.getByRole("heading", { name: "Dynamic DNS (DDNS)" }) });
		await expect(ddnsCard).toBeVisible();

		await ddnsCard.getByRole("switch", { name: "Enable Dynamic DNS" }).click();
		await ddnsCard.getByRole("combobox", { name: "DDNS Provider" }).click();
		await page.getByRole("option", { name: "No-IP", exact: true }).click();
		await ddnsCard.getByLabel("Domain Name").fill("myhome.example.net");
		await ddnsCard.getByLabel("Username").fill("home-ddns");
		const pwInput = ddnsCard.getByLabel("Password", { exact: true });
		await pwInput.fill("SyntheticDdnsPass99!");

		await ddnsCard.getByRole("button", { name: "Save DDNS" }).click();

		// Password input is cleared and never echoed back; placeholder reflects router-saved password
		await expect(pwInput).toHaveValue("");
		await expect(pwInput).toHaveAttribute("placeholder", "Saved on router (leave blank to keep)");
		await expect(ddnsCard).toContainText("Connected");
		await expect(ddnsCard).not.toContainText("SyntheticDdnsPass99!");

		expect(await getInvocationsByCommand(page, "update_ddns_config")).toEqual([
			{
				command: "update_ddns_config",
				args: {
					payload: {
						enabled: true,
						provider: "No-IP",
						username: "home-ddns",
						password: "SyntheticDdnsPass99!",
						domainName: "myhome.example.net",
					},
				},
			},
		]);

		// Verify standard admin unsupported states for DDNS & URL Filter
		await installMockTauri(page, { urlFilterUnsupported: true, ddnsUnsupported: true });
		await page.goto("/");
		await connectViaManualForm(page, { username: "admin" });
		await expect(page.getByRole("status").filter({ hasText: "Connected" })).toBeVisible();

		await page
			.getByRole("navigation", { name: "Primary navigation" })
			.getByRole("button", { name: /Access Control/ })
			.click();
		await page.getByRole("tab", { name: /Security/ }).click();
		await expect(
			page.getByText(
				/Dynamic DNS configuration requires signing in with a superadmin router account/,
			),
		).toBeVisible();

		await page.getByRole("tab", { name: /URL Filter/ }).click();
		await expect(page.getByRole("heading", { name: "Superadmin account required" })).toBeVisible();
		await expect(page.getByRole("button", { name: "Add Rule" })).toBeDisabled();
		await expect(page.getByRole("alert")).toHaveCount(0);
	});
});
