/**
 * Preferences store: sound, desktop notifications and privacy (anonymize) flags.
 * Pure state + persistence. Audio playback lives in `audio.service.ts`,
 * notification emission in `notification.service.ts`.
 */
import { createPersistedStore } from './create-persisted-store.ts';

const parseBoolean = (raw: string): boolean => raw === 'true';

export const SOUND_STORAGE_KEY = 'kato-sound-enabled';
export const NOTIFICATION_STORAGE_KEY = 'kato-notifications-enabled';
export const ANONYMIZE_STORAGE_KEY = 'kato-anonymize-enabled';

export type NotificationPermissionState = NotificationPermission | 'unsupported';

export const soundStore = createPersistedStore<boolean>({
	label: 'Sounds',
	key: SOUND_STORAGE_KEY,
	fallback: false,
	parse: parseBoolean
});

export const notificationStore = createPersistedStore<boolean>({
	label: 'Notifications',
	key: NOTIFICATION_STORAGE_KEY,
	fallback: false,
	parse: parseBoolean
});

export const anonymizeStore = createPersistedStore<boolean>({
	label: 'Anonymize',
	key: ANONYMIZE_STORAGE_KEY,
	fallback: false,
	parse: parseBoolean
});

/**
 * Reads the persisted flag (updating state), falling back to BFF default
 * then to the last known in-memory state. Server-side returns BFF default.
 */
function resolveFlag(store: typeof soundStore, bffDefault?: boolean): boolean {
	if (typeof window === 'undefined') return bffDefault ?? false;
	const stored = store.readStored();
	if (stored !== undefined) {
		store.set(stored, { persist: false, notify: false });
	} else if (typeof bffDefault === 'boolean') {
		store.set(bffDefault, { persist: false, notify: false });
	}
	return store.get();
}

// ---- Sound ---------------------------------------------------------------

/** Checks whether audio notifications are enabled (localStorage or BFF default). */
export function isSoundEnabled(bffDefault?: boolean): boolean {
	return resolveFlag(soundStore, bffDefault);
}

/** Initializes sound state considering BFF default setting. */
export function initSound(bffDefault?: boolean): boolean {
	return isSoundEnabled(bffDefault);
}

/** Stores the sound flag and notifies subscribers (no audio unlock: see audio.service). */
export function storeSoundEnabled(enabled: boolean): void {
	soundStore.set(enabled);
}

/** Subscribes to sound state changes. */
export function onSoundChange(listener: (enabled: boolean) => void): () => void {
	return soundStore.subscribe(() => listener(isSoundEnabled()));
}

// ---- Notifications ------------------------------------------------------

/** Checks if the Web Notifications API is supported in the current environment. */
export function isNotificationSupported(): boolean {
	return typeof window !== 'undefined' && 'Notification' in window;
}

/** Retrieves the current notification permission or 'unsupported' (SSR/non-browser). */
export function getNotificationPermission(): NotificationPermissionState {
	if (!isNotificationSupported()) return 'unsupported';
	return Notification.permission;
}

/** Checks whether desktop notifications are enabled by the user (localStorage or BFF default). */
export function isNotificationEnabled(bffDefault?: boolean): boolean {
	return resolveFlag(notificationStore, bffDefault);
}

/** Initializes notification state considering BFF default setting. */
export function initNotifications(bffDefault?: boolean): boolean {
	return isNotificationEnabled(bffDefault);
}

export type NotificationListener = (
	enabled: boolean,
	permission: NotificationPermissionState
) => void;

/** Subscribes to notification state changes (enabled and permission). */
export function onNotificationChange(listener: NotificationListener): () => void {
	return notificationStore.subscribe(
		() => listener(isNotificationEnabled(), getNotificationPermission())
	);
}

// ---- Anonymize ----------------------------------------------------------

let hasExplicitOverride = false;
let lastSeenSearch: string | null = null;

/**
 * Checks whether privacy / screenshot anonymization mode is active.
 * Supports `?anonymize=1` URL parameter or `localStorage` persistence,
 * while allowing interactive toggling via `setAnonymizeEnabled` / `toggleAnonymize`.
 */
export function isAnonymizeEnabled(): boolean {
	if (typeof window === 'undefined') return anonymizeStore.get();

	const setState = (value: boolean): boolean => {
		anonymizeStore.set(value, { persist: false, notify: false });
		return value;
	};

	try {
		const currentSearch = window.location?.search ?? '';
		if (currentSearch !== lastSeenSearch) {
			lastSeenSearch = currentSearch;
			const urlFlag = new URLSearchParams(currentSearch).get('anonymize');
			if (urlFlag === '1' || urlFlag === 'true') {
				hasExplicitOverride = true;
				return setState(true);
			}
			if (urlFlag === '0' || urlFlag === 'false') {
				hasExplicitOverride = true;
				return setState(false);
			}
		}
	} catch {
		// Ignore URL parsing errors
	}

	if (hasExplicitOverride) return anonymizeStore.get();

	const stored = anonymizeStore.readStored();
	if (stored !== undefined) return setState(stored);
	return anonymizeStore.get();
}

/** Enables or disables anonymization mode and notifies subscribers. */
export function setAnonymizeEnabled(enabled: boolean): void {
	hasExplicitOverride = true;
	if (typeof window !== 'undefined') {
		try {
			lastSeenSearch = window.location?.search ?? '';
		} catch {
			// Ignore location access errors
		}
	}
	anonymizeStore.set(enabled);
}

/** Toggles anonymization mode and returns the new state. */
export function toggleAnonymize(): boolean {
	const next = !isAnonymizeEnabled();
	setAnonymizeEnabled(next);
	return next;
}

/** Subscribes to anonymization state changes. */
export function onAnonymizeChange(listener: (enabled: boolean) => void): () => void {
	return anonymizeStore.subscribe(() => listener(isAnonymizeEnabled()));
}
