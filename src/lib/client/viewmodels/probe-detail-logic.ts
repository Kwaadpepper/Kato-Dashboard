import type { NormalizedIncident, NormalizedProbe, SupportedLocale } from '#lib/types';
import { mergeAuthoritativeIncidents } from '../../domain/incidents/reconcile.ts';
import { anonymizeIncidentCause, getAnonymousBlueprint } from '../../domain/probes/anonymize.ts';
import { formatDurationCompact } from '../../shared/duration.ts';

/**
 * Merges local real-time (SSE) incidents of a probe with the server history.
 * Authoritative server entries supersede overlapping local entries. Result is sorted newest first.
 */
export function mergeProbeDetailIncidents(
	probe: NormalizedProbe | null,
	sseIncidents: NormalizedIncident[],
	serverIncidents: NormalizedIncident[] | null | undefined,
	isAnonymized: boolean
): NormalizedIncident[] {
	if (!probe) return [];
	const base = sseIncidents
		.filter((i) => i.probeId === probe.id)
		.map((inc) => ({ ...inc, probeName: probe.name }));
	if (!serverIncidents || serverIncidents.length === 0) return base;

	const blueprint = getAnonymousBlueprint(probe.id);
	const normalizedServer = serverIncidents.map((inc) => {
		const cause = isAnonymized ? anonymizeIncidentCause(inc.cause, blueprint) : inc.cause;
		return {
			...inc,
			probeName: probe.name,
			...(cause !== undefined ? { cause } : {})
		};
	});

	return mergeAuthoritativeIncidents(normalizedServer, base);
}

/** Formats how long a probe has been down; `recentLabel` is used when unknown. */
export function formatDownDuration(
	downSince: string | undefined,
	nowMs: number,
	locale: SupportedLocale,
	recentLabel: string
): string {
	if (!downSince) return recentLabel;
	const diffSec = Math.max(0, Math.floor((nowMs - new Date(downSince).getTime()) / 1000));
	return formatDurationCompact(diffSec, locale);
}

/** Tailwind classes of a 24h availability slot (kept as statuses palette). */
export function getSlotBgClass(status: string): string {
	switch (status) {
		case 'down':
			return 'bg-error hover:bg-error/80';
		case 'degraded':
			return 'bg-warning hover:bg-warning/80';
		case 'paused':
			return 'bg-base-content/30 hover:bg-base-content/40';
		case 'up':
		default:
			return 'bg-success hover:bg-success/80';
	}
}
