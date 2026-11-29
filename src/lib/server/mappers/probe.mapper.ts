import type { ProbeDTO } from '../../dtos/probe.dto.ts';
import type { StoredProbe } from '../../types/probe.type.ts';

/** Maps a domain StoredProbe into a JSON-safe ProbeDTO. */
export function toProbeDTO(probe: StoredProbe): ProbeDTO {
	return {
		id: probe.id,
		source: probe.source,
		...(probe.sourceInitials !== undefined ? { sourceInitials: probe.sourceInitials } : {}),
		name: probe.name,
		url: probe.url,
		status: probe.status,
		responseTime: probe.responseTime,
		uptime24h: probe.uptime24h,
		uptime7d: probe.uptime7d,
		lastCheck: probe.lastCheck.toString(),
		group: probe.group,
		criticality: probe.criticality,
		...(probe.downSince !== undefined ? { downSince: probe.downSince.toString() } : {})
	};
}
