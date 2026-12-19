/**
 * Pure Web Audio API synthetic notification sound engine.
 *
 * Zero audio files, zero external assets, and safe no-op when `AudioContext`
 * is unavailable (e.g., jsdom tests or headless browsers). Uses soft attack
 * and exponential decay envelopes (120–240 ms) to avoid clicks/pops, plus a
 * 350 ms burst throttle so concurrent router events never clip.
 */

export const SOUND_STYLES = ["console", "soft", "crisp"] as const;
export type SoundStyle = (typeof SOUND_STYLES)[number];

export const SOUND_VOLUMES = ["low", "medium", "high"] as const;
export type SoundVolume = (typeof SOUND_VOLUMES)[number];

export type SoundCue = "info" | "warning" | "critical" | "restored";

export interface PlayNotificationSoundOptions {
	readonly style?: SoundStyle;
	readonly volume?: SoundVolume;
	/** Bypass burst throttle (useful for interactive "Test sound" previews). */
	readonly bypassThrottle?: boolean;
}

export const SOUND_BURST_THROTTLE_MS = 350;

const VOLUME_GAIN: Readonly<Record<SoundVolume, number>> = {
	low: 0.045,
	medium: 0.11,
	high: 0.2,
};

interface ToneNote {
	readonly frequencyHz: number;
	readonly startOffsetSec: number;
	readonly durationSec: number;
	readonly type: OscillatorType;
	readonly gainMultiplier?: number;
}

const CUE_PRESETS: Readonly<Record<SoundStyle, Readonly<Record<SoundCue, readonly ToneNote[]>>>> = {
	console: {
		info: [{ frequencyHz: 587.33, startOffsetSec: 0, durationSec: 0.14, type: "triangle" }],
		warning: [
			{ frequencyHz: 523.25, startOffsetSec: 0, durationSec: 0.11, type: "triangle" },
			{ frequencyHz: 440, startOffsetSec: 0.095, durationSec: 0.13, type: "triangle" },
		],
		critical: [
			{
				frequencyHz: 659.25,
				startOffsetSec: 0,
				durationSec: 0.11,
				type: "triangle",
				gainMultiplier: 1.1,
			},
			{
				frequencyHz: 493.88,
				startOffsetSec: 0.1,
				durationSec: 0.14,
				type: "triangle",
				gainMultiplier: 1.1,
			},
		],
		restored: [
			{ frequencyHz: 523.25, startOffsetSec: 0, durationSec: 0.11, type: "sine" },
			{ frequencyHz: 659.25, startOffsetSec: 0.09, durationSec: 0.14, type: "sine" },
		],
	},
	soft: {
		info: [{ frequencyHz: 440, startOffsetSec: 0, durationSec: 0.18, type: "sine" }],
		warning: [
			{ frequencyHz: 440, startOffsetSec: 0, durationSec: 0.12, type: "sine" },
			{ frequencyHz: 392, startOffsetSec: 0.1, durationSec: 0.14, type: "sine" },
		],
		critical: [
			{ frequencyHz: 493.88, startOffsetSec: 0, durationSec: 0.12, type: "sine" },
			{ frequencyHz: 369.99, startOffsetSec: 0.1, durationSec: 0.14, type: "sine" },
		],
		restored: [
			{ frequencyHz: 392, startOffsetSec: 0, durationSec: 0.11, type: "sine" },
			{ frequencyHz: 523.25, startOffsetSec: 0.095, durationSec: 0.145, type: "sine" },
		],
	},
	crisp: {
		info: [{ frequencyHz: 880, startOffsetSec: 0, durationSec: 0.12, type: "sine" }],
		warning: [
			{ frequencyHz: 783.99, startOffsetSec: 0, durationSec: 0.095, type: "sine" },
			{ frequencyHz: 659.25, startOffsetSec: 0.08, durationSec: 0.11, type: "sine" },
		],
		critical: [
			{
				frequencyHz: 987.77,
				startOffsetSec: 0,
				durationSec: 0.095,
				type: "triangle",
				gainMultiplier: 1.05,
			},
			{
				frequencyHz: 739.99,
				startOffsetSec: 0.085,
				durationSec: 0.12,
				type: "triangle",
				gainMultiplier: 1.05,
			},
		],
		restored: [
			{ frequencyHz: 659.25, startOffsetSec: 0, durationSec: 0.09, type: "sine" },
			{ frequencyHz: 880, startOffsetSec: 0.075, durationSec: 0.12, type: "sine" },
		],
	},
};

const ATTACK_SECONDS = 0.01;
const MIN_EXPONENTIAL_GAIN = 0.0001;

type AudioContextConstructor = typeof AudioContext;

interface GlobalWithWebkitAudio {
	readonly AudioContext?: AudioContextConstructor;
	readonly webkitAudioContext?: AudioContextConstructor;
}

let sharedAudioContext: AudioContext | null = null;
let lastSoundPlayedAt = 0;

function getAudioContextConstructor(): AudioContextConstructor | null {
	if (typeof globalThis === "undefined") {
		return null;
	}
	const host = globalThis as unknown as GlobalWithWebkitAudio;
	if (typeof host.AudioContext === "function") {
		return host.AudioContext;
	}
	if (typeof host.webkitAudioContext === "function") {
		return host.webkitAudioContext;
	}
	return null;
}

function getOrCreateAudioContext(): AudioContext | null {
	if (sharedAudioContext && sharedAudioContext.state !== "closed") {
		return sharedAudioContext;
	}
	const Ctor = getAudioContextConstructor();
	if (!Ctor) {
		return null;
	}
	try {
		sharedAudioContext = new Ctor();
		return sharedAudioContext;
	} catch {
		return null;
	}
}

/**
 * Type guard validating a notification sound style identifier.
 */
export function isSoundStyle(value: unknown): value is SoundStyle {
	return typeof value === "string" && (SOUND_STYLES as readonly string[]).includes(value);
}

/**
 * Type guard validating a notification sound volume preset.
 */
export function isSoundVolume(value: unknown): value is SoundVolume {
	return typeof value === "string" && (SOUND_VOLUMES as readonly string[]).includes(value);
}

/**
 * Returns `true` when the Web Audio API is available in the current runtime.
 */
export function isWebAudioSupported(): boolean {
	return getAudioContextConstructor() !== null;
}

/**
 * Lazily initializes and resumes the shared `AudioContext` on a user gesture
 * (`pointerdown` or `keydown`) so desktop WebViews permit audio playback.
 */
export function unlockNotificationAudio(): boolean {
	const ctx = getOrCreateAudioContext();
	if (!ctx) {
		return false;
	}
	if (ctx.state === "suspended" && typeof ctx.resume === "function") {
		try {
			const result = ctx.resume();
			if (result && typeof result.catch === "function") {
				void result.catch(() => {
					// Ignore autoplay policy rejection until next user gesture.
				});
			}
		} catch {
			return false;
		}
	}
	return true;
}

/**
 * Synthesizes and plays a calm notification tone for the given cue using
 * the Web Audio API. Safe no-op when Web Audio is unavailable.
 *
 * Returns `true` when audio nodes were scheduled, `false` if unsupported,
 * throttled within the 350 ms burst window, or failed safely.
 */
export function playNotificationSound(
	cue: SoundCue,
	options: PlayNotificationSoundOptions = {},
): boolean {
	const nowMs = Date.now();
	if (
		!options.bypassThrottle &&
		lastSoundPlayedAt > 0 &&
		nowMs - lastSoundPlayedAt < SOUND_BURST_THROTTLE_MS
	) {
		return false;
	}

	const ctx = getOrCreateAudioContext();
	if (!ctx) {
		return false;
	}

	if (ctx.state === "suspended" && typeof ctx.resume === "function") {
		try {
			const resumeResult = ctx.resume();
			if (resumeResult && typeof resumeResult.catch === "function") {
				void resumeResult.catch(() => {
					// Ignore autoplay rejection.
				});
			}
		} catch {
			// Continue safely; scheduling may still succeed once resumed.
		}
	}

	const style: SoundStyle =
		options.style && isSoundStyle(options.style) ? options.style : "console";
	const volume: SoundVolume =
		options.volume && isSoundVolume(options.volume) ? options.volume : "medium";
	const basePeakGain = VOLUME_GAIN[volume];
	const notes = CUE_PRESETS[style][cue];

	try {
		const baseTime = ctx.currentTime;
		for (const note of notes) {
			const osc = ctx.createOscillator();
			const gain = ctx.createGain();
			const startTime = baseTime + note.startOffsetSec;
			const attackEnd = startTime + Math.min(ATTACK_SECONDS, note.durationSec * 0.25);
			const endTime = startTime + note.durationSec;
			const peakGain = Math.min(0.35, basePeakGain * (note.gainMultiplier ?? 1));

			osc.type = note.type;
			osc.frequency.setValueAtTime(note.frequencyHz, startTime);

			gain.gain.setValueAtTime(MIN_EXPONENTIAL_GAIN, startTime);
			gain.gain.linearRampToValueAtTime(peakGain, attackEnd);
			gain.gain.exponentialRampToValueAtTime(MIN_EXPONENTIAL_GAIN, endTime);

			osc.connect(gain);
			gain.connect(ctx.destination);

			osc.onended = () => {
				try {
					osc.disconnect();
					gain.disconnect();
				} catch {
					// Ignore already-disconnected nodes.
				}
			};

			osc.start(startTime);
			osc.stop(endTime + 0.01);
		}

		lastSoundPlayedAt = nowMs;
		return true;
	} catch {
		return false;
	}
}

/**
 * Resets cached `AudioContext` and burst-throttle state (intended for unit tests).
 */
export function resetNotificationAudioState(): void {
	if (
		sharedAudioContext &&
		sharedAudioContext.state !== "closed" &&
		typeof sharedAudioContext.close === "function"
	) {
		try {
			const closeResult = sharedAudioContext.close();
			if (closeResult && typeof closeResult.catch === "function") {
				void closeResult.catch(() => {
					// Ignore AudioContext close failures during cleanup.
				});
			}
		} catch {
			// Ignore synchronous close failures in mocked runtimes.
		}
	}
	sharedAudioContext = null;
	lastSoundPlayedAt = 0;
}
