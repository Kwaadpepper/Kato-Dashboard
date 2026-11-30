import type { Temporal } from 'temporal-polyfill';
import type { ClientDefaultSettings } from './index.ts';
import type { IncidentId, StoredIncident } from './incident.type.ts';
import type { ProbeId, StoredProbe } from './probe.type.ts';
import type { NormalizedSource } from './source.type.ts';

/**
 * Domain snapshot of the dashboard state (pure domain types, no DTO serialization).
 */
export interface DashboardSnapshot {
	probes: StoredProbe[];
	incidents: StoredIncident[];
	sources: NormalizedSource[];
	lastUpdate: Temporal.Instant;
	defaultSettings: ClientDefaultSettings;
}

/**
 * Domain delta produced when monitored probes or incidents change.
 */
export interface DashboardDomainDelta {
	changed: StoredProbe[];
	removedProbeIds: ProbeId[];
	newIncidents: StoredIncident[];
	resolvedIncidentIds: IncidentId[];
	removedIncidentIds: IncidentId[];
	timestamp: Temporal.Instant;
}

/**
 * Pure domain stream event emitted by EventStreamService to subscribers.
 */
export type DashboardStreamEvent =
	| { type: 'init'; data: DashboardSnapshot }
	| { type: 'update'; data: DashboardDomainDelta }
	| { type: 'heartbeat'; data: Temporal.Instant };
