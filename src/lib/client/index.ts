import type { ClientSettingsDTO } from '#lib/dtos';
import { clockState } from './stores/clock.svelte.ts';
import { fullscreenState } from './stores/fullscreen.svelte.ts';
import { localeState } from './stores/locale.svelte.ts';
import { marqueeState } from './stores/marquee.svelte.ts';
import { preferencesState } from './stores/preferences.svelte.ts';
import { themeState } from './stores/theme.svelte.ts';
import { initPwa } from './services/pwa.service.ts';

/**
 * Initializes every client-side preference store in one call
 * (locale, theme, clock, sound, notifications, marquee, PWA).
 * Priority for each setting: localStorage > BFF default > built-in fallback.
 */
export function initClientApp(defaults?: Partial<ClientSettingsDTO>): void {
	localeState.init(defaults?.locale);
	themeState.init(defaults?.theme);
	clockState.init({
		format: defaults?.timeFormat,
		timeZone: defaults?.timeZone,
		showSeconds: defaults?.showSeconds
	});
	preferencesState.init({
		sound: defaults?.soundEnabled,
		notifications: defaults?.notificationsEnabled
	});
	marqueeState.init(defaults?.marqueeSpeed);
	fullscreenState.init();
	initPwa();
}

export * from './stores/index.ts';
export * from './services/index.ts';
export * from './actions/index.ts';
export * from './layout/index.ts';
export * from './presentation/index.ts';
export * from './incidents/incident-queue.ts';
