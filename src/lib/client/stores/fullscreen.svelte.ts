import { fullscreenStore } from './fullscreen.store.ts';
import { createReactiveState } from './reactive.svelte.ts';

const active = createReactiveState<boolean>(fullscreenStore.get, (n) =>
	fullscreenStore.subscribe(n, { immediate: false })
);

let initialized = false;

/**
 * Reactive fullscreen flag. The store is updated by `fullscreen.service`
 * (toggle/enter/exit) and by `fullscreenchange` events once a subscription exists.
 */
export const fullscreenState = {
	get active(): boolean {
		return active.value;
	},
	/** Pulls the real DOM state (call once in the browser). */
	init(): void {
		if (typeof document === 'undefined' || initialized) return;
		initialized = true;
		fullscreenStore.set(!!document.fullscreenElement);
		document.addEventListener('fullscreenchange', () => {
			fullscreenStore.set(!!document.fullscreenElement);
		});
	}
};
