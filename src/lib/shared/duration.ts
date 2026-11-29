import { t } from '../i18n/index.ts';
import type { SupportedLocale } from '#lib/types';

/**
 * Formats a duration in seconds compactly.
 * Examples: "45s", "3m 12s", "2h 15m", "1d 4h" (EN) or "1j 4h" (FR).
 */
export function formatDurationCompact(seconds: number, locale: SupportedLocale = 'en'): string {
	if (!seconds || seconds <= 0) return '0s';

	const sec = Math.floor(seconds);
	if (sec < 60) return `${sec}s`;

	const minutes = Math.floor(sec / 60);
	const remainingSec = sec % 60;

	if (minutes < 60) {
		return remainingSec > 0 ? `${minutes}m ${remainingSec}s` : `${minutes}m`;
	}

	const hours = Math.floor(minutes / 60);
	const remainingMin = minutes % 60;

	if (hours < 24) {
		return remainingMin > 0 ? `${hours}h ${remainingMin}m` : `${hours}h`;
	}

	const days = Math.floor(hours / 24);
	const remainingHours = hours % 24;
	const dayUnit = locale === 'fr' ? 'j' : 'd';
	return remainingHours > 0 ? `${days}${dayUnit} ${remainingHours}h` : `${days}${dayUnit}`;
}

/**
 * Formats elapsed duration since startedAt concisely.
 * Examples: "2m 14s", "1h 05m 12s", "1d 3h 10m" (EN) or "1j 3h 10m" (FR).
 */
export function formatIncidentDuration(
	startedAt: string,
	currentMs = Date.now(),
	locale: SupportedLocale = 'en'
): string {
	if (!startedAt) return '0s';
	const startMs = new Date(startedAt).getTime();
	if (isNaN(startMs)) return '0s';
	const diffSec = Math.max(0, Math.floor((currentMs - startMs) / 1000));
	const days = Math.floor(diffSec / 86400);
	const hours = Math.floor((diffSec % 86400) / 3600);
	const mins = Math.floor((diffSec % 3600) / 60);
	const secs = diffSec % 60;
	const dayUnit = locale === 'fr' ? 'j' : 'd';

	if (days > 0) return `${days}${dayUnit} ${hours}h ${mins}m`;
	if (hours > 0) return `${hours}h ${mins}m ${secs}s`;
	return `${mins}m ${secs}s`;
}

/**
 * Formats an ISO date into relative readable time and day.
 * Examples: "Today at 14:30", "Yesterday at 22:15", "09/19 at 14:30" (EN)
 * or "Aujourd'hui à 14:30", "Hier à 22:15", "19/09 à 14:30" (FR).
 */
export function formatEventDateTime(
	isoString: string,
	nowInput: Date | number = Date.now(),
	locale: SupportedLocale = 'en'
): string {
	if (!isoString) return '-';

	const date = new Date(isoString);
	if (isNaN(date.getTime())) return '-';

	const now = typeof nowInput === 'number' ? new Date(nowInput) : nowInput;
	const isToday =
		date.getDate() === now.getDate() &&
		date.getMonth() === now.getMonth() &&
		date.getFullYear() === now.getFullYear();

	const yesterday = new Date(now);
	yesterday.setDate(now.getDate() - 1);
	const isYesterday =
		date.getDate() === yesterday.getDate() &&
		date.getMonth() === yesterday.getMonth() &&
		date.getFullYear() === yesterday.getFullYear();

	const timeStr = date.toLocaleTimeString([], {
		hour: '2-digit',
		minute: '2-digit',
		hour12: false
	});

	if (isToday) return t('history.todayAt', { time: timeStr }, locale);
	if (isYesterday) return t('history.yesterdayAt', { time: timeStr }, locale);

	const day = String(date.getDate()).padStart(2, '0');
	const month = String(date.getMonth() + 1).padStart(2, '0');
	return t('history.dateAt', { day, month, time: timeStr }, locale);
}
