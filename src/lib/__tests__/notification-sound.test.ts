import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
	isSoundStyle,
	isSoundVolume,
	isWebAudioSupported,
	playNotificationSound,
	resetNotificationAudioState,
	SOUND_BURST_THROTTLE_MS,
	unlockNotificationAudio,
	type SoundCue,
	type SoundStyle,
	type SoundVolume,
} from "@/lib/notification-sound";

interface MockOscillatorNode {
	type: OscillatorType;
	frequency: { setValueAtTime: ReturnType<typeof vi.fn> };
	connect: ReturnType<typeof vi.fn>;
	disconnect: ReturnType<typeof vi.fn>;
	start: ReturnType<typeof vi.fn>;
	stop: ReturnType<typeof vi.fn>;
	onended: (() => void) | null;
}

interface MockGainNode {
	gain: {
		setValueAtTime: ReturnType<typeof vi.fn>;
		linearRampToValueAtTime: ReturnType<typeof vi.fn>;
		exponentialRampToValueAtTime: ReturnType<typeof vi.fn>;
	};
	connect: ReturnType<typeof vi.fn>;
	disconnect: ReturnType<typeof vi.fn>;
}

const originalAudioContextDescriptor = Object.getOwnPropertyDescriptor(globalThis, "AudioContext");
const originalWebkitDescriptor = Object.getOwnPropertyDescriptor(globalThis, "webkitAudioContext");

function installMockAudioContext(initialState: AudioContextState = "running") {
	const oscillators: MockOscillatorNode[] = [];
	const gains: MockGainNode[] = [];
	const resumeSpy = vi.fn().mockResolvedValue(undefined);
	const closeSpy = vi.fn().mockResolvedValue(undefined);
	let currentState: AudioContextState = initialState;

	class MockAudioContext {
		currentTime = 1.5;
		destination = {};

		get state(): AudioContextState {
			return currentState;
		}

		resume = vi.fn(() => {
			currentState = "running";
			return resumeSpy();
		});

		close = vi.fn(() => {
			currentState = "closed";
			return closeSpy();
		});

		createOscillator(): MockOscillatorNode {
			const osc: MockOscillatorNode = {
				type: "sine",
				frequency: { setValueAtTime: vi.fn() },
				connect: vi.fn(),
				disconnect: vi.fn(),
				start: vi.fn(),
				stop: vi.fn(),
				onended: null,
			};
			oscillators.push(osc);
			return osc;
		}

		createGain(): MockGainNode {
			const gain: MockGainNode = {
				gain: {
					setValueAtTime: vi.fn(),
					linearRampToValueAtTime: vi.fn(),
					exponentialRampToValueAtTime: vi.fn(),
				},
				connect: vi.fn(),
				disconnect: vi.fn(),
			};
			gains.push(gain);
			return gain;
		}
	}

	Object.defineProperty(globalThis, "AudioContext", {
		configurable: true,
		writable: true,
		value: MockAudioContext,
	});

	return { oscillators, gains, resumeSpy, closeSpy };
}

beforeEach(() => {
	resetNotificationAudioState();
	Reflect.deleteProperty(globalThis, "AudioContext");
	Reflect.deleteProperty(globalThis, "webkitAudioContext");
});

afterEach(() => {
	resetNotificationAudioState();
	vi.restoreAllMocks();
	if (originalAudioContextDescriptor) {
		Object.defineProperty(globalThis, "AudioContext", originalAudioContextDescriptor);
	} else {
		Reflect.deleteProperty(globalThis, "AudioContext");
	}
	if (originalWebkitDescriptor) {
		Object.defineProperty(globalThis, "webkitAudioContext", originalWebkitDescriptor);
	} else {
		Reflect.deleteProperty(globalThis, "webkitAudioContext");
	}
});

describe("notification-sound engine", () => {
	it("safely no-ops when AudioContext is unavailable in headless/jsdom runtimes", () => {
		expect(isWebAudioSupported()).toBe(false);
		expect(unlockNotificationAudio()).toBe(false);
		expect(playNotificationSound("info")).toBe(false);
		expect(playNotificationSound("critical", { style: "crisp", volume: "high" })).toBe(false);
	});

	it("validates SoundStyle and SoundVolume guards", () => {
		expect(isSoundStyle("console")).toBe(true);
		expect(isSoundStyle("soft")).toBe(true);
		expect(isSoundStyle("crisp")).toBe(true);
		expect(isSoundStyle("loud")).toBe(false);

		expect(isSoundVolume("low")).toBe(true);
		expect(isSoundVolume("medium")).toBe(true);
		expect(isSoundVolume("high")).toBe(true);
		expect(isSoundVolume("mute")).toBe(false);
	});

	it("unlocks a suspended AudioContext and synthesizes soft-envelope tones across cues, styles, and volumes", () => {
		const { oscillators, gains, resumeSpy } = installMockAudioContext("suspended");
		expect(isWebAudioSupported()).toBe(true);

		expect(unlockNotificationAudio()).toBe(true);
		expect(resumeSpy).toHaveBeenCalledTimes(1);

		let now = 10_000;
		vi.spyOn(Date, "now").mockImplementation(() => now);

		const styles: SoundStyle[] = ["console", "soft", "crisp"];
		const cues: SoundCue[] = ["info", "warning", "critical", "restored"];
		const volumes: SoundVolume[] = ["low", "medium", "high"];

		for (const style of styles) {
			for (const cue of cues) {
				now += SOUND_BURST_THROTTLE_MS + 10;
				const volume = volumes[cues.indexOf(cue) % volumes.length];
				expect(playNotificationSound(cue, { style, volume })).toBe(true);
			}
		}

		expect(oscillators.length).toBeGreaterThan(cues.length);
		expect(gains.length).toBe(oscillators.length);

		// Verify soft attack + exponential decay envelope and clean node teardown
		const firstOsc = oscillators[0];
		const firstGain = gains[0];
		expect(firstGain.gain.setValueAtTime).toHaveBeenCalled();
		expect(firstGain.gain.linearRampToValueAtTime).toHaveBeenCalled();
		expect(firstGain.gain.exponentialRampToValueAtTime).toHaveBeenCalled();
		expect(firstOsc.start).toHaveBeenCalledTimes(1);
		expect(firstOsc.stop).toHaveBeenCalledTimes(1);

		firstOsc.onended?.();
		expect(firstOsc.disconnect).toHaveBeenCalledTimes(1);
		expect(firstGain.disconnect).toHaveBeenCalledTimes(1);
	});

	it("enforces the 350ms burst throttle while permitting bypassThrottle for previews", () => {
		const { oscillators } = installMockAudioContext("running");
		let now = 50_000;
		vi.spyOn(Date, "now").mockImplementation(() => now);

		expect(playNotificationSound("info")).toBe(true);
		const afterFirst = oscillators.length;
		expect(afterFirst).toBe(1);

		// Within 350ms -> throttled
		now += 150;
		expect(playNotificationSound("warning")).toBe(false);
		expect(oscillators.length).toBe(afterFirst);

		// Interactive preview bypasses throttle
		expect(playNotificationSound("restored", { bypassThrottle: true })).toBe(true);
		expect(oscillators.length).toBeGreaterThan(afterFirst);

		// After throttle window passes -> resumes playing normally
		const afterPreview = oscillators.length;
		now += SOUND_BURST_THROTTLE_MS;
		expect(playNotificationSound("critical")).toBe(true);
		expect(oscillators.length).toBeGreaterThan(afterPreview);
	});

	it("closes an active AudioContext cleanly on resetNotificationAudioState", () => {
		const { closeSpy } = installMockAudioContext("running");
		expect(unlockNotificationAudio()).toBe(true);
		resetNotificationAudioState();
		expect(closeSpy).toHaveBeenCalledTimes(1);
	});
});
