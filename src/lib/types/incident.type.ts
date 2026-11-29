import type { Temporal } from 'temporal-polyfill';
import * as z from 'zod';
import type { Brand } from './brand.type.ts';
import type { ProbeId } from './probe.type.ts';

export type IncidentType = 'down' | 'degraded';

/** Unique incident identifier (e.g. "inc:ur:7849102:1726738800") */
export type IncidentId = Brand<string, 'IncidentId'>;

export const incidentIdSchema = z
	.string()
	.regex(/^[^:]+:.+$/)
	.refine((_): _ is IncidentId => true);

/**
 * Domain incident model stored in IncidentStore & HistoryStore using branded IDs and Temporal.
 */
export interface StoredIncident {
	id: IncidentId;
	probeId: ProbeId;
	probeName: string;
	type: IncidentType;
	startedAt: Temporal.Instant;
	resolvedAt: Temporal.Instant | null;
	duration: Temporal.Duration | null;
	cause?: string;
}

/**
 * Domain result representing the resolved 24h incident history for a single probe.
 */
export interface ProbeHistory {
	probeId: ProbeId;
	source: string;
	incidents: StoredIncident[];
}

/** Generates and validates a canonical IncidentId for a probe at a given Temporal.Instant. */
export function toIncidentId(probeId: ProbeId, timestamp: Temporal.Instant): IncidentId {
	return incidentIdSchema.parse(`inc:${probeId}:${timestamp.epochMilliseconds}`);
}
