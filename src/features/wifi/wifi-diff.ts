import { validateSsid, validateWifiUpdate, validateWpaPassphrase } from "@/lib/validators";
import type { WifiNetwork, WifiUpdatePayload } from "@/types/router";

export interface WifiDraft {
	ssid: string;
	password: string;
	enabled: boolean;
	hidden: boolean;
}

export interface WifiChangeItem {
	field: string;
	before: string;
	after: string;
}

export interface WifiDraftEvaluation {
	draft: WifiDraft;
	isDirty: boolean;
	changes: WifiChangeItem[];
	ssidBytes: number;
	ssidError: string | null;
	passwordError: string | null;
	validatedPayload: WifiUpdatePayload | null;
	validationError: string | null;
}

export interface PartitionedWifiNetworks {
	primary: WifiNetwork[];
	additional: WifiNetwork[];
	sharedPrimarySsid: string | null;
}

const utf8Encoder = new TextEncoder();
const AP_INDEX_PATTERN = /(?:^|\.)AP(\d+)$/i;

export function getUtf8ByteLength(value: string): number {
	return utf8Encoder.encode(value).byteLength;
}

export function parseWifiApIndex(networkId: string): number | null {
	const match = AP_INDEX_PATTERN.exec(networkId.trim());
	if (!match) {
		return null;
	}
	const parsed = Number(match[1]);
	return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

export function draftFromNetwork(network: WifiNetwork): WifiDraft {
	return {
		ssid: network.ssid,
		password: network.password ?? "",
		enabled: network.enabled,
		hidden: network.hidden,
	};
}

export function computeWifiChanges(network: WifiNetwork, draft: WifiDraft): WifiChangeItem[] {
	const changes: WifiChangeItem[] = [];

	const beforeSsid = network.ssid.trim();
	const afterSsid = draft.ssid.trim();
	if (beforeSsid !== afterSsid) {
		changes.push({ field: "SSID Name", before: beforeSsid || "—", after: afterSsid || "—" });
	}

	if ((network.password ?? "") !== draft.password) {
		const count = draft.password.length;
		changes.push({
			field: "Password",
			before: "Hidden",
			after: `Updated (${count} ${count === 1 ? "char" : "chars"})`,
		});
	}

	if (network.enabled !== draft.enabled) {
		changes.push({
			field: "Network Status",
			before: network.enabled ? "On" : "Off",
			after: draft.enabled ? "On" : "Off",
		});
	}

	if (network.hidden !== draft.hidden) {
		changes.push({
			field: "SSID Visibility",
			before: network.hidden ? "Hidden" : "Broadcast",
			after: draft.hidden ? "Hidden" : "Broadcast",
		});
	}

	return changes;
}

export function hasWifiChanges(network: WifiNetwork, draft: WifiDraft): boolean {
	return (
		network.ssid.trim() !== draft.ssid.trim() ||
		(network.password ?? "") !== draft.password ||
		network.enabled !== draft.enabled ||
		network.hidden !== draft.hidden
	);
}

export function updateWifiOverrides<K extends keyof WifiDraft>(
	prev: Partial<WifiDraft>,
	network: WifiNetwork,
	key: K,
	value: WifiDraft[K],
): Partial<WifiDraft> {
	if (value === draftFromNetwork(network)[key]) {
		if (!(key in prev)) {
			return prev;
		}
		const next = { ...prev };
		delete next[key];
		return next;
	}
	return { ...prev, [key]: value };
}

export function evaluateWifiDraft(
	network: WifiNetwork,
	overrides: Partial<WifiDraft>,
): WifiDraftEvaluation {
	const base = draftFromNetwork(network);
	const draft: WifiDraft = {
		ssid: overrides.ssid ?? base.ssid,
		password: overrides.password ?? base.password,
		enabled: overrides.enabled ?? base.enabled,
		hidden: overrides.hidden ?? base.hidden,
	};

	const isDirty = hasWifiChanges(network, draft);
	const changes = isDirty ? computeWifiChanges(network, draft) : [];
	const ssidBytes = getUtf8ByteLength(draft.ssid.trim());

	const ssidResult = validateSsid(draft.ssid);
	const passwordResult = validateWpaPassphrase(draft.password);
	const updateResult = validateWifiUpdate({ id: network.id, ...draft });

	return {
		draft,
		isDirty,
		changes,
		ssidBytes,
		ssidError:
			(overrides.ssid !== undefined || isDirty) && !ssidResult.valid ? ssidResult.error : null,
		passwordError:
			(overrides.password !== undefined || isDirty) && !passwordResult.valid
				? passwordResult.error
				: null,
		validatedPayload: updateResult.valid ? updateResult.value : null,
		validationError: updateResult.valid ? null : updateResult.error,
	};
}

function findPrimarySlotForBand(
	networks: readonly WifiNetwork[],
	band: WifiNetwork["band"],
): WifiNetwork | undefined {
	const preferredId = band === "2.4G" ? "DEV.WIFI.AP1" : "DEV.WIFI.AP5";
	const preferredAlias = band === "2.4G" ? "SSID1" : "SSID5";
	const bandNetworks = networks.filter((network) => network.band === band);

	return (
		bandNetworks.find((network) => network.id === preferredId) ??
		bandNetworks.find((network) => network.alias?.toUpperCase() === preferredAlias) ??
		bandNetworks.find((network) => network.enabled) ??
		bandNetworks[0]
	);
}

export function partitionWifiNetworks(networks: readonly WifiNetwork[]): PartitionedWifiNetworks {
	const primary24g = findPrimarySlotForBand(networks, "2.4G");
	const primary5g = findPrimarySlotForBand(networks, "5G");

	const primary: WifiNetwork[] = [];
	const primaryIds = new Set<string>();

	for (const candidate of [primary24g, primary5g]) {
		if (candidate && !primaryIds.has(candidate.id)) {
			primary.push(candidate);
			primaryIds.add(candidate.id);
		}
	}

	const additional: WifiNetwork[] = [];
	for (const network of networks) {
		if (primaryIds.has(network.id)) {
			continue;
		}
		if (network.enabled) {
			primary.push(network);
			primaryIds.add(network.id);
		} else {
			additional.push(network);
		}
	}

	const ssid24g = primary24g?.enabled ? primary24g.ssid.trim() : "";
	const ssid5g = primary5g?.enabled ? primary5g.ssid.trim() : "";
	const sharedPrimarySsid = ssid24g.length > 0 && ssid24g === ssid5g ? ssid24g : null;

	return { primary, additional, sharedPrimarySsid };
}
