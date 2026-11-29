/**
 * Progressive Web App (PWA) installation and display mode utility module.
 * Captures `beforeinstallprompt` event and detects standalone display mode.
 */

import { pwaStore } from '../stores/pwa.store.ts';
import type { PwaListener } from '../stores/pwa.store.ts';

export type { PwaListener };

export interface BeforeInstallPromptEvent extends Event {
	readonly platforms: string[];
	readonly userChoice: Promise<{
		outcome: 'accepted' | 'dismissed';
		platform: string;
	}>;
	prompt(): Promise<void>;
}

let deferredPrompt: BeforeInstallPromptEvent | null = null;
let isInstalledState = false;
let isInitialized = false;

/**
 * Checks whether the app is currently running in standalone (PWA) mode.
 */
export function isStandalone(): boolean {
	if (typeof window === 'undefined') return false;

	const isDisplayStandalone = window.matchMedia('(display-mode: standalone)').matches;
	const isIosStandalone = (window.navigator as unknown as { standalone?: boolean }).standalone === true;

	return isDisplayStandalone || isIosStandalone;
}

/**
 * Checks whether the app can currently be installed via a deferred install prompt.
 */
export function canInstallPwa(): boolean {
	return deferredPrompt !== null;
}

/**
 * Checks whether the app is installed or running in standalone mode.
 */
export function isPwaInstalled(): boolean {
	return isStandalone() || isInstalledState;
}

/** Publishes the current install state to the PWA store. */
function publish(): void {
	pwaStore.set({ installed: isPwaInstalled(), canInstall: canInstallPwa() });
}

/**
 * Initializes PWA install prompt listeners and detects current display mode.
 */
export function initPwa(): void {
	if (typeof window === 'undefined' || isInitialized) return;
	isInitialized = true;

	isInstalledState = isStandalone();
	publish();

	window.addEventListener('beforeinstallprompt', (e) => {
		// Prevent the default mini-infobar or banner
		e.preventDefault();
		deferredPrompt = e as BeforeInstallPromptEvent;
		publish();
	});

	window.addEventListener('appinstalled', () => {
		deferredPrompt = null;
		isInstalledState = true;
		publish();
	});

	// Listen for display mode changes (e.g. entering standalone)
	const mql = window.matchMedia('(display-mode: standalone)');
	mql.addEventListener('change', (e) => {
		isInstalledState = e.matches;
		publish();
	});

	// Register service worker if supported
	if ('serviceWorker' in navigator) {
		void navigator.serviceWorker.register('/service-worker.js').catch((err) => {
			console.warn('[PWA] ServiceWorker registration warning:', err);
		});
	}
}

/**
 * Prompts the user to install the PWA if a prompt is available.
 * Returns true if the user accepted the prompt.
 */
export async function promptPwaInstall(): Promise<boolean> {
	if (!deferredPrompt) {
		return false;
	}

	try {
		await deferredPrompt.prompt();
		const choice = await deferredPrompt.userChoice;
		const accepted = choice.outcome === 'accepted';
		if (accepted) {
			deferredPrompt = null;
			isInstalledState = true;
		}
		publish();
		return accepted;
	} catch (err) {
		console.warn('[PWA] Error prompting PWA installation:', err);
		return false;
	}
}

/**
 * Subscribes to PWA installation state changes.
 */
export function onPwaChange(listener: PwaListener): () => void {
	const unsubscribe = pwaStore.subscribe(({ installed, canInstall }) => listener(installed, canInstall), {
		immediate: false
	});
	listener(isPwaInstalled(), canInstallPwa());
	return unsubscribe;
}
