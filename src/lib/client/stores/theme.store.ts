import type { Theme } from '#lib/types';
import { createPersistedStore } from './create-persisted-store.ts';

export type { Theme };
export type ResolvedTheme = 'dark' | 'light' | 'amoled';

/** LocalStorage persistence key */
export const THEME_STORAGE_KEY = 'kato-theme';

/** Exhaustive list of valid theme values */
const VALID_THEMES: readonly Theme[] = ['dark', 'light', 'amoled', 'auto'];

type ThemeListener = (theme: Theme, resolved: ResolvedTheme) => void;

let currentResolved: ResolvedTheme = 'dark';
let mediaQueryList: MediaQueryList | null = null;
let mediaQueryHandler: ((e: MediaQueryListEvent) => void) | null = null;

/**
 * Resolves effective visual theme ('dark', 'light', or 'amoled').
 * When theme is 'auto', queries the browser's prefers-color-scheme media query.
 */
export function resolveTheme(theme: Theme): ResolvedTheme {
	if (theme === 'auto') {
		if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
			return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
		}
		return 'dark';
	}
	return theme;
}

/** Configures or removes matchMedia listener when 'auto' mode is active. */
function setupAutoListener(isAuto: boolean): void {
	if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;

	if (!mediaQueryList) {
		mediaQueryList = window.matchMedia('(prefers-color-scheme: dark)');
	}

	if (isAuto) {
		if (!mediaQueryHandler) {
			mediaQueryHandler = () => {
				if (themeStore.get() === 'auto') {
					applyTheme('auto');
				}
			};
			if (mediaQueryList.addEventListener) {
				mediaQueryList.addEventListener('change', mediaQueryHandler);
			} else {
				mediaQueryList.addListener?.(mediaQueryHandler);
			}
		}
	} else if (mediaQueryHandler && mediaQueryList) {
		if (mediaQueryList.removeEventListener) {
			mediaQueryList.removeEventListener('change', mediaQueryHandler);
		} else {
			mediaQueryList.removeListener?.(mediaQueryHandler);
		}
		mediaQueryHandler = null;
	}
}

/** Syncs resolved theme, <html> attributes and the prefers-color-scheme listener. */
function applyToDom(theme: Theme): void {
	currentResolved = resolveTheme(theme);
	if (typeof window === 'undefined') return;
	if (typeof document !== 'undefined') {
		document.documentElement.setAttribute('data-theme', currentResolved);
		document.documentElement.setAttribute('data-theme-mode', theme);
		document.documentElement.style.colorScheme = currentResolved === 'light' ? 'light' : 'dark';
	}
	setupAutoListener(theme === 'auto');
}

export const themeStore = createPersistedStore<Theme>({
	label: 'Theme',
	key: THEME_STORAGE_KEY,
	fallback: 'dark',
	parse: (raw) => VALID_THEMES.find((t) => t === raw),
	validate: (t) => VALID_THEMES.includes(t),
	onApply: applyToDom
});

/**
 * Retrieves the initially configured theme: localStorage > bffDefault > 'dark'.
 */
export function getInitialTheme(bffDefault?: Theme): Theme {
	return themeStore.resolve(bffDefault);
}

/** Returns currently configured theme preference (including 'auto'). */
export function getCurrentTheme(): Theme {
	return themeStore.get();
}

/** Returns currently active resolved theme ('dark', 'light', or 'amoled'). */
export function getResolvedTheme(): ResolvedTheme {
	return currentResolved;
}

/**
 * Applies the selected theme: resolves it, updates <html>, persists the
 * preference, manages the auto listener and notifies subscribers.
 */
export function applyTheme(theme: Theme): void {
	themeStore.set(theme);
}

/** Subscribes to theme changes. Returns an unsubscribe callback. */
export function onThemeChange(listener: ThemeListener): () => void {
	return themeStore.subscribe((theme) => listener(theme, currentResolved));
}
