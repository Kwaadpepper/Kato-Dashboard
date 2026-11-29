/**
 * Clock store: time format, timezone and seconds display (persisted).
 */

import type { SupportedLocale } from '#lib/types';

import { createPersistedStore } from './create-persisted-store.ts';

export type TimeFormat = '24h' | '12h';

export interface ClockConfig {
	format: TimeFormat;
	timeZone: string; // 'local' or IANA identifier (e.g. 'UTC', 'America/New_York')
	showSeconds: boolean;
}

export const CLOCK_FORMAT_STORAGE_KEY = 'kato-clock-format';
export const CLOCK_TIMEZONE_STORAGE_KEY = 'kato-clock-timezone';
export const CLOCK_SHOW_SECONDS_STORAGE_KEY = 'kato-clock-show-seconds';

export interface TimeZonePreset {
	id: string;
	label: string;
	short: string;
}

export const TIME_ZONE_PRESETS: readonly TimeZonePreset[] = [
	{ id: 'local', label: 'Local (System)', short: 'LOC' },
	{ id: 'UTC', label: 'UTC (Coordinated Universal Time)', short: 'UTC' },
	{ id: 'Europe/London', label: 'London (GMT/BST)', short: 'LON' },
	{ id: 'Europe/Paris', label: 'Paris (CET/CEST)', short: 'PAR' },
	{ id: 'America/New_York', label: 'New York (EST/EDT)', short: 'NYC' },
	{ id: 'America/Los_Angeles', label: 'Los Angeles (PST/PDT)', short: 'LAX' },
	{ id: 'Asia/Tokyo', label: 'Tokyo (JST)', short: 'TYO' },
	{ id: 'Asia/Singapore', label: 'Singapore (SGT)', short: 'SIN' },
	{ id: 'Australia/Sydney', label: 'Sydney (AEST)', short: 'SYD' }
] as const;

type ClockListener = (config: ClockConfig) => void;

const formatStore = createPersistedStore<TimeFormat>({
	label: 'Clock',
	key: CLOCK_FORMAT_STORAGE_KEY,
	fallback: '24h',
	parse: (raw) => (raw === '12h' || raw === '24h' ? raw : undefined),
	validate: (v) => v === '12h' || v === '24h'
});

const timeZoneStore = createPersistedStore<string>({
	label: 'Clock',
	key: CLOCK_TIMEZONE_STORAGE_KEY,
	fallback: 'local',
	parse: (raw) => (raw.length > 0 ? raw : undefined),
	validate: (v) => v.length > 0
});

const showSecondsStore = createPersistedStore<boolean>({
	label: 'Clock',
	key: CLOCK_SHOW_SECONDS_STORAGE_KEY,
	fallback: true,
	parse: (raw) => raw === 'true'
});

/** Retrieves the initial time format from localStorage or BFF settings (default: '24h'). */
export function getInitialTimeFormat(bffDefault?: TimeFormat): TimeFormat {
	return formatStore.resolve(bffDefault);
}

/** Retrieves the initial timezone from localStorage or BFF settings (default: 'local'). */
export function getInitialTimeZone(bffDefault?: string): string {
	return timeZoneStore.resolve(bffDefault);
}

/** Retrieves the seconds display preference from localStorage or BFF settings (default: true). */
export function getInitialShowSeconds(bffDefault?: boolean): boolean {
	return showSecondsStore.resolve(bffDefault);
}

/** Returns the current clock configuration. */
export function getClockConfig(): ClockConfig {
	return {
		format: formatStore.get(),
		timeZone: timeZoneStore.get(),
		showSeconds: showSecondsStore.get()
	};
}

/** Initializes clock state from local storage and BFF defaults (silent). */
export function initClockConfig(bffDefaults?: Partial<ClockConfig>): ClockConfig {
	formatStore.refresh(bffDefaults?.format);
	timeZoneStore.refresh(bffDefaults?.timeZone);
	showSecondsStore.refresh(bffDefaults?.showSeconds);
	return getClockConfig();
}

/** Sets the clock display format (24h or 12h) and persists to localStorage. */
export function setTimeFormat(format: TimeFormat): void {
	formatStore.set(format);
}

/** Sets the active timezone and persists to localStorage. */
export function setTimeZone(timeZone: string): void {
	timeZoneStore.set(timeZone);
}

/** Toggles seconds display and persists to localStorage. */
export function setShowSeconds(show: boolean): void {
	showSecondsStore.set(show);
}

/** Subscribes to clock configuration changes. */
export function onClockConfigChange(listener: ClockListener): () => void {
	const notify = (): void => listener(getClockConfig());
	const options = { immediate: false };
	const unsubscribers = [
		formatStore.subscribe(notify, options),
		timeZoneStore.subscribe(notify, options),
		showSecondsStore.subscribe(notify, options)
	];
	notify();
	return () => {
		for (const unsubscribe of unsubscribers) unsubscribe();
	};
}

/**
 * Formats a date according to the given clock configuration.
 *
 * @param date Date object to format
 * @param config Clock configuration
 * @param options Supplementary formatting options
 */
export function formatClock(
	date: Date,
	config: ClockConfig,
	options: { forceNoSeconds?: boolean; includeZoneSuffix?: boolean; locale?: SupportedLocale } = {}
): string {
	const { forceNoSeconds = false, includeZoneSuffix = false, locale } = options;
	const is12h = config.format === '12h';
	const ianaTimeZone = config.timeZone === 'local' ? undefined : config.timeZone;
	const shouldIncludeSeconds = config.showSeconds && !forceNoSeconds;
	const localeCode = locale ? (locale === 'fr' ? 'fr-FR' : 'en-US') : 'en-US';

	try {
		const timeString = date.toLocaleTimeString(localeCode, {
			hour: '2-digit',
			minute: '2-digit',
			second: shouldIncludeSeconds ? '2-digit' : undefined,
			hour12: is12h,
			timeZone: ianaTimeZone
		});

		if (includeZoneSuffix && config.timeZone !== 'local') {
			const preset = TIME_ZONE_PRESETS.find((p) => p.id === config.timeZone);
			const label = preset ? preset.short : config.timeZone;
			return `${timeString} ${label}`;
		}

		return timeString;
	} catch {
		// Fallback formatting on invalid timezone identifier
		return date.toLocaleTimeString(localeCode, {
			hour: '2-digit',
			minute: '2-digit',
			second: shouldIncludeSeconds ? '2-digit' : undefined,
			hour12: is12h
		});
	}
}

/**
 * Returns a short label for a timezone preset.
 */
export function getTimeZoneShortLabel(timeZone: string): string {
	const preset = TIME_ZONE_PRESETS.find((p) => p.id === timeZone);
	return preset ? preset.short : timeZone;
}
