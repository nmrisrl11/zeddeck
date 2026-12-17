import { describe, expect, it } from "vitest";

import {
	arePortForwardingRulesEqual,
	createInitialPortForwardingDraft,
	filterPortForwardingRules,
	findActiveCgnatWan,
	findPortForwardingConflict,
	formatPortForwardingProtocol,
	formatPortRange,
	formatRemoteHostRange,
	isCgnatIpv4,
	protocolsConflict,
	toPortForwardingPayload,
	validatePortForwardingDraft,
} from "@/features/parental/port-forwarding/port-forwarding-helpers";
import type { NetworkTelemetry, PortForwardingRule } from "@/types/router";

function makeRule(overrides: Partial<PortForwardingRule> = {}): PortForwardingRule {
	return {
		id: "IGD.FWPM1",
		name: "Home Server",
		enabled: true,
		protocol: "tcp",
		internalClient: "192.168.1.50",
		externalPortStart: 8080,
		externalPortEnd: 8080,
		internalPortStart: 80,
		internalPortEnd: 80,
		remoteHostStart: "0.0.0.0",
		remoteHostEnd: "0.0.0.0",
		allInterface: true,
		interfaceId: null,
		...overrides,
	};
}

describe("port-forwarding-helpers", () => {
	it("detects RFC 6598 CGNAT IPv4 addresses (100.64.0.0/10) accurately", () => {
		expect(isCgnatIpv4("100.64.0.0")).toBe(true);
		expect(isCgnatIpv4("100.64.0.1")).toBe(true);
		expect(isCgnatIpv4(" 100.100.25.4 ")).toBe(true);
		expect(isCgnatIpv4("100.127.255.255")).toBe(true);

		expect(isCgnatIpv4("100.63.255.255")).toBe(false);
		expect(isCgnatIpv4("100.128.0.0")).toBe(false);
		expect(isCgnatIpv4("192.168.1.1")).toBe(false);
		expect(isCgnatIpv4("203.0.113.10")).toBe(false);
		expect(isCgnatIpv4("100.64.0.256")).toBe(false);
		expect(isCgnatIpv4("")).toBe(false);
		expect(isCgnatIpv4(null)).toBe(false);
		expect(isCgnatIpv4(undefined)).toBe(false);
	});

	it("identifies active CGNAT WAN connections from telemetry", () => {
		const cgnatTelemetry: NetworkTelemetry = {
			wanConnections: [
				{
					id: "WAN1",
					name: "INTERNET",
					status: "Connected",
					ipAddress: "100.68.12.34",
					ipv6Address: null,
					gateway: "100.68.0.1",
					dnsServers: ["1.1.1.1"],
					uptimeSeconds: 3600,
					connectionType: "IPoE",
				},
			],
			lanPorts: [],
		};
		expect(findActiveCgnatWan(cgnatTelemetry)).toEqual({
			wanName: "INTERNET",
			ipAddress: "100.68.12.34",
		});

		const publicTelemetry: NetworkTelemetry = {
			wanConnections: [
				{
					...cgnatTelemetry.wanConnections[0],
					ipAddress: "203.0.113.42",
				},
			],
			lanPorts: [],
		};
		expect(findActiveCgnatWan(publicTelemetry)).toBeNull();
		expect(findActiveCgnatWan(null)).toBeNull();
	});

	it("detects overlapping external port ranges and protocol conflicts while skipping the edited rule", () => {
		expect(protocolsConflict("tcp", "tcp")).toBe(true);
		expect(protocolsConflict("udp", "udp")).toBe(true);
		expect(protocolsConflict("tcp", "udp")).toBe(false);
		expect(protocolsConflict("both", "tcp")).toBe(true);
		expect(protocolsConflict("udp", "both")).toBe(true);
		expect(protocolsConflict("both", "both")).toBe(true);

		const existing = [
			makeRule({
				id: "r1",
				name: "Web Range",
				protocol: "tcp",
				externalPortStart: 8000,
				externalPortEnd: 8010,
			}),
			makeRule({
				id: "r2",
				name: "Game UDP",
				protocol: "udp",
				externalPortStart: 27015,
				externalPortEnd: 27030,
			}),
		];

		// Same TCP range overlaps
		expect(
			findPortForwardingConflict(
				{ id: null, protocol: "tcp", externalPortStart: 8010, externalPortEnd: 8020 },
				existing,
			)?.id,
		).toBe("r1");

		// "both" conflicts with existing TCP or UDP rules
		expect(
			findPortForwardingConflict(
				{ id: null, protocol: "both", externalPortStart: 8005, externalPortEnd: 8005 },
				existing,
			)?.id,
		).toBe("r1");
		expect(
			findPortForwardingConflict(
				{ id: null, protocol: "both", externalPortStart: 27020, externalPortEnd: 27025 },
				existing,
			)?.id,
		).toBe("r2");

		// UDP on TCP-only ports does NOT conflict
		expect(
			findPortForwardingConflict(
				{ id: null, protocol: "udp", externalPortStart: 8000, externalPortEnd: 8010 },
				existing,
			),
		).toBeNull();

		// Editing r1 skips r1 itself
		expect(
			findPortForwardingConflict(
				{ id: "r1", protocol: "tcp", externalPortStart: 8000, externalPortEnd: 8010 },
				existing,
			),
		).toBeNull();
	});

	it("formats port ranges, protocol labels, remote host ranges, and payloads cleanly", () => {
		expect(formatPortRange(55555, 55555)).toBe("55555");
		expect(formatPortRange(8000, 8010)).toBe("8000–8010");

		expect(formatPortForwardingProtocol("tcp")).toBe("TCP");
		expect(formatPortForwardingProtocol("udp")).toBe("UDP");
		expect(formatPortForwardingProtocol("both")).toBe("TCP & UDP");

		expect(formatRemoteHostRange("0.0.0.0", "0.0.0.0")).toBeNull();
		expect(formatRemoteHostRange("", "")).toBeNull();
		expect(formatRemoteHostRange("203.0.113.5", "203.0.113.5")).toBe("203.0.113.5");
		expect(formatRemoteHostRange("203.0.113.1", "203.0.113.50")).toBe("203.0.113.1–203.0.113.50");

		const rule = makeRule();
		expect(toPortForwardingPayload(rule, { enabled: false })).toEqual({
			id: rule.id,
			name: rule.name,
			enabled: false,
			protocol: rule.protocol,
			internalClient: rule.internalClient,
			externalPortStart: rule.externalPortStart,
			externalPortEnd: rule.externalPortEnd,
			internalPortStart: rule.internalPortStart,
			internalPortEnd: rule.internalPortEnd,
			remoteHostStart: rule.remoteHostStart,
			remoteHostEnd: rule.remoteHostEnd,
		});

		expect(arePortForwardingRulesEqual(rule, { ...rule })).toBe(true);
		expect(arePortForwardingRulesEqual(rule, { ...rule, enabled: false })).toBe(false);
		expect(arePortForwardingRulesEqual(rule, { ...rule, externalPortEnd: 8081 })).toBe(false);
	});

	it("filters rules by protocol and search query across name, IP, ports, and matched device", () => {
		const rules = [
			makeRule({
				id: "r1",
				name: "SSH",
				protocol: "tcp",
				internalClient: "192.168.1.50",
				externalPortStart: 2222,
				externalPortEnd: 2222,
			}),
			makeRule({
				id: "r2",
				name: "WireGuard",
				protocol: "udp",
				internalClient: "192.168.1.60",
				externalPortStart: 51820,
				externalPortEnd: 51820,
			}),
			makeRule({
				id: "r3",
				name: "Minecraft",
				protocol: "both",
				internalClient: "192.168.1.70",
				externalPortStart: 25565,
				externalPortEnd: 25565,
			}),
		];
		const labelsByIp = new Map([["192.168.1.50", "Homelab NAS"]]);

		expect(filterPortForwardingRules(rules, "udp", "", labelsByIp).map((r) => r.id)).toEqual([
			"r2",
		]);
		expect(filterPortForwardingRules(rules, "all", "homelab", labelsByIp).map((r) => r.id)).toEqual(
			["r1"],
		);
		expect(filterPortForwardingRules(rules, "all", "25565", labelsByIp).map((r) => r.id)).toEqual([
			"r3",
		]);
		expect(filterPortForwardingRules(rules, "tcp", "51820", labelsByIp)).toEqual([]);
	});

	it("creates initial drafts and validates form drafts including single-port shorthand", () => {
		const fresh = createInitialPortForwardingDraft(null);
		expect(fresh.id).toBeNull();
		expect(fresh.protocol).toBe("both");
		expect(fresh.enabled).toBe(true);

		const singlePortResult = validatePortForwardingDraft({
			...fresh,
			name: "Plex",
			protocol: "tcp",
			internalClient: "192.168.1.40",
			externalPortStart: "32400",
			externalPortEnd: "",
			internalPortStart: "32400",
			internalPortEnd: "",
		});
		expect(singlePortResult).toEqual({
			valid: true,
			payload: {
				id: null,
				name: "Plex",
				enabled: true,
				protocol: "tcp",
				internalClient: "192.168.1.40",
				externalPortStart: 32400,
				externalPortEnd: 32400,
				internalPortStart: 32400,
				internalPortEnd: 32400,
				remoteHostStart: "0.0.0.0",
				remoteHostEnd: "0.0.0.0",
			},
		});

		const invalidResult = validatePortForwardingDraft({
			...fresh,
			name: "",
			internalClient: "127.0.0.1",
			externalPortStart: "8080",
			externalPortEnd: "8000",
			internalPortStart: "0",
			internalPortEnd: "",
			remoteHostStart: "invalid-ip",
		});
		expect(invalidResult.valid).toBe(false);
		if (!invalidResult.valid) {
			expect(invalidResult.errors.name).toBeDefined();
			expect(invalidResult.errors.internalClient).toBeDefined();
			expect(invalidResult.errors.externalPorts).toBeDefined();
			expect(invalidResult.errors.internalPorts).toBeDefined();
			expect(invalidResult.errors.remoteHost).toBeDefined();
		}
	});
});
