import type { ProbeDTO } from '../../dtos/probe.dto.ts';
import { probeIdSchema, type StoredProbe } from '../../types/probe.type.ts';
import { Temporal, parseInstant } from '../utils/temporal.ts';

/** Maps an inbound ProbeDTO (adapter payload) into a domain StoredProbe. */
export function toStoredProbe(
	dto: ProbeDTO,
	now: Temporal.Instant = Temporal.Now.instant()
): StoredProbe {
	const { id, lastCheck, downSince, ...rest } = dto;
	return {
		...rest,
		id: probeIdSchema.parse(id),
		lastCheck: parseInstant(lastCheck, now),
		...(downSince !== undefined ? { downSince: parseInstant(downSince, now) } : {})
	};
}

/** Maps a domain StoredProbe into a JSON-safe ProbeDTO. */
export function toProbeDTO(probe: StoredProbe): ProbeDTO {
	const { lastCheck, downSince, ...rest } = probe;
	return {
		...rest,
		lastCheck: lastCheck.toString(),
		...(downSince !== undefined ? { downSince: downSince.toString() } : {})
	};
}
