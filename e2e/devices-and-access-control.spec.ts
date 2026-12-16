import { expect, test } from "@playwright/test";

import {
	connectViaManualForm,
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

		await page
			.getByRole("region", { name: "Saved router profile" })
			.getByRole("button", { name: /^Connect$/ })
			.click();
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
		await page
			.getByRole("region", { name: "Saved router profile" })
			.getByRole("button", { name: /^Connect$/ })
			.click();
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

		const wlanTab = page.getByRole("tab", { name: /Wi-Fi MAC Filter/ });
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
		await addMacDialog.getByLabel("Rule Name").fill("PlayStation");
		await addMacDialog.getByLabel("Device MAC Address").fill("02:00:00:00:00:77");
		await expect(addMacDialog.getByLabel("Target Wi-Fi SSID")).toHaveValue("__both_primary__");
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

		await page.getByRole("tab", { name: /Scheduled Blocking/ }).click();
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
});
