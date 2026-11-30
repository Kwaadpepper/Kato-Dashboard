/** Default temporal slack when matching an approximate polled incident with an authoritative provider incident. */
export const INCIDENT_OVERLAP_SLACK_MS = 2 * 60 * 1000;

/**
 * Minimal structural contract shared by server `StoredIncident` (`Temporal.Instant`)
 * and client `NormalizedIncident` (ISO `string`) for pure overlap reconciliation.
 */
export interface IncidentOverlapLike {
	readonly id: string;
	readonly probeId: string;
	readonly type: string;
	readonly startedAt: string | { readonly epochMilliseconds: number };
	readonly resolvedAt: string | { readonly epochMilliseconds: number } | null;
}

/** Extracts epoch milliseconds from either a `Temporal.Instant` or an ISO timestamp string. */
export function incidentInstantMs(
	value: string | { readonly epochMilliseconds: number } | null | undefined
): number {
	if (value === null || value === undefined) return Number.NaN;
	return typeof value === 'string' ? Date.parse(value) : value.epochMilliseconds;
}

/**
 * Returns true when two incidents belong to the same probe and type and their active intervals
 * overlap within `slackMs` (handling open incidents as extending to +Infinity).
 */
export function incidentsOverlap(
	a: IncidentOverlapLike,
	b: IncidentOverlapLike,
	slackMs: number = INCIDENT_OVERLAP_SLACK_MS
): boolean {
	if (a.probeId !== b.probeId || a.type !== b.type) return false;
	const aStart = incidentInstantMs(a.startedAt);
	const bStart = incidentInstantMs(b.startedAt);
	const aEnd = a.resolvedAt === null ? Number.POSITIVE_INFINITY : incidentInstantMs(a.resolvedAt);
	const bEnd = b.resolvedAt === null ? Number.POSITIVE_INFINITY : incidentInstantMs(b.resolvedAt);
	return aStart <= bEnd + slackMs && aEnd >= bStart - slackMs;
}

/**
 * Merges authoritative (provider) incidents with fallback (polled/local) incidents.
 * Any fallback entry matching an authoritative id or overlapping an authoritative outage
 * for the same probe/type is dropped so the provider entry wins without duplication.
 * Result is sorted newest first.
 */
export function mergeAuthoritativeIncidents<T extends IncidentOverlapLike>(
	authoritative: readonly T[],
	fallback: readonly T[],
	slackMs: number = INCIDENT_OVERLAP_SLACK_MS
): T[] {
	const dedupedAuthoritative = new Map<string, T>();
	for (const inc of authoritative) {
		dedupedAuthoritative.set(inc.id, inc);
	}
	const authList = Array.from(dedupedAuthoritative.values());

	const keptFallback = fallback.filter(
		(fb) => !authList.some((auth) => auth.id === fb.id || incidentsOverlap(auth, fb, slackMs))
	);

	return [...authList, ...keptFallback].sort(
		(a, b) => incidentInstantMs(b.startedAt) - incidentInstantMs(a.startedAt)
	);
}
