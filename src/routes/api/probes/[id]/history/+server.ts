
import type { IncidentDTO } from '#lib/dtos';
import { getAdapterForProbe } from '#lib/server/adapter';
import {
	toApiErrorDTO,
	toProbeHistoryResponseDTO,
	toStoredIncident
} from '#lib/server/mappers';
import { getProbeHistoryRequest } from '#lib/server/requests/get-probe-history';
import { authService } from '#lib/server/services/auth';
import { dashboardService } from '#lib/server/services/dashboard';
import { sessionService } from '#lib/server/services/session';
import { historyStore } from '#lib/server/stores/history';
import { Temporal } from '#lib/server/utils/temporal';
import type { StoredIncident } from '#lib/types/incident.type';
import type { RequestHandler } from './$types';
/**
 * GET handler for fetching probe history.
 * Returns a ProbeHistoryResponseDTO from HistoryStore cache, the adapter, or DashboardService.
 * Requires authentication if enabled.
 */
export const GET: RequestHandler = async ({ params, cookies }) => {
	if (authService.isEnabled() && !sessionService.hasActiveSession(cookies)) {
		return Response.json(toApiErrorDTO('Unauthorized'), { status: 401 });
	}

	const validation = getProbeHistoryRequest(params);
	if (!validation.ok) {
		return Response.json(toApiErrorDTO('Invalid probe ID', validation.error), { status: 400 });
	}

	const probeId = validation.value.id;
	const now = Temporal.Now.instant();

	// 1. Check HistoryStore cache
	const cached = historyStore.get(probeId, now);
	if (cached) {
		return Response.json(toProbeHistoryResponseDTO(probeId, 'cache', cached));
	}

	let adapterIncidents: IncidentDTO[] = [];
	const adapter = getAdapterForProbe(probeId, dashboardService);

	// 2. Query adapter if unit history method is available
	if (adapter && typeof adapter.fetchProbeHistory === 'function') {
		try {
			adapterIncidents = await adapter.fetchProbeHistory(probeId);
		} catch (err) {
			console.warn(`[API History] Error fetching history for ${probeId}:`, err);
		}
	}

	// 3. Fallback / merge with live domain incidents from DashboardService
	const liveMatches = dashboardService.getIncidents().filter((i) => i.probeId === probeId);
	const mergedMap = new Map<string, StoredIncident>();
	for (const stored of liveMatches) {
		mergedMap.set(stored.id, stored);
	}
	for (const inc of adapterIncidents) {
		const stored = toStoredIncident(inc, now);
		mergedMap.set(stored.id, stored);
	}

	const storedIncidents = Array.from(mergedMap.values()).sort(
		(a, b) => b.startedAt.epochMilliseconds - a.startedAt.epochMilliseconds
	);

	// 4. Cache in HistoryStore (bounded + TTL-pruned, stored as Temporal domain objects)
	historyStore.set(probeId, storedIncidents, now);

	return Response.json(
		toProbeHistoryResponseDTO(probeId, adapter?.name ?? 'store', storedIncidents)
	);
};
