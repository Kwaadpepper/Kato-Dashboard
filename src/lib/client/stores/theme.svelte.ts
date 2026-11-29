import type { Theme } from '#lib/types';
import {
	applyTheme,
	getCurrentTheme,
	getResolvedTheme,
	onThemeChange
} from './theme.store.ts';
import type { ResolvedTheme } from './theme.store.ts';
import { themeStore } from './theme.store.ts';
import { createReactiveState } from './reactive.svelte.ts';

const mode = createReactiveState<Theme>(getCurrentTheme, (n) => onThemeChange(n));
const resolved = createReactiveState<ResolvedTheme>(getResolvedTheme, (n) => onThemeChange(n));

export const themeState = {
	get mode(): Theme {
		return mode.value;
	},
	get resolved(): ResolvedTheme {
		return resolved.value;
	},
	apply(theme: Theme): void {
		applyTheme(theme);
	},
	/** Resolves localStorage > BFF default > 'dark', applies it to the DOM. */
	init(bffDefault?: Theme): void {
		themeStore.init(bffDefault);
		mode.sync();
		resolved.sync();
	}
};
