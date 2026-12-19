import { APP_CONFIG } from "@/config/app";
import { getKeychainName } from "@/lib/platform";
import type { RouterErrorCode, RouterErrorPayload } from "@/types/router";

export interface RouterErrorGuidance {
	title: string;
	description: string;
}

const PROTOCOL_PREFIX_PATTERN = /^https?:\/\//i;
const TRAILING_SLASH_PATTERN = /\/+$/;

/**
 * Extracts a clean host (and non-default port if present) from a gateway URL
 * for compact badges and status pills (e.g. `"https://192.168.1.1/"` -> `"192.168.1.1"`).
 */
export function formatGatewayHost(gatewayUrl: string): string {
	const trimmed = gatewayUrl.trim();
	if (trimmed.length === 0) {
		return "";
	}

	const candidate = PROTOCOL_PREFIX_PATTERN.test(trimmed) ? trimmed : `https://${trimmed}`;
	try {
		return new URL(candidate).host;
	} catch {
		return trimmed.replace(PROTOCOL_PREFIX_PATTERN, "").replace(TRAILING_SLASH_PATTERN, "");
	}
}

function padTwoDigits(value: number): string {
	return String(value).padStart(2, "0");
}

function formatClockTime(date: Date): string {
	return `${padTwoDigits(date.getHours())}:${padTwoDigits(date.getMinutes())}:${padTwoDigits(date.getSeconds())}`;
}

/**
 * Formats a Unix epoch timestamp (in seconds) as a concise relative sync time
 * (`"Just now"`, `"12s ago"`, `"2m ago"`) or `HH:MM:SS` once older than an hour.
 */
export function formatLastSynced(epochSeconds: number, nowMs: number = Date.now()): string {
	if (!Number.isFinite(epochSeconds) || epochSeconds <= 0) {
		return "—";
	}

	const diffSeconds = Math.floor((nowMs - epochSeconds * 1000) / 1000);
	if (diffSeconds >= -10 && diffSeconds < 5) {
		return "Just now";
	}
	if (diffSeconds >= 5 && diffSeconds < 60) {
		return `${diffSeconds}s ago`;
	}
	if (diffSeconds >= 60 && diffSeconds < 3_600) {
		return `${Math.floor(diffSeconds / 60)}m ago`;
	}

	return formatClockTime(new Date(epochSeconds * 1000));
}

const COUNT_FORMATTER = new Intl.NumberFormat("en-US");

/**
 * Formats an integer count with locale thousands separators (e.g. `1284` -> `"1,284"`),
 * or `"0"` if non-finite.
 */
export function formatCount(value: number): string {
	if (!Number.isFinite(value)) {
		return "0";
	}
	return COUNT_FORMATTER.format(Math.trunc(value));
}

/**
 * Formats router uptime in seconds as a compact duration (`"3d 4h 12m"`),
 * or `"—"` when unavailable.
 */
export function formatUptime(seconds: number | null | undefined): string {
	if (seconds == null || !Number.isFinite(seconds) || seconds < 0) {
		return "—";
	}

	const total = Math.floor(seconds);
	const days = Math.floor(total / 86_400);
	const hours = Math.floor((total % 86_400) / 3_600);
	const minutes = Math.floor((total % 3_600) / 60);

	if (days > 0) {
		return `${days}d ${hours}h ${minutes}m`;
	}
	if (hours > 0) {
		return `${hours}h ${minutes}m`;
	}
	if (minutes > 0) {
		return `${minutes}m`;
	}

	return `${total}s`;
}

const STATIC_ERROR_GUIDANCE: Readonly<
	Record<
		Exclude<
			RouterErrorCode,
			"validationError" | "httpError" | "keychainError" | "unsupportedRouter" | "unsupportedFeature"
		>,
		RouterErrorGuidance
	>
> = {
	invalidCredentials: {
		title: "Invalid username or password",
		description:
			"Check the router login credentials and try again. Default credentials are printed on the router label.",
	},
	sessionLocked: {
		title: "Another admin session is active",
		description:
			"Close the router web admin panel in your browser or wait a minute for the other session to expire, then try again.",
	},
	unreachable: {
		title: "Router unreachable",
		description:
			"Confirm this device is connected to your router's local network and verify the gateway IP address.",
	},
	invalidGateway: {
		title: "Invalid gateway address",
		description: `Enter a local private IPv4 address such as ${APP_CONFIG.defaults.gatewayUrl}. Public addresses and hostnames are blocked.`,
	},
	sessionExpired: {
		title: "Router session expired",
		description: "The router ended the active session. Reconnect to resume managing your network.",
	},
	unsupportedPrivilege: {
		title: "Insufficient router permissions",
		description:
			"This account does not have permission for that action. Sign in with an administrator account.",
	},
	parseError: {
		title: "Unexpected router response",
		description:
			"The router returned data in an unrecognized format. Refresh or verify that your firmware is supported.",
	},
};

/**
 * Maps a structured `RouterErrorPayload` to crisp, actionable hardware-console copy.
 */
export function getRouterErrorGuidance(error: RouterErrorPayload): RouterErrorGuidance {
	const detail = error.message.trim();

	switch (error.code) {
		case "validationError":
			return {
				title: "Invalid input",
				description:
					detail ||
					"Review the highlighted fields and correct any formatting issues before retrying.",
			};
		case "httpError":
			return {
				title: "Router connection error",
				description:
					detail ||
					"The router did not respond as expected. Check your local network connection and try again.",
			};
		case "unsupportedRouter":
			return {
				title: "Unsupported router or firmware",
				description:
					detail ||
					"This local gateway is not a supported router model or firmware. Verify the gateway IP address and optional Login Portal Path, then try again.",
			};
		case "unsupportedFeature":
			return {
				title: "Not supported on this router",
				description:
					detail ||
					"This feature is not supported on your router model or ISP firmware. Other local controls remain available.",
			};
		case "keychainError": {
			const keychainName = getKeychainName();
			return {
				title: `${keychainName} unavailable`,
				description: `${keychainName} could not complete the request. Enter your password manually to connect.`,
			};
		}
		default:
			return STATIC_ERROR_GUIDANCE[error.code];
	}
}

const ROUTER_ERROR_DISPLAY_PREFIXES = [
	"Router communication error:",
	"Could not reach router:",
	"Validation error:",
	"This router account does not have permission for that action:",
] as const;

function stripRouterErrorPrefix(message: string): string {
	let cleaned = message.trim();
	for (const prefix of ROUTER_ERROR_DISPLAY_PREFIXES) {
		if (cleaned.startsWith(prefix)) {
			cleaned = cleaned.slice(prefix.length).trim();
			break;
		}
	}
	return cleaned;
}

/**
 * Maps a structured IPC error raised by app-update checks/installs to update-specific
 * copy (never displaying misleading "Router connection error" headings).
 */
export function getAppUpdateErrorGuidance(error: RouterErrorPayload): RouterErrorGuidance {
	const detail = stripRouterErrorPrefix(error.message);

	switch (error.code) {
		case "unreachable":
			return {
				title: "Update server unreachable",
				description:
					detail ||
					"Could not reach GitHub Releases. Check your internet connection and try again.",
			};
		case "validationError":
			return {
				title: "Update verification failed",
				description:
					detail ||
					"The update package could not be verified. Try downloading the release manually from GitHub.",
			};
		case "unsupportedPrivilege":
			return {
				title: "Update permission required",
				description:
					detail || "Administrator permission was cancelled before installing the update.",
			};
		default:
			return {
				title: "Update failed",
				description:
					detail ||
					"Unable to complete the application update right now. Try downloading the release manually from GitHub.",
			};
	}
}
