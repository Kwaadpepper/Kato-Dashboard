import { createPersistedStore } from './create-persisted-store.ts';

export type MarqueeSpeed = 'slow' | 'normal' | 'fast';

export interface MarqueeConfig {
	speed: MarqueeSpeed;
	duration: number; // in seconds
}

export const MARQUEE_STORAGE_KEY = 'kato-marquee-speed';
export const MARQUEE_DURATION_STORAGE_KEY = 'kato-marquee-duration';

export const MARQUEE_SPEED_PRESETS: Record<
	MarqueeSpeed,
	{ label: string; description: string; duration: number; icon: string }
> = {
	slow: {
		label: 'Slow',
		description: 'Relaxed speed for comfortable reading (60s)',
		duration: 60,
		icon: '🐢'
	},
	normal: {
		label: 'Normal',
		description: 'Standard balanced scrolling (40s)',
		duration: 40,
		icon: '🚶'
	},
	fast: {
		label: 'Fast',
		description: 'Accelerated scrolling (25s)',
		duration: 25,
		icon: '⚡'
	}
};

type MarqueeListener = (config: MarqueeConfig) => void;

const MIN_DURATION = 15;
const MAX_DURATION = 180;

function isMarqueeSpeed(value: string): value is MarqueeSpeed {
	return value in MARQUEE_SPEED_PRESETS;
}

const speedStore = createPersistedStore<MarqueeSpeed>({
	label: 'Marquee',
	key: MARQUEE_STORAGE_KEY,
	fallback: 'slow',
	parse: (raw) => (isMarqueeSpeed(raw) ? raw : undefined),
	validate: isMarqueeSpeed
});

const durationStore = createPersistedStore<number>({
	label: 'Marquee',
	key: MARQUEE_DURATION_STORAGE_KEY,
	fallback: MARQUEE_SPEED_PRESETS.slow.duration,
	parse: (raw) => {
		const parsed = parseInt(raw, 10);
		return Number.isNaN(parsed) ? undefined : parsed;
	},
	validate: (n) => n >= MIN_DURATION && n <= MAX_DURATION
});

/** Retrieves the initial marquee speed preset: localStorage > BFF > 'slow'. */
export function getInitialMarqueeSpeed(bffDefault?: MarqueeSpeed): MarqueeSpeed {
	return speedStore.resolve(bffDefault);
}

/** Retrieves the initial marquee animation duration in seconds (default: 60s). */
export function getInitialMarqueeDuration(bffDefaultSpeed?: MarqueeSpeed): number {
	const speed = getInitialMarqueeSpeed(bffDefaultSpeed);
	return durationStore.resolve(MARQUEE_SPEED_PRESETS[speed].duration);
}

/** Initializes marquee configuration from local storage and BFF defaults (silent). */
export function initMarqueeConfig(bffDefault?: MarqueeSpeed): MarqueeConfig {
	const speed = getInitialMarqueeSpeed(bffDefault);
	const duration = getInitialMarqueeDuration(bffDefault);
	durationStore.set(duration, { persist: false, notify: false });
	speedStore.set(speed, { persist: false, notify: false });
	return getMarqueeConfig();
}

/** Sets the marquee speed by preset and persists the choice. */
export function setMarqueeSpeed(speed: MarqueeSpeed): void {
	if (!isMarqueeSpeed(speed)) return;
	durationStore.set(MARQUEE_SPEED_PRESETS[speed].duration, { notify: false });
	speedStore.set(speed);
}

/** Sets a custom scroll duration in seconds (clamped 15s–180s). */
export function setMarqueeDuration(durationSeconds: number): void {
	const clamped = Math.max(MIN_DURATION, Math.min(MAX_DURATION, Math.round(durationSeconds)));
	const speed: MarqueeSpeed = clamped >= 50 ? 'slow' : clamped >= 32 ? 'normal' : 'fast';
	durationStore.set(clamped, { notify: false });
	speedStore.set(speed);
}

/** Returns the current marquee configuration. */
export function getMarqueeConfig(): MarqueeConfig {
	return { speed: speedStore.get(), duration: durationStore.get() };
}

/** Subscribes to marquee speed updates. */
export function onMarqueeChange(listener: MarqueeListener): () => void {
	return speedStore.subscribe(() => listener(getMarqueeConfig()));
}
