/**
 * Pure desktop OS detection and platform-specific UI copy helpers.
 */

export type DesktopPlatform = "windows" | "macos" | "linux" | "unknown";

/**
 * Detects the host desktop OS from browser/WebView `navigator` metadata.
 */
export function detectPlatform(): DesktopPlatform {
	if (typeof navigator === "undefined") {
		return "unknown";
	}

	const userAgent = navigator.userAgent.toLowerCase();
	const platform = navigator.platform.toLowerCase();

	if (
		platform.includes("mac") ||
		userAgent.includes("macintosh") ||
		userAgent.includes("mac os") ||
		userAgent.includes("darwin")
	) {
		return "macos";
	}

	if (
		platform.includes("win") ||
		userAgent.includes("windows") ||
		userAgent.includes("win32") ||
		userAgent.includes("win64")
	) {
		return "windows";
	}

	if (
		(platform.includes("linux") || userAgent.includes("linux")) &&
		!userAgent.includes("android")
	) {
		return "linux";
	}

	return "unknown";
}

/**
 * Returns the OS-native credential store name shown in Connect and System views.
 */
export function getKeychainName(platform: DesktopPlatform = detectPlatform()): string {
	switch (platform) {
		case "windows":
			return "Windows Credential Manager";
		case "macos":
			return "macOS Keychain";
		case "linux":
			return "Linux Keyring";
		case "unknown":
			return "OS Keychain";
	}
}

/**
 * Returns the human-readable desktop platform label.
 */
export function getPlatformLabel(platform: DesktopPlatform = detectPlatform()): string {
	switch (platform) {
		case "windows":
			return "Windows";
		case "macos":
			return "macOS";
		case "linux":
			return "Linux";
		case "unknown":
			return "Desktop";
	}
}
