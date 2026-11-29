import { createPersistedStore } from './create-persisted-store.ts';

export interface PwaState {
	installed: boolean;
	canInstall: boolean;
}

export type PwaListener = (installed: boolean, canInstall: boolean) => void;

/** Memory-only snapshot of the PWA install state, published by `pwa.service`. */
export const pwaStore = createPersistedStore<PwaState>({
	label: 'PWA',
	fallback: { installed: false, canInstall: false }
});
