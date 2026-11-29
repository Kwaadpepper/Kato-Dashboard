import {
	getMarqueeConfig,
	initMarqueeConfig,
	onMarqueeChange,
	setMarqueeDuration,
	setMarqueeSpeed
} from './marquee.store.ts';
import type { MarqueeConfig, MarqueeSpeed } from './marquee.store.ts';
import { createReactiveState } from './reactive.svelte.ts';

const config = createReactiveState<MarqueeConfig>(getMarqueeConfig, (n) => onMarqueeChange(n));

export const marqueeState = {
	get speed(): MarqueeSpeed {
		return config.value.speed;
	},
	get duration(): number {
		return config.value.duration;
	},
	setSpeed(speed: MarqueeSpeed): void {
		setMarqueeSpeed(speed);
	},
	setDuration(seconds: number): void {
		setMarqueeDuration(seconds);
	},
	init(bffDefault?: MarqueeSpeed): void {
		initMarqueeConfig(bffDefault);
		config.sync();
	}
};
