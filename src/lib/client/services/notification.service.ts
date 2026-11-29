/**
 * Web Notification API service for Kato Dashboard.
 * Handles permission requests and dispatching notifications when probe
 * statuses change. Enabled flag lives in `stores/preferences.store.ts`.
 */
import type { NormalizedProbe, ProbeStatus, SupportedLocale } from '#lib/types';
import {
	getNotificationPermission,
	initNotifications,
	isNotificationEnabled,
	isNotificationSupported,
	notificationStore,
	NOTIFICATION_STORAGE_KEY,
	onNotificationChange
} from '../stores/preferences.store.ts';
import type {
	NotificationListener,
	NotificationPermissionState
} from '../stores/preferences.store.ts';

export {
	getNotificationPermission,
	initNotifications,
	isNotificationEnabled,
	isNotificationSupported,
	NOTIFICATION_STORAGE_KEY,
	onNotificationChange
};
export type { NotificationListener, NotificationPermissionState };

/**
 * Enables or disables desktop notifications, requesting permission if needed.
 * Returns true if notifications are active and permission is granted.
 */
export async function setNotificationEnabled(enabled: boolean): Promise<boolean> {
	if (!isNotificationSupported()) {
		notificationStore.set(false, { persist: false });
		return false;
	}

	let granted = false;
	if (enabled) {
		let perm = Notification.permission;
		if (perm === 'default') {
			try {
				const req = Notification.requestPermission();
				if (req && typeof (req as Promise<NotificationPermission>).then === 'function') {
					perm = await req;
				} else {
					perm = await new Promise<NotificationPermission>((resolve) => {
						Notification.requestPermission(resolve);
					});
				}
			} catch (err) {
				console.warn('[Notifications] Failed to request permission:', err);
				perm = Notification.permission;
			}
		}
		granted = perm === 'granted';
	}

	notificationStore.set(granted);
	return notificationStore.get();
}

/**
 * Toggles desktop notifications state.
 */
export async function toggleNotification(): Promise<boolean> {
	return setNotificationEnabled(!isNotificationEnabled());
}

export interface EmitNotificationOptions {
	locale?: SupportedLocale;
	onClick?: () => void;
}

/**
 * Dispatches a desktop notification when a probe transitions between states.
 */
export function emitProbeStatusNotification(
	probe: NormalizedProbe,
	oldStatus: ProbeStatus,
	newStatus: ProbeStatus,
	options?: EmitNotificationOptions
): Notification | null {
	if (!isNotificationSupported() || !isNotificationEnabled()) return null;
	if (Notification.permission !== 'granted') return null;

	const locale = options?.locale ?? 'en';
	const isFr = locale === 'fr';

	let title: string;
	if (newStatus === 'down') {
		title = isFr ? `🔴 ${probe.name} est DOWN` : `🔴 ${probe.name} is DOWN`;
	} else if (newStatus === 'up') {
		title = isFr ? `🟢 ${probe.name} est rétabli (UP)` : `🟢 ${probe.name} is restored (UP)`;
	} else if (newStatus === 'degraded') {
		title = isFr ? `🟡 ${probe.name} est dégradé` : `🟡 ${probe.name} is degraded`;
	} else {
		title = `${probe.name} : ${newStatus.toUpperCase()}`;
	}

	const bodyParts: string[] = [
		isFr
			? `Statut : ${oldStatus.toUpperCase()} ➔ ${newStatus.toUpperCase()}`
			: `Status: ${oldStatus.toUpperCase()} ➔ ${newStatus.toUpperCase()}`
	];

	if (probe.responseTime !== null && probe.responseTime !== undefined && probe.responseTime > 0) {
		bodyParts.push(`${probe.responseTime}ms`);
	}

	if (probe.url) {
		bodyParts.push(probe.url);
	}

	const body = bodyParts.join(' • ');

	try {
		const notif = new Notification(title, {
			body,
			icon: '/favicon.svg',
			tag: `kato-probe-${probe.id}`,
			silent: false
		});

		notif.onclick = () => {
			try {
				if (typeof window !== 'undefined') {
					window.focus();
				}
			} catch {}
			options?.onClick?.();
			notif.close();
		};

		// Auto-close notification after 8 seconds
		setTimeout(() => {
			try {
				notif.close();
			} catch {}
		}, 8000);

		return notif;
	} catch (err) {
		console.warn('[Notifications] Failed to instantiate Notification:', err);
		return null;
	}
}

/**
 * Dispatches a consolidated desktop notification when multiple probes change state simultaneously.
 */
export function emitMultipleStatusChangesNotification(
	count: number,
	options?: EmitNotificationOptions
): Notification | null {
	if (!isNotificationSupported() || !isNotificationEnabled()) return null;
	if (Notification.permission !== 'granted') return null;

	const locale = options?.locale ?? 'en';
	const isFr = locale === 'fr';

	const title = isFr
		? `⚠️ ${count} sondes ont changé d’état`
		: `⚠️ ${count} probes changed state`;
	const body = isFr
		? 'Mise à jour groupée du tableau de bord Kato'
		: 'Bulk status update in Kato Dashboard';

	try {
		const notif = new Notification(title, {
			body,
			icon: '/favicon.svg',
			tag: 'kato-mass-change',
			silent: false
		});

		notif.onclick = () => {
			try {
				if (typeof window !== 'undefined') {
					window.focus();
				}
			} catch {}
			options?.onClick?.();
			notif.close();
		};

		setTimeout(() => {
			try {
				notif.close();
			} catch {}
		}, 8000);

		return notif;
	} catch (err) {
		console.warn('[Notifications] Failed to instantiate Notification:', err);
		return null;
	}
}
