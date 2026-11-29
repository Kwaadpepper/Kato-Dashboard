import { createPersistedStore } from './create-persisted-store.ts';

export type FullscreenListener = (isFullscreen: boolean) => void;

/** Memory-only store holding the last known fullscreen state. */
export const fullscreenStore = createPersistedStore<boolean>({
	label: 'Fullscreen',
	fallback: false
});
