import { describe, expect, it } from "vitest";

import { APP_CONFIG, PROJECT_LINK_URLS } from "@/config/app";
import { formatGatewayHost } from "@/lib/formatters";
import { validateGatewayUrl, validateUsername } from "@/lib/validators";

describe("APP_CONFIG", () => {
	it("preserves trademark-safe brand identity and compatibility disclaimer", () => {
		expect(APP_CONFIG.name).toBe("ZedDeck");
		expect(APP_CONFIG.identifier).toBe("com.zeddeck.desktop");
		expect(APP_CONFIG.name).not.toMatch(/zte|pldt/i);
		expect(APP_CONFIG.slug).not.toMatch(/zte|pldt/i);
		expect(APP_CONFIG.identifier).not.toMatch(/zte|pldt/i);

		expect(APP_CONFIG.compatibility.disclaimer).toContain(APP_CONFIG.compatibility.defaultModel);
		expect(APP_CONFIG.compatibility.disclaimer).toContain(
			"Not affiliated with ZTE Corporation or PLDT",
		);
	});

	it("defines valid RFC1918 default connection credentials and consistent host", () => {
		const gatewayCheck = validateGatewayUrl(APP_CONFIG.defaults.gatewayUrl);
		expect(gatewayCheck.valid).toBe(true);
		expect(formatGatewayHost(APP_CONFIG.defaults.gatewayUrl)).toBe(APP_CONFIG.defaults.gatewayHost);

		const usernameCheck = validateUsername(APP_CONFIG.defaults.username);
		expect(usernameCheck.valid).toBe(true);
	});

	it("keeps desktop polling interval seconds and milliseconds synchronized", () => {
		expect(APP_CONFIG.desktop.autoRefreshSeconds).toBeGreaterThan(0);
		expect(APP_CONFIG.desktop.autoRefreshIntervalMs).toBe(
			APP_CONFIG.desktop.autoRefreshSeconds * 1000,
		);
	});

	it("maps allowlisted HTTPS project links consistently", () => {
		expect(PROJECT_LINK_URLS).toEqual({
			github: APP_CONFIG.links.github.url,
			support: APP_CONFIG.links.support.url,
		});
		expect(PROJECT_LINK_URLS.github).toMatch(/^https:\/\/github\.com\//);
		expect(PROJECT_LINK_URLS.support).toMatch(/^https:\/\/buymeacoffee\.com\//);
		expect(APP_CONFIG.links.github.label).toBe("Open Source");
		expect(APP_CONFIG.links.github.inlineLabel).toBe("Open source on GitHub");
		expect(APP_CONFIG.links.support.label).toBe("Buy me a coffee");
	});
});
