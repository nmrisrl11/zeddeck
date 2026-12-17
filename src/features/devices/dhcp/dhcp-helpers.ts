import { getDeviceLabel, normalizeMac } from "@/lib/device-labels";
import { formatCount } from "@/lib/formatters";
import {
	clampUtf8Bytes,
	formatMacAddressInput,
	MAX_RULE_NAME_BYTES,
	stripControlChars,
	validateDhcpStaticLeasePayload,
	validateMacAddress,
	validatePortForwardingLanIp,
	validateRuleName,
} from "@/lib/validators";
import type { DhcpStaticLease, DhcpStaticLeasePayload } from "@/types/router";

export interface DhcpLeasePrefill {
	readonly name: string;
	readonly macAddress: string;
	readonly ipAddress: string;
}

export interface DhcpLeaseConflict {
	readonly kind: "mac" | "ip";
	readonly lease: DhcpStaticLease;
}

export interface DhcpLeaseFormDraft {
	id: string | null;
	name: string;
	macAddress: string;
	ipAddress: string;
}

export interface DhcpLeaseFormErrors {
	name?: string;
	macAddress?: string;
	ipAddress?: string;
}

export function formatLeaseCount(count: number): string {
	return count === 1 ? "1 reservation" : `${formatCount(count)} reservations`;
}

export function areDhcpLeasesEqual(a: DhcpStaticLease, b: DhcpStaticLease): boolean {
	return (
		a.id === b.id &&
		a.name === b.name &&
		a.macAddress === b.macAddress &&
		a.ipAddress === b.ipAddress
	);
}

/**
 * Detects duplicate MAC address or duplicate IPv4 address against existing static leases,
 * skipping the lease currently being edited (`payload.id === lease.id`).
 */
export function findDhcpLeaseConflict(
	payload: Pick<DhcpStaticLeasePayload, "id" | "macAddress" | "ipAddress">,
	existingLeases: readonly DhcpStaticLease[],
): DhcpLeaseConflict | null {
	const normalizedMac = normalizeMac(payload.macAddress);
	const trimmedIp = payload.ipAddress.trim();

	for (const lease of existingLeases) {
		if (payload.id !== null && lease.id === payload.id) {
			continue;
		}
		if (normalizedMac.length > 0 && normalizeMac(lease.macAddress) === normalizedMac) {
			return { kind: "mac", lease };
		}
		if (trimmedIp.length > 0 && lease.ipAddress.trim() === trimmedIp) {
			return { kind: "ip", lease };
		}
	}

	return null;
}

/**
 * Filters DHCP static leases by name, MAC address, IPv4 address, or local device nickname.
 */
export function filterDhcpStaticLeases(
	leases: readonly DhcpStaticLease[],
	query: string,
	labels: Record<string, string>,
): DhcpStaticLease[] {
	const q = query.trim().toLowerCase();
	if (!q) {
		return [...leases];
	}
	return leases.filter((lease) => {
		const nickname = getDeviceLabel(labels, lease.macAddress);
		return (
			lease.name.toLowerCase().includes(q) ||
			lease.macAddress.toLowerCase().includes(q) ||
			lease.ipAddress.toLowerCase().includes(q) ||
			(nickname !== undefined && nickname.toLowerCase().includes(q))
		);
	});
}

export function createInitialDhcpLeaseDraft(
	lease: DhcpStaticLease | null,
	prefill?: DhcpLeasePrefill | null,
): DhcpLeaseFormDraft {
	if (lease) {
		return {
			id: lease.id,
			name: clampUtf8Bytes(stripControlChars(lease.name), MAX_RULE_NAME_BYTES),
			macAddress: formatMacAddressInput(lease.macAddress),
			ipAddress: lease.ipAddress.trim(),
		};
	}

	if (prefill) {
		return {
			id: null,
			name: clampUtf8Bytes(stripControlChars(prefill.name), MAX_RULE_NAME_BYTES),
			macAddress: formatMacAddressInput(prefill.macAddress),
			ipAddress: prefill.ipAddress.trim(),
		};
	}

	return {
		id: null,
		name: "",
		macAddress: "",
		ipAddress: "",
	};
}

export function validateDhcpLeaseDraft(
	draft: DhcpLeaseFormDraft,
):
	| { valid: true; payload: DhcpStaticLeasePayload }
	| { valid: false; errors: DhcpLeaseFormErrors } {
	const errors: DhcpLeaseFormErrors = {};

	const nameCheck = validateRuleName(draft.name);
	if (!nameCheck.valid) {
		errors.name = nameCheck.error;
	}

	const macCheck = validateMacAddress(draft.macAddress);
	if (!macCheck.valid) {
		errors.macAddress = macCheck.error;
	}

	const ipCheck = validatePortForwardingLanIp(draft.ipAddress);
	if (!ipCheck.valid) {
		errors.ipAddress = ipCheck.error;
	}

	if (
		errors.name ||
		errors.macAddress ||
		errors.ipAddress ||
		!nameCheck.valid ||
		!macCheck.valid ||
		!ipCheck.valid
	) {
		return { valid: false, errors };
	}

	const fullCheck = validateDhcpStaticLeasePayload({
		id: draft.id,
		name: nameCheck.value,
		macAddress: macCheck.value,
		ipAddress: ipCheck.value,
	});
	if (!fullCheck.valid) {
		return { valid: false, errors: { name: fullCheck.error } };
	}

	return { valid: true, payload: fullCheck.value };
}
