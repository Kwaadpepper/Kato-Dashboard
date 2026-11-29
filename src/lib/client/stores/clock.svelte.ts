import {
	getClockConfig,
	initClockConfig,
	onClockConfigChange,
	setShowSeconds,
	setTimeFormat,
	setTimeZone
} from './clock.store.ts';
import type { ClockConfig, TimeFormat } from './clock.store.ts';
import { createReactiveState } from './reactive.svelte.ts';

const config = createReactiveState<ClockConfig>(getClockConfig, (n) => onClockConfigChange(n));

export const clockState = {
	get config(): ClockConfig {
		return config.value;
	},
	setFormat(format: TimeFormat): void {
		setTimeFormat(format);
	},
	setTimeZone(timeZone: string): void {
		setTimeZone(timeZone);
	},
	setShowSeconds(show: boolean): void {
		setShowSeconds(show);
	},
	init(bffDefaults?: Partial<ClockConfig>): void {
		initClockConfig(bffDefaults);
		config.sync();
	}
};
