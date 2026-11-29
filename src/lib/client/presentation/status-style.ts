import type { ProbeStatus, SupportedLocale } from '#lib/types';
import { t } from '../../i18n/index.ts';

/**
 * Visual styling classes for a given probe status.
 */
export interface StatusStyle {
	/** Solid Tailwind background class for status dots (e.g. 'bg-emerald-500') */
	dotBgClass: string;
	/** Tailwind text class (e.g. 'text-emerald-400') */
	textClass: string;
}

/**
 * Official status-to-style mapping for Kato Dashboard.
 */
export const STATUS_STYLES: Record<ProbeStatus, StatusStyle> = {
	up: {
		dotBgClass: 'bg-emerald-500',
		textClass: 'text-emerald-400'
	},
	down: {
		dotBgClass: 'bg-red-500',
		textClass: 'text-red-400'
	},
	degraded: {
		dotBgClass: 'bg-amber-500',
		textClass: 'text-amber-400'
	},
	paused: {
		dotBgClass: 'bg-slate-500',
		textClass: 'text-slate-400'
	},
	pending: {
		dotBgClass: 'bg-blue-500',
		textClass: 'text-blue-400'
	},
	maintenance: {
		dotBgClass: 'bg-violet-500',
		textClass: 'text-violet-400'
	}
};

/**
 * Returns the translated status label based on current active locale or an explicit locale.
 */
export function getStatusLabel(status: ProbeStatus, locale?: SupportedLocale): string {
	return t(`status.${status}`, undefined, locale);
}
