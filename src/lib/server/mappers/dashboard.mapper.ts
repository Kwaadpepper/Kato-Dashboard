import type {
	DashboardDeltaDTO,
	DashboardStateDTO,
	HeartbeatDTO,
	SSEEventDTO
} from '../../dtos/dashboard.dto.ts';
import type {
	DashboardDomainDelta,
	DashboardSnapshot,
	DashboardStreamEvent
} from '../../types/dashboard.type.ts';
import { Temporal } from '../../shared/temporal.ts';
import { toClientSettingsDTO } from './config.mapper.ts';
import { toIncidentDTO } from './incident.mapper.ts';
import { toProbeDTO } from './probe.mapper.ts';

/** Maps a domain DashboardSnapshot into a JSON-safe DashboardStateDTO. */
export function toDashboardStateDTO(snapshot: DashboardSnapshot): DashboardStateDTO {
	const sourceNames = snapshot.sources.map((s) => s.name);
	return {
		probes: snapshot.probes.map(toProbeDTO),
		incidents: snapshot.incidents.map(toIncidentDTO),
		lastUpdate: snapshot.lastUpdate.toString(),
		source: sourceNames.join(', ') || 'unknown',
		defaultSettings: toClientSettingsDTO(snapshot.defaultSettings)
	};
}

/** Maps a domain DashboardDomainDelta into a JSON-safe DashboardDeltaDTO. */
export function toDashboardDeltaDTO(delta: DashboardDomainDelta): DashboardDeltaDTO {
	return {
		changed: delta.changed.map(toProbeDTO),
		...(delta.removedProbeIds.length > 0 ? { removedProbeIds: delta.removedProbeIds } : {}),
		newIncidents: delta.newIncidents.map(toIncidentDTO),
		resolvedIncidentIds: delta.resolvedIncidentIds,
		...(delta.removedIncidentIds.length > 0
			? { removedIncidentIds: delta.removedIncidentIds }
			: {}),
		timestamp: delta.timestamp.toString()
	};
}

/** Builds an SSE `heartbeat` frame DTO. */
export function toHeartbeatDTO(now: Temporal.Instant = Temporal.Now.instant()): HeartbeatDTO {
	return {
		timestamp: now.toString()
	};
}

/** Maps a pure domain DashboardStreamEvent into a wire SSEEventDTO. */
export function toSSEEventDTO(event: DashboardStreamEvent): SSEEventDTO {
	switch (event.type) {
		case 'init':
			return { type: 'init', data: toDashboardStateDTO(event.data) };
		case 'update':
			return { type: 'update', data: toDashboardDeltaDTO(event.data) };
		case 'heartbeat':
			return { type: 'heartbeat', data: toHeartbeatDTO(event.data) };
	}
}
