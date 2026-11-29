import type { Criticality, ProbeStatus } from '../types/probe.type.ts';

/**
 * Wire DTO for a monitoring probe sent from server to client
 * (SSR hydration, SSE `init` / `update`).
 * Uses plain JSON primitives so domain Value Object brands stay strictly inside the domain.
 */
export type ProbeDTO = Readonly<{
	id: string;
	source: string;
	sourceInitials?: string;
	name: string;
	url: string;
	status: ProbeStatus;
	responseTime: number | null;
	uptime24h: number | null;
	uptime7d: number | null;
	lastCheck: string;
	group: string | null;
	criticality: Criticality;
	downSince?: string;
}>;
