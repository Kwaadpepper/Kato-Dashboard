/**
 * Fullscreen API service for Kato Dashboard.
 * Enables toggling, entering, and exiting fullscreen mode.
 */
import { fullscreenStore } from '../stores/fullscreen.store.ts';
import type { FullscreenListener } from '../stores/fullscreen.store.ts';

export type { FullscreenListener };

/** Returns true if document is currently in fullscreen mode. */
export function isFullscreen(): boolean {
	if (typeof document === 'undefined') return false;
	return !!document.fullscreenElement;
}

/** Toggles fullscreen state (enters or exits). */
export async function toggleFullscreen(element?: HTMLElement): Promise<boolean> {
	if (typeof document === 'undefined') return false;

	try {
		if (document.fullscreenElement) {
			if (document.exitFullscreen) {
				await document.exitFullscreen();
			}
			fullscreenStore.set(false, { notify: false });
		} else {
			const target = element ?? document.documentElement;
			if (target.requestFullscreen) {
				await target.requestFullscreen();
			}
			fullscreenStore.set(true, { notify: false });
		}
	} catch (err) {
		console.warn('[Fullscreen] Error toggling fullscreen:', err);
		fullscreenStore.set(!!document.fullscreenElement, { notify: false });
	}

	fullscreenStore.notify();
	return fullscreenStore.get();
}

/** Requests fullscreen on target element or document. */
export async function enterFullscreen(element?: HTMLElement): Promise<boolean> {
	if (typeof document === 'undefined') return false;
	if (!document.fullscreenElement) {
		try {
			const target = element ?? document.documentElement;
			if (target.requestFullscreen) {
				await target.requestFullscreen();
			}
			fullscreenStore.set(true, { notify: false });
		} catch (err) {
			console.warn('[Fullscreen] Error entering fullscreen:', err);
		}
	}
	fullscreenStore.notify();
	return isFullscreen();
}

/** Exits fullscreen mode. */
export async function exitFullscreen(): Promise<boolean> {
	if (typeof document === 'undefined') return false;
	if (document.fullscreenElement) {
		try {
			if (document.exitFullscreen) {
				await document.exitFullscreen();
			}
			fullscreenStore.set(false, { notify: false });
		} catch (err) {
			console.warn('[Fullscreen] Error exiting fullscreen:', err);
		}
	}
	fullscreenStore.notify();
	return isFullscreen();
}

/** Subscribes to fullscreen state changes (also tracks `fullscreenchange`). */
export function onFullscreenChange(listener: FullscreenListener): () => void {
	const unsubscribe = fullscreenStore.subscribe(listener, { immediate: false });
	listener(isFullscreen());

	if (typeof document !== 'undefined') {
		const handler = (): void => {
			fullscreenStore.set(isFullscreen());
		};
		document.addEventListener('fullscreenchange', handler);
		return () => {
			unsubscribe();
			document.removeEventListener('fullscreenchange', handler);
		};
	}

	return unsubscribe;
}
