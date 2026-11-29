import { isStandalone, promptPwaInstall } from '../services/pwa.service.ts';
import { pwaStore } from './pwa.store.ts';
import type { PwaState } from './pwa.store.ts';
import { createReactiveState } from './reactive.svelte.ts';

const snapshot = createReactiveState<PwaState>(pwaStore.get, (n) =>
	pwaStore.subscribe(n, { immediate: false })
);

export const pwaState = {
	get installed(): boolean {
		return snapshot.value.installed;
	},
	get canInstall(): boolean {
		return snapshot.value.canInstall;
	},
	get isStandalone(): boolean {
		// Depends on snapshot so it re-evaluates on display-mode changes.
		return snapshot.value.installed && isStandalone();
	},
	install(): Promise<boolean> {
		return promptPwaInstall();
	}
};
