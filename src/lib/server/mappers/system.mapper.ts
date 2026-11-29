import type {
	ApiErrorDTO,
	HealthCheckResponseDTO,
	LoginActionErrorDTO
} from '../../dtos/system.dto.ts';
import type { DashboardSnapshot } from '../../types/dashboard.type.ts';
import { Temporal } from '../../shared/temporal.ts';
import type { ValidationError } from '../../shared/result.ts';

/** Maps a domain DashboardSnapshot into a `GET /api/health` response DTO. */
export function toHealthCheckResponseDTO(
	snapshot: DashboardSnapshot,
	now: Temporal.Instant = Temporal.Now.instant()
): HealthCheckResponseDTO {
	const sourceNames = snapshot.sources.map((s) => s.name);
	return {
		status: 'ok',
		probes: snapshot.probes.length,
		source: sourceNames.join(', ') || 'unknown',
		lastUpdate: snapshot.lastUpdate.toString(),
		timestamp: now.toString()
	};
}

/** Builds a standardized JSON error DTO for API endpoints. */
export function toApiErrorDTO(error: string, details?: ValidationError): ApiErrorDTO {
	return details ? { error, details } : { error };
}

/** Builds a standardized form action error DTO for `/login`. */
export function toLoginActionErrorDTO(errors?: ValidationError): LoginActionErrorDTO {
	return errors ? { error: true, errors } : { error: true };
}
