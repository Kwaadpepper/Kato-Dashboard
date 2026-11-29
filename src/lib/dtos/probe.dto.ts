import type {
	Criticality,
	ProbeResponseTime,
	ProbeSource,
	ProbeStatus,
	UptimePercentage
} from '../types/probe.type.ts';

/**
 * Wire DTO for a monitoring probe sent from server to client
 * (SSR hydration, SSE `init` / `update`).
 */
export type ProbeDTO = Readonly<{
	id: string;
	source: ProbeSource;
	sourceInitials?: string;
	name: string;
	url: string;
	status: ProbeStatus;
	responseTime: ProbeResponseTime | null;
	uptime24h: UptimePercentage | null;
	uptime7d: UptimePercentage | null;
	lastCheck: string;
	group: string | null;
	criticality: Criticality;
	downSince?: string;
}>;
