import {
	clampUtf8Bytes,
	MAX_PORT_FORWARDING_NAME_BYTES,
	stripControlChars,
	validatePortForwardingLanIp,
	validatePortForwardingName,
	validatePortForwardingPayload,
	validatePortRange,
	validateRemoteHostBounds,
} from "@/lib/validators";
import type {
	NetworkTelemetry,
	PortForwardingPayload,
	PortForwardingProtocol,
	PortForwardingRule,
} from "@/types/router";

export type PortForwardingProtocolFilter = "all" | PortForwardingProtocol;

export interface PortForwardingProtocolOption {
	readonly value: PortForwardingProtocol;
	readonly label: string;
}

export const PORT_FORWARDING_PROTOCOL_OPTIONS: readonly PortForwardingProtocolOption[] = [
	{ value: "tcp", label: "TCP" },
	{ value: "udp", label: "UDP" },
	{ value: "both", label: "TCP & UDP" },
] as const;

export const PORT_FORWARDING_FILTER_OPTIONS: readonly {
	readonly value: PortForwardingProtocolFilter;
	readonly label: string;
}[] = [
	{ value: "all", label: "All" },
	{ value: "tcp", label: "TCP" },
	{ value: "udp", label: "UDP" },
	{ value: "both", label: "TCP & UDP" },
] as const;

const IPV4_STRICT_PATTERN = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;
const PORT_DIGITS_PATTERN = /^\d+$/;

/**
 * Returns `true` when `ip` is a valid IPv4 address within the RFC 6598
 * Carrier-Grade NAT (CGNAT) shared address block `100.64.0.0/10`
 * (`100.64.0.0` – `100.127.255.255`).
 */
export function isCgnatIpv4(ip: string | null | undefined): boolean {
	if (!ip) {
		return false;
	}
	const match = IPV4_STRICT_PATTERN.exec(ip.trim());
	if (!match) {
		return false;
	}

	const a = Number(match[1]);
	const b = Number(match[2]);
	const c = Number(match[3]);
	const d = Number(match[4]);

	if (a > 255 || b > 255 || c > 255 || d > 255) {
		return false;
	}

	return a === 100 && b >= 64 && b <= 127;
}

export interface CgnatWanMatch {
	readonly wanName: string;
	readonly ipAddress: string;
}

/**
 * Inspects router WAN telemetry and returns the first active (or configured) WAN
 * uplink whose IPv4 address falls inside CGNAT (`100.64.0.0/10`), or `null`.
 */
export function findActiveCgnatWan(telemetry: NetworkTelemetry | null): CgnatWanMatch | null {
	if (!telemetry || telemetry.wanConnections.length === 0) {
		return null;
	}

	const connectedMatch = telemetry.wanConnections.find(
		(conn) => conn.status.trim().toLowerCase() === "connected" && isCgnatIpv4(conn.ipAddress),
	);
	if (connectedMatch?.ipAddress) {
		return {
			wanName: connectedMatch.name.trim() || "WAN",
			ipAddress: connectedMatch.ipAddress.trim(),
		};
	}

	const fallbackMatch = telemetry.wanConnections.find((conn) => isCgnatIpv4(conn.ipAddress));
	if (fallbackMatch?.ipAddress) {
		return {
			wanName: fallbackMatch.name.trim() || "WAN",
			ipAddress: fallbackMatch.ipAddress.trim(),
		};
	}

	return null;
}

/**
 * Returns `true` if two transport protocols overlap (`both` conflicts with any protocol).
 */
export function protocolsConflict(a: PortForwardingProtocol, b: PortForwardingProtocol): boolean {
	return a === "both" || b === "both" || a === b;
}

/**
 * Detects an existing port forwarding rule whose external port range and protocol
 * overlap `payload`, ignoring the rule currently being edited (`payload.id === rule.id`).
 */
export function findPortForwardingConflict(
	payload: Pick<PortForwardingPayload, "id" | "protocol" | "externalPortStart" | "externalPortEnd">,
	existingRules: readonly PortForwardingRule[],
): PortForwardingRule | null {
	for (const rule of existingRules) {
		if (payload.id !== null && rule.id === payload.id) {
			continue;
		}
		if (!protocolsConflict(payload.protocol, rule.protocol)) {
			continue;
		}
		if (
			payload.externalPortStart <= rule.externalPortEnd &&
			rule.externalPortStart <= payload.externalPortEnd
		) {
			return rule;
		}
	}
	return null;
}

/**
 * Formats a port or port range (`55555` for a single port, `8000–8010` for a range).
 */
export function formatPortRange(start: number, end: number): string {
	return start === end ? String(start) : `${start}–${end}`;
}

/**
 * Formats a normalized protocol token for display (`TCP`, `UDP`, `TCP & UDP`).
 */
export function formatPortForwardingProtocol(protocol: PortForwardingProtocol): string {
	switch (protocol) {
		case "tcp":
			return "TCP";
		case "udp":
			return "UDP";
		case "both":
			return "TCP & UDP";
	}
}

/**
 * Filters port forwarding rules by protocol filter and free-text query across name,
 * LAN IP, port ranges, protocol label, and locally matched device names.
 */
export function filterPortForwardingRules(
	rules: readonly PortForwardingRule[],
	protocolFilter: PortForwardingProtocolFilter,
	query: string,
	deviceLabelByIp: ReadonlyMap<string, string>,
): PortForwardingRule[] {
	const q = query.trim().toLowerCase();
	return rules.filter((rule) => {
		if (protocolFilter !== "all" && rule.protocol !== protocolFilter) {
			return false;
		}
		if (!q) {
			return true;
		}
		const matchedLabel = deviceLabelByIp.get(rule.internalClient.trim());
		return (
			rule.name.toLowerCase().includes(q) ||
			rule.internalClient.toLowerCase().includes(q) ||
			formatPortRange(rule.externalPortStart, rule.externalPortEnd).includes(q) ||
			formatPortRange(rule.internalPortStart, rule.internalPortEnd).includes(q) ||
			formatPortForwardingProtocol(rule.protocol).toLowerCase().includes(q) ||
			(matchedLabel !== undefined && matchedLabel.toLowerCase().includes(q))
		);
	});
}

/**
 * Formats an optional remote host IPv4 restriction, or returns `null` when unrestricted (`0.0.0.0`).
 */
export function formatRemoteHostRange(start: string, end: string): string | null {
	const s = start.trim();
	const e = end.trim();
	const isStartAny = s.length === 0 || s === "0.0.0.0";
	const isEndAny = e.length === 0 || e === "0.0.0.0";
	if (isStartAny && isEndAny) {
		return null;
	}
	if (s === e || isEndAny) {
		return s;
	}
	if (isStartAny) {
		return e;
	}
	return `${s}–${e}`;
}

/**
 * Converts a `PortForwardingRule` into a mutable `PortForwardingPayload` with optional overrides.
 */
export function toPortForwardingPayload(
	rule: PortForwardingRule,
	overrides: Partial<PortForwardingPayload> = {},
): PortForwardingPayload {
	return {
		id: rule.id,
		name: rule.name,
		enabled: rule.enabled,
		protocol: rule.protocol,
		internalClient: rule.internalClient,
		externalPortStart: rule.externalPortStart,
		externalPortEnd: rule.externalPortEnd,
		internalPortStart: rule.internalPortStart,
		internalPortEnd: rule.internalPortEnd,
		remoteHostStart: rule.remoteHostStart,
		remoteHostEnd: rule.remoteHostEnd,
		...overrides,
	};
}

/**
 * Structural equality helper used by memoized `PortForwardingRow` to avoid unnecessary re-renders.
 */
export function arePortForwardingRulesEqual(a: PortForwardingRule, b: PortForwardingRule): boolean {
	return (
		a.id === b.id &&
		a.name === b.name &&
		a.enabled === b.enabled &&
		a.protocol === b.protocol &&
		a.internalClient === b.internalClient &&
		a.externalPortStart === b.externalPortStart &&
		a.externalPortEnd === b.externalPortEnd &&
		a.internalPortStart === b.internalPortStart &&
		a.internalPortEnd === b.internalPortEnd &&
		a.remoteHostStart === b.remoteHostStart &&
		a.remoteHostEnd === b.remoteHostEnd &&
		a.allInterface === b.allInterface &&
		a.interfaceId === b.interfaceId
	);
}

export interface PortForwardingFormDraft {
	id: string | null;
	name: string;
	protocol: PortForwardingProtocol;
	internalClient: string;
	externalPortStart: string;
	externalPortEnd: string;
	internalPortStart: string;
	internalPortEnd: string;
	remoteHostStart: string;
	remoteHostEnd: string;
	enabled: boolean;
}

export interface PortForwardingFormErrors {
	name?: string;
	internalClient?: string;
	externalPorts?: string;
	internalPorts?: string;
	remoteHost?: string;
}

export function createInitialPortForwardingDraft(
	rule: PortForwardingRule | null,
): PortForwardingFormDraft {
	if (!rule) {
		return {
			id: null,
			name: "",
			protocol: "both",
			internalClient: "",
			externalPortStart: "",
			externalPortEnd: "",
			internalPortStart: "",
			internalPortEnd: "",
			remoteHostStart: "",
			remoteHostEnd: "",
			enabled: true,
		};
	}

	const hasRemoteRestriction =
		formatRemoteHostRange(rule.remoteHostStart, rule.remoteHostEnd) !== null;

	return {
		id: rule.id,
		name: clampUtf8Bytes(stripControlChars(rule.name), MAX_PORT_FORWARDING_NAME_BYTES),
		protocol: rule.protocol,
		internalClient: rule.internalClient,
		externalPortStart: String(rule.externalPortStart),
		externalPortEnd:
			rule.externalPortEnd !== rule.externalPortStart ? String(rule.externalPortEnd) : "",
		internalPortStart: String(rule.internalPortStart),
		internalPortEnd:
			rule.internalPortEnd !== rule.internalPortStart ? String(rule.internalPortEnd) : "",
		remoteHostStart: hasRemoteRestriction ? rule.remoteHostStart : "",
		remoteHostEnd: hasRemoteRestriction ? rule.remoteHostEnd : "",
		enabled: rule.enabled,
	};
}

export function parsePortInput(raw: string): number {
	const trimmed = raw.trim();
	if (!PORT_DIGITS_PATTERN.test(trimmed)) {
		return Number.NaN;
	}
	return Number(trimmed);
}

/**
 * Validates all fields of a `PortForwardingFormDraft` and produces a normalized
 * `PortForwardingPayload` or field-keyed inline errors.
 */
export function validatePortForwardingDraft(
	draft: PortForwardingFormDraft,
):
	| { valid: true; payload: PortForwardingPayload }
	| { valid: false; errors: PortForwardingFormErrors } {
	const errors: PortForwardingFormErrors = {};

	const nameCheck = validatePortForwardingName(draft.name);
	if (!nameCheck.valid) {
		errors.name = nameCheck.error;
	}

	const ipCheck = validatePortForwardingLanIp(draft.internalClient);
	if (!ipCheck.valid) {
		errors.internalClient = ipCheck.error;
	}

	const extStart = parsePortInput(draft.externalPortStart);
	const extEnd =
		draft.externalPortEnd.trim().length > 0 ? parsePortInput(draft.externalPortEnd) : extStart;
	const extCheck = validatePortRange(extStart, extEnd, "External");
	if (!extCheck.valid) {
		errors.externalPorts = extCheck.error;
	}

	const intStart = parsePortInput(draft.internalPortStart);
	const intEnd =
		draft.internalPortEnd.trim().length > 0 ? parsePortInput(draft.internalPortEnd) : intStart;
	const intCheck = validatePortRange(intStart, intEnd, "Internal");
	if (!intCheck.valid) {
		errors.internalPorts = intCheck.error;
	}

	const remoteCheck = validateRemoteHostBounds(draft.remoteHostStart, draft.remoteHostEnd);
	if (!remoteCheck.valid) {
		errors.remoteHost = remoteCheck.error;
	}

	if (
		errors.name ||
		errors.internalClient ||
		errors.externalPorts ||
		errors.internalPorts ||
		errors.remoteHost ||
		!nameCheck.valid ||
		!ipCheck.valid ||
		!extCheck.valid ||
		!intCheck.valid ||
		!remoteCheck.valid
	) {
		return { valid: false, errors };
	}

	const fullCheck = validatePortForwardingPayload({
		id: draft.id,
		name: nameCheck.value,
		enabled: draft.enabled,
		protocol: draft.protocol,
		internalClient: ipCheck.value,
		externalPortStart: extCheck.value.start,
		externalPortEnd: extCheck.value.end,
		internalPortStart: intCheck.value.start,
		internalPortEnd: intCheck.value.end,
		remoteHostStart: remoteCheck.value.start,
		remoteHostEnd: remoteCheck.value.end,
	});

	if (!fullCheck.valid) {
		return { valid: false, errors: { name: fullCheck.error } };
	}

	return { valid: true, payload: fullCheck.value };
}
