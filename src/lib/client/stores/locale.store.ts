/**
 * Locale store: thin wrapper around the `#lib/i18n` runtime so that stores,
 * services and the Svelte facade share a single source of truth.
 */
import {
	getInitialLocale,
	getLocale,
	initLocale,
	KATO_LOCALE_STORAGE_KEY,
	LOCALE_OPTIONS,
	onLocaleChange,
	setLocale,
	t
} from '../../i18n/index.ts';
import type { SupportedLocale, TranslationKey } from '../../i18n/index.ts';

export type { SupportedLocale, TranslationKey };
export {
	getInitialLocale,
	getLocale,
	initLocale,
	KATO_LOCALE_STORAGE_KEY,
	LOCALE_OPTIONS,
	onLocaleChange,
	setLocale,
	t
};

export type TranslateParams = Record<string, string | number>;

/** Framework-agnostic locale store facade. */
export const localeStore = {
	get: (): SupportedLocale => getLocale(),
	set: (locale: SupportedLocale, persist = true): void => setLocale(locale, persist),
	init: (bffDefault?: SupportedLocale): SupportedLocale => initLocale(bffDefault),
	subscribe: (listener: (locale: SupportedLocale) => void): (() => void) =>
		onLocaleChange(listener),
	t: (key: TranslationKey | string, params?: TranslateParams): string => t(key, params)
};
