import type { ClientDefaultSettings } from '../types/index.ts';
import type { IncidentDTO } from './incident.dto.ts';
import type { ProbeDTO } from './probe.dto.ts';

/** Default client settings DTO exposed by the BFF server. */
export type ClientSettingsDTO = ClientDefaultSettings;

/** Full dashboard state snapshot DTO pushed during SSR hydration and SSE `init`. */
export interface DashboardStateDTO {
	probes: ProbeDTO[];
	incidents: IncidentDTO[];
	lastUpdate: string;
	source: string;
	defaultSettings?: ClientSettingsDTO;
}

/** State delta DTO broadcast over SSE `update` on data changes. */
export interface DashboardDeltaDTO {
	changed: ProbeDTO[];
	removedProbeIds?: string[];
	newIncidents: IncidentDTO[];
	resolvedIncidentIds: string[];
	timestamp: string;
}

/** SSE `heartbeat` frame DTO. */
export interface HeartbeatDTO {
	timestamp: string;
}

/** Event names transported over the SSE connection. */
export type SSEEventType = 'init' | 'update' | 'heartbeat';

/** Discriminated union of Server-Sent Events DTOs. */
export type SSEEventDTO =
	| { type: 'init'; data: DashboardStateDTO }
	| { type: 'update'; data: DashboardDeltaDTO }
	| { type: 'heartbeat'; data: HeartbeatDTO };

/** SSR load DTO returned by `+layout.server.ts`. */
export interface LayoutDataDTO {
	defaultSettings: ClientSettingsDTO;
}

/** SSR load DTO returned by `+page.server.ts`. */
export interface DashboardPageDataDTO {
	initialState: DashboardStateDTO;
}
