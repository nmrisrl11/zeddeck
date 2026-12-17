import type { DiagnosticResult } from "@/types/router";

export type DiagnosticPresetId =
	| "gatewayLatency"
	| "pingOk"
	| "pingLoss"
	| "dnsLookup"
	| "traceroute"
	| "rateLimited"
	| "running"
	| "clear";

export function createDiagnosticPreset(
	preset: Exclude<DiagnosticPresetId, "rateLimited" | "running" | "clear">,
	now: number = Date.now(),
): DiagnosticResult {
	switch (preset) {
		case "gatewayLatency":
			return {
				kind: "gatewayLatency",
				target: "https://192.168.1.1",
				success: true,
				summary: "Gateway responded in 1.4 ms (TLS handshake verified on LAN).",
				output:
					"HEAD https://192.168.1.1/ -> HTTP 200\nProbe 1: 1.3 ms\nProbe 2: 1.5 ms\nProbe 3: 1.4 ms\nAverage latency: 1.4 ms",
				latencyMs: 1.4,
				ranAt: now,
			};
		case "pingOk":
			return {
				kind: "ping",
				target: "198.51.100.1",
				success: true,
				summary: "4 packets transmitted, 4 received, 0% packet loss (avg 8.2 ms).",
				output:
					"PING 198.51.100.1: 32 data bytes\nReply from 198.51.100.1: time=7.9ms TTL=58\nReply from 198.51.100.1: time=8.4ms TTL=58\nReply from 198.51.100.1: time=8.1ms TTL=58\nReply from 198.51.100.1: time=8.4ms TTL=58\nPackets: Sent = 4, Received = 4, Lost = 0 (0% loss)",
				latencyMs: 8.2,
				ranAt: now,
			};
		case "pingLoss":
			return {
				kind: "ping",
				target: "203.0.113.10",
				success: false,
				summary: "4 packets transmitted, 1 received, 75% packet loss.",
				output:
					"PING 203.0.113.10: 32 data bytes\nRequest timed out.\nRequest timed out.\nReply from 203.0.113.10: time=142ms TTL=51\nRequest timed out.\nPackets: Sent = 4, Received = 1, Lost = 3 (75% loss)",
				latencyMs: 142,
				ranAt: now,
			};
		case "dnsLookup":
			return {
				kind: "dnsLookup",
				target: "example.com",
				success: true,
				summary: "Resolved example.com to 93.184.216.34 in 6.4 ms.",
				output:
					"Server: 192.168.1.1\nQuery: example.com (A / AAAA)\nA    93.184.216.34 (TTL 300s)\nAAAA 2001:db8::84 (TTL 300s)",
				latencyMs: 6.4,
				ranAt: now,
			};
		case "traceroute":
			return {
				kind: "traceroute",
				target: "198.51.100.1",
				success: true,
				summary: "Reached 198.51.100.1 in 8 hops (14.6 ms).",
				output: [
					"1   1.2 ms   192.168.1.1",
					"2   3.8 ms   10.64.0.1",
					"3   5.4 ms   10.64.18.2",
					"4   7.1 ms   198.51.100.250",
					"5   9.3 ms   198.51.100.241",
					"6  11.0 ms   203.0.113.201",
					"7  12.9 ms   203.0.113.14",
					"8  14.6 ms   198.51.100.1",
				].join("\n"),
				latencyMs: 14.6,
				ranAt: now,
			};
	}
}
