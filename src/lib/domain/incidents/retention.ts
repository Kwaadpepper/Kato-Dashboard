import type { NormalizedIncident } from '#lib/types';

/** Rolling retention window for resolved incidents (24h in ms) */
export const INCIDENT_RETENTION_MS = 24 * 60 * 60 * 1000;

/** Upper bound on resolved incidents to prevent unbounded memory growth */
export const MAX_RESOLVED_INCIDENTS = 1000;

/** Alias for client-side retention window */
export const CLIENT_INCIDENT_RETENTION_MS = INCIDENT_RETENTION_MS;

/** Alias for client-side resolved incident cap */
export const MAX_CLIENT_RESOLVED_INCIDENTS = MAX_RESOLVED_INCIDENTS;

/**
 * Merges incoming SSE incident deltas into the client incident list without mutating
 * existing entries, computes resolution duration, and prunes resolved incidents older
 * than the 24h rolling window (with a hard cap on resolved entries).
 */
export function mergeClientIncidents(
	current: readonly NormalizedIncident[],
	newIncidents: readonly NormalizedIncident[],
	resolvedIncidentIds: readonly string[],
	timestampIso: string,
	removedIncidentIds: readonly string[] = []
): NormalizedIncident[] {
	const nowMs = new Date(timestampIso).getTime();
	const cutoffMs = Number.isNaN(nowMs)
		? Date.now() - INCIDENT_RETENTION_MS
		: nowMs - INCIDENT_RETENTION_MS;
	const effectiveNowMs = Number.isNaN(nowMs) ? Date.now() : nowMs;

	const incidentMap = new Map<string, NormalizedIncident>(current.map((i) => [i.id, i]));

	for (const removedId of removedIncidentIds) {
		incidentMap.delete(removedId);
	}

	for (const newInc of newIncidents) {
		incidentMap.set(newInc.id, newInc);
	}

	for (const resolvedId of resolvedIncidentIds) {
		const existing = incidentMap.get(resolvedId);
		if (existing && existing.resolvedAt === null) {
			const startMs = new Date(existing.startedAt).getTime();
			const duration = Number.isNaN(startMs)
				? 1
				: Math.max(1, Math.round((effectiveNowMs - startMs) / 1000));
			incidentMap.set(resolvedId, {
				...existing,
				resolvedAt: timestampIso,
				duration
			});
		}
	}

	const active: NormalizedIncident[] = [];
	const resolved: NormalizedIncident[] = [];

	for (const inc of incidentMap.values()) {
		if (inc.resolvedAt === null) {
			active.push(inc);
		} else {
			const resolvedMs = new Date(inc.resolvedAt).getTime();
			if (Number.isNaN(resolvedMs) || resolvedMs >= cutoffMs) {
				resolved.push(inc);
			}
		}
	}

	if (resolved.length > MAX_RESOLVED_INCIDENTS) {
		resolved.sort(
			(a, b) => new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime()
		);
		resolved.length = MAX_RESOLVED_INCIDENTS;
	}

	return [...active, ...resolved].sort(
		(a, b) => new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime()
	);
}
