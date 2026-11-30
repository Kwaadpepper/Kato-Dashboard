import type { ClientDefaultSettings } from '../types/index.ts';
import type { IncidentDTO } from './incident.dto.ts';
import type { ProbeDTO } from './probe.dto.ts';

/** Default client settings DTO exposed by the BFF server. */
export type ClientSettingsDTO = Readonly<ClientDefaultSettings>;

/** Full dashboard state snapshot DTO pushed during SSR hydration and SSE `init`. */
export type DashboardStateDTO = Readonly<{
	probes: readonly ProbeDTO[];
	incidents: readonly IncidentDTO[];
	lastUpdate: string;
	source: string;
	defaultSettings?: ClientSettingsDTO;
}>;

/** State delta DTO broadcast over SSE `update` on data changes. */
export type DashboardDeltaDTO = Readonly<{
	changed: readonly ProbeDTO[];
	removedProbeIds?: readonly string[];
	newIncidents: readonly IncidentDTO[];
	resolvedIncidentIds: readonly string[];
	removedIncidentIds?: readonly string[];
	timestamp: string;
}>;

/** SSE `heartbeat` frame DTO. */
export type HeartbeatDTO = Readonly<{
	timestamp: string;
}>;

/** Event names transported over the SSE connection. */
export type SSEEventType = 'init' | 'update' | 'heartbeat';

/** Discriminated union of Server-Sent Events DTOs. */
export type SSEEventDTO =
	| Readonly<{ type: 'init'; data: DashboardStateDTO }>
	| Readonly<{ type: 'update'; data: DashboardDeltaDTO }>
	| Readonly<{ type: 'heartbeat'; data: HeartbeatDTO }>;

/** SSR load DTO returned by `+layout.server.ts`. */
export type LayoutDataDTO = Readonly<{
	defaultSettings: ClientSettingsDTO;
}>;

/** SSR load DTO returned by `+page.server.ts`. */
export type DashboardPageDataDTO = Readonly<{
	initialState: DashboardStateDTO;
}>;
