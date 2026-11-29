import type { SupportedLocale, TranslationKey, TranslateParams } from './locale.store.ts';
import { getLocale, initLocale, onLocaleChange, setLocale, t } from './locale.store.ts';
import { createReactiveState } from './reactive.svelte.ts';

const current = createReactiveState<SupportedLocale>(getLocale, (n) => onLocaleChange(n));

export const localeState = {
	get current(): SupportedLocale {
		return current.value;
	},
	set(locale: SupportedLocale): void {
		setLocale(locale);
	},
	init(bffDefault?: SupportedLocale): void {
		initLocale(bffDefault);
		current.sync();
	},
	/** Translates a key. Reading `current` makes calls reactive to locale changes. */
	t(key: TranslationKey | string, params?: TranslateParams): string {
		return t(key, params, current.value);
	}
};
