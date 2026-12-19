import { afterEach, describe, expect, it } from "vitest";

import {
	formatSignalStrength,
	getDeviceInterfaceMeta,
	getWifiBandMeta,
} from "@/lib/device-display";
import {
	formatCount,
	formatGatewayHost,
	formatLastSynced,
	formatUptime,
	getAppUpdateErrorGuidance,
	getRouterErrorGuidance,
} from "@/lib/formatters";
import { detectPlatform, getKeychainName } from "@/lib/platform";
import { parseRouterError } from "@/lib/tauri-api";
import { ROUTER_ERROR_CODES } from "@/types/router";

const originalUserAgentDescriptor = Object.getOwnPropertyDescriptor(window.navigator, "userAgent");
const originalPlatformDescriptor = Object.getOwnPropertyDescriptor(window.navigator, "platform");

function mockNavigatorPlatform(userAgent: string, platform: string): void {
	Object.defineProperty(window.navigator, "userAgent", {
		configurable: true,
		value: userAgent,
	});
	Object.defineProperty(window.navigator, "platform", {
		configurable: true,
		value: platform,
	});
}

afterEach(() => {
	if (originalUserAgentDescriptor) {
		Object.defineProperty(window.navigator, "userAgent", originalUserAgentDescriptor);
	}
	if (originalPlatformDescriptor) {
		Object.defineProperty(window.navigator, "platform", originalPlatformDescriptor);
	}
});

describe("formatGatewayHost", () => {
	it("extracts host and non-default ports cleanly", () => {
		expect(formatGatewayHost("")).toBe("");
		expect(formatGatewayHost("   ")).toBe("");
		expect(formatGatewayHost("https://192.168.1.1/")).toBe("192.168.1.1");
		expect(formatGatewayHost("http://192.168.1.1:8080/")).toBe("192.168.1.1:8080");
		expect(formatGatewayHost("https://192.168.1.1:443/")).toBe("192.168.1.1");
		expect(formatGatewayHost("192.168.1.1")).toBe("192.168.1.1");
		expect(formatGatewayHost("10.0.0.1:8443/")).toBe("10.0.0.1:8443");
	});

	it("falls back cleanly when URL parsing fails", () => {
		expect(formatGatewayHost("https://bad host///")).toBe("bad host");
	});
});

describe("formatLastSynced", () => {
	const baseNowMs = 1_700_000_000_000;
	const baseNowSec = baseNowMs / 1000;

	it("returns em-dash for invalid or non-positive timestamps", () => {
		expect(formatLastSynced(0, baseNowMs)).toBe("—");
		expect(formatLastSynced(-50, baseNowMs)).toBe("—");
		expect(formatLastSynced(Number.NaN, baseNowMs)).toBe("—");
		expect(formatLastSynced(Number.POSITIVE_INFINITY, baseNowMs)).toBe("—");
	});

	it("formats recent timestamps relative to nowMs", () => {
		expect(formatLastSynced(baseNowSec, baseNowMs)).toBe("Just now");
		expect(formatLastSynced(baseNowSec + 5, baseNowMs)).toBe("Just now");
		expect(formatLastSynced(baseNowSec - 4, baseNowMs)).toBe("Just now");
		expect(formatLastSynced(baseNowSec - 5, baseNowMs)).toBe("5s ago");
		expect(formatLastSynced(baseNowSec - 59, baseNowMs)).toBe("59s ago");
		expect(formatLastSynced(baseNowSec - 60, baseNowMs)).toBe("1m ago");
		expect(formatLastSynced(baseNowSec - 3599, baseNowMs)).toBe("59m ago");
	});

	it("formats timestamps older than 1 hour as HH:MM:SS", () => {
		const olderEpoch = baseNowSec - 3600;
		const formatted = formatLastSynced(olderEpoch, baseNowMs);
		expect(formatted).toMatch(/^\d{2}:\d{2}:\d{2}$/);
	});
});

describe("formatCount", () => {
	it("formats integer counts with thousands separators and guards non-finite values", () => {
		expect(formatCount(0)).toBe("0");
		expect(formatCount(4)).toBe("4");
		expect(formatCount(1_284)).toBe("1,284");
		expect(formatCount(42.9)).toBe("42");
		expect(formatCount(Number.NaN)).toBe("0");
		expect(formatCount(Number.POSITIVE_INFINITY)).toBe("0");
	});
});

describe("formatUptime", () => {
	it("returns em-dash for null, undefined, negative, or non-finite values", () => {
		expect(formatUptime(null)).toBe("—");
		expect(formatUptime(undefined)).toBe("—");
		expect(formatUptime(-1)).toBe("—");
		expect(formatUptime(Number.NaN)).toBe("—");
		expect(formatUptime(Number.POSITIVE_INFINITY)).toBe("—");
	});

	it("formats seconds, minutes, hours, and days cleanly", () => {
		expect(formatUptime(0)).toBe("0s");
		expect(formatUptime(42.9)).toBe("42s");
		expect(formatUptime(60)).toBe("1m");
		expect(formatUptime(3599)).toBe("59m");
		expect(formatUptime(3600)).toBe("1h 0m");
		expect(formatUptime(3665)).toBe("1h 1m");
		expect(formatUptime(86_400)).toBe("1d 0h 0m");
		expect(formatUptime(3 * 86_400 + 4 * 3_600 + 12 * 60 + 55)).toBe("3d 4h 12m");
	});
});

describe("detectPlatform and getKeychainName", () => {
	it("detects Windows, macOS, Linux, and unknown platforms from navigator metadata", () => {
		mockNavigatorPlatform("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36", "Win32");
		expect(detectPlatform()).toBe("windows");
		expect(getKeychainName()).toBe("Windows Credential Manager");

		mockNavigatorPlatform(
			"Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15",
			"MacIntel",
		);
		expect(detectPlatform()).toBe("macos");
		expect(getKeychainName()).toBe("macOS Keychain");

		mockNavigatorPlatform("Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36", "Linux x86_64");
		expect(detectPlatform()).toBe("linux");
		expect(getKeychainName()).toBe("Linux Keyring");

		// Android reports Linux in UA but must not be misclassified as desktop Linux
		mockNavigatorPlatform("Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36", "");
		expect(detectPlatform()).toBe("unknown");
		expect(getKeychainName()).toBe("OS Keychain");
	});

	it("accepts explicit platform overrides", () => {
		expect(getKeychainName("windows")).toBe("Windows Credential Manager");
		expect(getKeychainName("macos")).toBe("macOS Keychain");
		expect(getKeychainName("linux")).toBe("Linux Keyring");
		expect(getKeychainName("unknown")).toBe("OS Keychain");
	});
});

describe("getRouterErrorGuidance", () => {
	it("returns non-empty actionable guidance for every RouterErrorCode", () => {
		expect(ROUTER_ERROR_CODES).toHaveLength(12);

		for (const code of ROUTER_ERROR_CODES) {
			const guidance = getRouterErrorGuidance({ code, message: "" });
			expect(guidance.title.length, `missing title for ${code}`).toBeGreaterThan(0);
			expect(guidance.description.length, `missing description for ${code}`).toBeGreaterThan(0);
		}
	});

	it("returns calm, ISP-agnostic local guidance for unsupportedRouter and unsupportedFeature", () => {
		const routerFallback = getRouterErrorGuidance({ code: "unsupportedRouter", message: "" });
		expect(routerFallback.title).toMatch(/unsupported router/i);
		expect(routerFallback.description).toMatch(/local gateway/i);
		expect(routerFallback.description).not.toMatch(/pldt/i);

		const routerDetail = getRouterErrorGuidance({
			code: "unsupportedRouter",
			message: "Gateway did not match a supported GPON adapter.",
		});
		expect(routerDetail).toEqual({
			title: routerFallback.title,
			description: "Gateway did not match a supported GPON adapter.",
		});

		const featureFallback = getRouterErrorGuidance({ code: "unsupportedFeature", message: "  " });
		expect(featureFallback.title).toMatch(/not supported/i);
		expect(featureFallback.description).toMatch(/router model or ISP firmware/i);
		expect(featureFallback.description).not.toMatch(/pldt/i);

		const featureDetail = getRouterErrorGuidance({
			code: "unsupportedFeature",
			message: "PON optical telemetry is unavailable on this firmware.",
		});
		expect(featureDetail).toEqual({
			title: featureFallback.title,
			description: "PON optical telemetry is unavailable on this firmware.",
		});

		expect(parseRouterError({ code: "unsupportedRouter", message: "Unknown gateway" }).code).toBe(
			"unsupportedRouter",
		);
		expect(
			parseRouterError(JSON.stringify({ code: "unsupportedFeature", message: "DDNS unsupported" }))
				.code,
		).toBe("unsupportedFeature");
	});

	it("uses explicit detail messages for validationError and httpError, with fallbacks when blank", () => {
		expect(
			getRouterErrorGuidance({
				code: "validationError",
				message: "SSID exceeds 32 bytes.",
			}),
		).toEqual({
			title: "Invalid input",
			description: "SSID exceeds 32 bytes.",
		});

		expect(getRouterErrorGuidance({ code: "validationError", message: "   " }).description).toMatch(
			/highlighted fields/i,
		);

		expect(
			getRouterErrorGuidance({
				code: "httpError",
				message: "Connection reset by peer.",
			}),
		).toEqual({
			title: "Router connection error",
			description: "Connection reset by peer.",
		});

		expect(getRouterErrorGuidance({ code: "httpError", message: "" }).description).toMatch(
			/local network connection/i,
		);
	});

	it("adapts keychainError copy to the detected OS keychain name", () => {
		mockNavigatorPlatform("Mozilla/5.0 (Windows NT 10.0; Win64; x64)", "Win32");
		expect(getRouterErrorGuidance({ code: "keychainError", message: "locked" })).toEqual({
			title: "Windows Credential Manager unavailable",
			description:
				"Windows Credential Manager could not complete the request. Enter your password manually to connect.",
		});

		mockNavigatorPlatform("Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0)", "MacIntel");
		expect(getRouterErrorGuidance({ code: "keychainError", message: "denied" })).toEqual({
			title: "macOS Keychain unavailable",
			description:
				"macOS Keychain could not complete the request. Enter your password manually to connect.",
		});

		mockNavigatorPlatform("Mozilla/5.0 (X11; Linux x86_64)", "Linux x86_64");
		expect(getRouterErrorGuidance({ code: "keychainError", message: "missing" })).toEqual({
			title: "Linux Keyring unavailable",
			description:
				"Linux Keyring could not complete the request. Enter your password manually to connect.",
		});
	});
});

describe("getAppUpdateErrorGuidance", () => {
	it("maps updater errors to update-specific headings and strips router display prefixes", () => {
		expect(
			getAppUpdateErrorGuidance({
				code: "httpError",
				message:
					"Router communication error: Unable to complete the application update right now. Try downloading the release manually from GitHub.",
			}),
		).toEqual({
			title: "Update failed",
			description:
				"Unable to complete the application update right now. Try downloading the release manually from GitHub.",
		});

		expect(
			getAppUpdateErrorGuidance({
				code: "unreachable",
				message: "Could not reach router: Timed out while checking GitHub Releases for updates.",
			}),
		).toEqual({
			title: "Update server unreachable",
			description: "Timed out while checking GitHub Releases for updates.",
		});

		expect(
			getAppUpdateErrorGuidance({
				code: "validationError",
				message:
					"Validation error: Update signature verification failed. The download was rejected for your safety.",
			}),
		).toEqual({
			title: "Update verification failed",
			description:
				"Update signature verification failed. The download was rejected for your safety.",
		});

		expect(
			getAppUpdateErrorGuidance({
				code: "unsupportedPrivilege",
				message:
					"This router account does not have permission for that action: Administrator permission was cancelled before installing the update.",
			}),
		).toEqual({
			title: "Update permission required",
			description: "Administrator permission was cancelled before installing the update.",
		});
	});

	it("provides clean fallback copy when updater error details are blank", () => {
		expect(getAppUpdateErrorGuidance({ code: "httpError", message: "  " }).title).toBe(
			"Update failed",
		);
		expect(getAppUpdateErrorGuidance({ code: "unreachable", message: "" }).description).toMatch(
			/GitHub Releases/i,
		);
	});
});

describe("device-display metadata and signal thresholds", () => {
	it("returns consistent quiet neutral metadata for device interfaces and Wi-Fi bands", () => {
		expect(getDeviceInterfaceMeta("wifi_5g")).toMatchObject({
			label: "5G",
			longLabel: "5 GHz Wi-Fi",
			textClass: "text-muted-foreground",
			badgeClass: "border-border bg-muted/75 text-foreground/85",
		});
		expect(getDeviceInterfaceMeta("wifi_24g")).toMatchObject({
			label: "2.4G",
			longLabel: "2.4 GHz Wi-Fi",
			textClass: "text-muted-foreground",
			badgeClass: "border-border bg-muted/50 text-muted-foreground",
		});
		expect(getDeviceInterfaceMeta("lan")).toMatchObject({
			label: "LAN",
			longLabel: "Wired LAN",
			textClass: "text-muted-foreground",
			badgeClass: "border-border bg-transparent text-muted-foreground",
		});

		expect(getWifiBandMeta("2.4G")).toBe(getDeviceInterfaceMeta("wifi_24g"));
		expect(getWifiBandMeta("5G")).toBe(getDeviceInterfaceMeta("wifi_5g"));
	});

	it("classifies RSSI signal strength across Good, Fair, and Weak boundaries", () => {
		expect(formatSignalStrength(null)).toBeNull();
		expect(formatSignalStrength(undefined)).toBeNull();
		expect(formatSignalStrength(Number.NaN)).toBeNull();

		expect(formatSignalStrength(-50)).toEqual({ text: "-50 dBm", label: "Good" });
		expect(formatSignalStrength(-67)).toEqual({ text: "-67 dBm", label: "Good" });
		expect(formatSignalStrength(-67.4)).toEqual({ text: "-67 dBm", label: "Good" });
		expect(formatSignalStrength(-68)).toEqual({ text: "-68 dBm", label: "Fair" });
		expect(formatSignalStrength(-75)).toEqual({ text: "-75 dBm", label: "Fair" });
		expect(formatSignalStrength(-76)).toEqual({ text: "-76 dBm", label: "Weak" });
		expect(formatSignalStrength(-90)).toEqual({ text: "-90 dBm", label: "Weak" });
	});
});
