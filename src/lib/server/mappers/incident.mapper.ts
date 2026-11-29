import type { IncidentDTO, ProbeHistoryResponseDTO } from '../../dtos/incident.dto.ts';
import type { ProbeHistory, StoredIncident } from '../../types/incident.type.ts';

/** Maps a domain StoredIncident into a JSON-safe IncidentDTO. */
export function toIncidentDTO(incident: StoredIncident): IncidentDTO {
	const { startedAt, resolvedAt, duration, ...rest } = incident;
	return {
		...rest,
		startedAt: startedAt.toString(),
		resolvedAt: resolvedAt !== null ? resolvedAt.toString() : null,
		duration: duration !== null ? Math.round(duration.total({ unit: 'seconds' })) : null
	};
}

/** Maps a domain ProbeHistory into a `GET /api/probes/[id]/history` response DTO. */
export function toProbeHistoryResponseDTO(history: ProbeHistory): ProbeHistoryResponseDTO {
	return {
		probeId: history.probeId,
		source: history.source,
		incidents: history.incidents.map(toIncidentDTO)
	};
}
