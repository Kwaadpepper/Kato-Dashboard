import type { IncidentDTO, ProbeHistoryResponseDTO } from '../../dtos/incident.dto.ts';
import { incidentIdSchema, type StoredIncident } from '../../types/incident.type.ts';
import { probeIdSchema, type ProbeId } from '../../types/probe.type.ts';
import { Temporal, parseInstant } from '../utils/temporal.ts';

/** Maps an inbound IncidentDTO (adapter payload) into a domain StoredIncident. */
export function toStoredIncident(
	dto: IncidentDTO,
	now: Temporal.Instant = Temporal.Now.instant()
): StoredIncident {
	const { id, probeId, startedAt, resolvedAt, duration, ...rest } = dto;
	return {
		...rest,
		id: incidentIdSchema.parse(id),
		probeId: probeIdSchema.parse(probeId),
		startedAt: parseInstant(startedAt, now),
		resolvedAt: resolvedAt !== null ? parseInstant(resolvedAt, now) : null,
		duration:
			duration !== null ? Temporal.Duration.from({ seconds: Math.max(0, Math.round(duration)) }) : null
	};
}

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

/** Maps domain probe history into a `GET /api/probes/[id]/history` response DTO. */
export function toProbeHistoryResponseDTO(
	probeId: ProbeId,
	source: string,
	incidents: StoredIncident[]
): ProbeHistoryResponseDTO {
	return {
		probeId,
		source,
		incidents: incidents.map(toIncidentDTO)
	};
}
