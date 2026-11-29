import type { IncidentType } from '../types/incident.type.ts';

/**
 * Wire DTO for an incident sent from server to client
 * (SSR hydration, SSE `init` / `update`, and probe history REST API).
 */
export type IncidentDTO = Readonly<{
	id: string;
	probeId: string;
	probeName: string;
	type: IncidentType;
	startedAt: string;
	resolvedAt: string | null;
	duration: number | null;
	cause?: string;
}>;

/**
 * Response DTO returned by `GET /api/probes/[id]/history`.
 */
export type ProbeHistoryResponseDTO = Readonly<{
	probeId: string;
	source: string;
	incidents: readonly IncidentDTO[];
}>;
