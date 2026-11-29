import {
	anonymizeStore,
	getNotificationPermission,
	initNotifications,
	initSound,
	isAnonymizeEnabled,
	isNotificationEnabled,
	isSoundEnabled,
	notificationStore,
	setAnonymizeEnabled,
	soundStore
} from './preferences.store.ts';
import type { NotificationPermissionState } from './preferences.store.ts';
import { createReactiveState } from './reactive.svelte.ts';
import { setSoundEnabled } from '../services/audio.service.ts';
import { setNotificationEnabled } from '../services/notification.service.ts';

const silent = { immediate: false };
const sound = createReactiveState<boolean>(isSoundEnabled, (n) =>
	soundStore.subscribe(n, silent)
);
const notifications = createReactiveState<boolean>(isNotificationEnabled, (n) =>
	notificationStore.subscribe(n, silent)
);
const permission = createReactiveState<NotificationPermissionState>(
	getNotificationPermission,
	(n) => notificationStore.subscribe(n, silent)
);
const anonymize = createReactiveState<boolean>(isAnonymizeEnabled, (n) =>
	anonymizeStore.subscribe(n, silent)
);

export const preferencesState = {
	get soundEnabled(): boolean {
		return sound.value;
	},
	get notificationsEnabled(): boolean {
		return notifications.value;
	},
	get notificationPermission(): NotificationPermissionState {
		return permission.value;
	},
	get anonymizeEnabled(): boolean {
		return anonymize.value;
	},
	setSoundEnabled(enabled: boolean): void {
		setSoundEnabled(enabled);
	},
	toggleSound(): void {
		setSoundEnabled(!sound.value);
	},
	setNotificationsEnabled(enabled: boolean): Promise<boolean> {
		return setNotificationEnabled(enabled);
	},
	toggleNotifications(): Promise<boolean> {
		return setNotificationEnabled(!notifications.value);
	},
	setAnonymizeEnabled(enabled: boolean): void {
		setAnonymizeEnabled(enabled);
	},
	toggleAnonymize(): void {
		setAnonymizeEnabled(!anonymize.value);
	},
	init(defaults?: { sound?: boolean; notifications?: boolean }): void {
		initSound(defaults?.sound);
		initNotifications(defaults?.notifications);
		sound.sync();
		notifications.sync();
		permission.sync();
		anonymize.sync();
	}
};
