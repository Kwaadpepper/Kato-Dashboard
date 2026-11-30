import type { DashboardDomainDelta, DashboardSnapshot } from '../../types/dashboard.type.ts';
import {
	toIncidentId,
	type IncidentId,
	type StoredIncident
} from '../../types/incident.type.ts';
import type { ProbeId, StoredProbe } from '../../types/probe.type.ts';
import { toSourceId } from '../../types/source.type.ts';
import { IncidentStore, incidentStore } from '../stores/incident.ts';
import { ProbeStore, probeStore } from '../stores/probe.ts';
import { SourceStore, sourceStore } from '../stores/source.ts';
import { Temporal } from '../../shared/temporal.ts';
import { configService, type ConfigService } from './config.ts';
import { logger, type Logger } from './logger.ts';

/** Rolling window duration for keeping resolved incidents in RAM (24h in ms) */
const INCIDENT_ROLLING_WINDOW_MS = 24 * 60 * 60 * 1000;

/**
 * Tolerance threshold for response time jitter (in ms).
 * Micro-fluctuations below this threshold do not trigger a delta event.
 */
const RESPONSE_TIME_JITTER_THRESHOLD_MS = 20;

/** Tolerance when matching a provider incident to one already tracked from polling. */
const MISSED_INCIDENT_SLACK_MS = 2 * 60 * 1000;

export type DeltaCallback = (delta: DashboardDomainDelta) => void;

/**
 * Pure domain service orchestrating dashboard state across ProbeStore, IncidentStore, and SourceStore.
 * Knows nothing about wire DTOs or HTTP/SSE serialization.
 */
export class DashboardService {
	private readonly probes: ProbeStore;
	private readonly incidents: IncidentStore;
	private readonly sources: SourceStore;
	private readonly config: Pick<ConfigService, 'getClientDefaults'>;
	private readonly logger: Logger;

	/** Timestamp of last update */
	private lastUpdate: Temporal.Instant = Temporal.Now.instant();

	/** Subscribers notified with domain deltas */
	private readonly subscribers: Set<DeltaCallback> = new Set();

	constructor(
		probes: ProbeStore = probeStore,
		incidents: IncidentStore = incidentStore,
		sources: SourceStore = sourceStore,
		log: Logger = logger,
		config: Pick<ConfigService, 'getClientDefaults'> = configService
	) {
		this.probes = probes;
		this.incidents = incidents;
		this.sources = sources;
		this.logger = log.withContext('DashboardService');
		this.config = config;
	}

	// ============================================================================
	// DOMAIN READS
	// ============================================================================

	/** Retrieves an individual domain probe by branded ProbeId. */
	getProbe(id: ProbeId): StoredProbe | undefined {
		return this.probes.get(id);
	}

	/** Returns a complete domain snapshot of the dashboard's current state. */
	getState(): DashboardSnapshot {
		return {
			probes: Array.from(this.probes.values()),
			incidents: this.getIncidents(),
			sources: Array.from(this.sources.values()),
			lastUpdate: this.lastUpdate,
			defaultSettings: this.config.getClientDefaults()
		};
	}

	/** Returns domain incidents within the 24-hour rolling window, newest first. */
	getIncidents(): StoredIncident[] {
		return Array.from(this.incidents.values()).sort(
			(a, b) => b.startedAt.epochMilliseconds - a.startedAt.epochMilliseconds
		);
	}

	/** Loads initial domain incidents (e.g. from adapter during startup). */
	loadInitialIncidents(incidents: StoredIncident[]): void {
		for (const inc of incidents) {
			if (!this.incidents.has(inc.id)) {
				this.incidents.set(inc.id, inc);
			}
		}
	}

	/**
	 * Ingests resolved incidents that occurred between two polls (never seen as DOWN).
	 * Incidents already known (same id, or overlapping a tracked incident of the same probe)
	 * are refined in place with the provider's more precise timestamps instead of duplicated.
	 *
	 * @returns The produced domain delta, or null if nothing new was added.
	 */
	ingestMissedIncidents(missed: StoredIncident[]): DashboardDomainDelta | null {
		const now = Temporal.Now.instant();
		const newIncidents: StoredIncident[] = [];

		for (const inc of missed) {
			if (inc.resolvedAt === null || this.incidents.has(inc.id)) continue;

			const overlapping = Array.from(this.incidents.values()).find(
				(local) =>
					local.probeId === inc.probeId &&
					local.type === inc.type &&
					local.startedAt.epochMilliseconds <=
						inc.resolvedAt!.epochMilliseconds + MISSED_INCIDENT_SLACK_MS &&
					(local.resolvedAt?.epochMilliseconds ?? Number.POSITIVE_INFINITY) >=
						inc.startedAt.epochMilliseconds - MISSED_INCIDENT_SLACK_MS
			);

			if (overlapping) {
				if (overlapping.resolvedAt !== null) {
					overlapping.startedAt = inc.startedAt;
					overlapping.resolvedAt = inc.resolvedAt;
					overlapping.duration = inc.duration;
					if (inc.cause) overlapping.cause = inc.cause;
				}
				continue;
			}

			this.incidents.set(inc.id, inc);
			newIncidents.push(inc);
		}

		if (newIncidents.length === 0) return null;

		this.purgeOldIncidents(now);
		this.lastUpdate = now;

		const delta: DashboardDomainDelta = {
			changed: [],
			removedProbeIds: [],
			newIncidents,
			resolvedIncidentIds: [],
			timestamp: now
		};
		this.notifySubscribers(delta);
		return delta;
	}

	// ============================================================================
	// DOMAIN UPDATES & DELTA DETECTION
	// ============================================================================

	/**
	 * Updates the domain stores with a new batch of probes.
	 *
	 * @returns The produced domain delta, or null if no significant changes occurred.
	 */
	updateProbes(probes: StoredProbe[], source?: string): DashboardDomainDelta | null {
		const effectiveSource = source || (probes.length > 0 ? probes[0].source : undefined);
		if (effectiveSource) {
			this.sources.add(toSourceId(effectiveSource), effectiveSource);
		}

		const now = Temporal.Now.instant();
		const changed: StoredProbe[] = [];
		const removedProbeIds: ProbeId[] = [];
		const newIncidents: StoredIncident[] = [];
		const resolvedIncidentIds: IncidentId[] = [];

		// - 0. Removal detection for target source ---------------
		const incomingIds = new Set(probes.map((p) => p.id));
		if (effectiveSource) {
			for (const [id, existingProbe] of this.probes) {
				const matchesSource =
					existingProbe.source === effectiveSource || id.startsWith(`${effectiveSource}:`);
				if (matchesSource && !incomingIds.has(id)) {
					this.probes.delete(id);
					removedProbeIds.push(id);

					for (const [incId, inc] of this.incidents) {
						if (inc.probeId === id) {
							if (inc.resolvedAt === null) {
								resolvedIncidentIds.push(incId);
							}
							this.incidents.delete(incId);
						}
					}
				}
			}
		}

		// - 1. Change detection -------------------------
		for (const rawIncoming of probes) {
			const incoming: StoredProbe = { ...rawIncoming };
			const existing = this.probes.get(incoming.id);

			if (!existing) {
				if (incoming.status === 'down' && !incoming.downSince) {
					incoming.downSince = now;
				}
				this.probes.set(incoming.id, incoming);
				changed.push(incoming);

				if (incoming.status === 'down' || incoming.status === 'degraded') {
					const targetType = incoming.status === 'down' ? 'down' : 'degraded';
					if (!this.hasOpenIncident(incoming.id, targetType)) {
						const incident = this.openIncident(incoming, now);
						this.incidents.set(incident.id, incident);
						newIncidents.push(incident);
					}
				}
				continue;
			}

			// Retain existing downSince if still down
			if (existing.status === 'down' && incoming.status === 'down') {
				incoming.downSince = existing.downSince ?? now;
			} else if (incoming.status === 'down' && existing.status !== 'down') {
				incoming.downSince = now;
			} else if (incoming.status !== 'down') {
				delete incoming.downSince;
			}

			const statusChanged = existing.status !== incoming.status;
			const responseTimeChanged = hasResponseTimeChanged(
				existing.responseTime,
				incoming.responseTime
			);
			const uptimeChanged =
				existing.uptime24h !== incoming.uptime24h || existing.uptime7d !== incoming.uptime7d;

			if (statusChanged || responseTimeChanged || uptimeChanged) {
				changed.push(incoming);
				this.probes.set(incoming.id, incoming);

				if (statusChanged) {
					const isIncomingProblem =
						incoming.status === 'down' || incoming.status === 'degraded';
					const wasExistingProblem =
						existing.status === 'down' || existing.status === 'degraded';

					if (isIncomingProblem) {
						if (wasExistingProblem) {
							const resolved = this.closeIncident(incoming.id, now);
							resolvedIncidentIds.push(...resolved);
						}
						const targetType = incoming.status === 'down' ? 'down' : 'degraded';
						if (!this.hasOpenIncident(incoming.id, targetType)) {
							const incident = this.openIncident(incoming, now);
							this.incidents.set(incident.id, incident);
							newIncidents.push(incident);
						}
					}

					if (!isIncomingProblem && wasExistingProblem) {
						const resolved = this.closeIncident(incoming.id, now);
						resolvedIncidentIds.push(...resolved);
					}
				}
			} else {
				this.probes.set(incoming.id, incoming);
			}
		}

		// - 2. Purge rolling window (resolved incidents > 24h) ---------
		this.purgeOldIncidents(now);

		// - 3. Update timestamp -------------------------
		this.lastUpdate = now;

		// - 4. No significant changes -> no delta ----------------
		if (
			changed.length === 0 &&
			removedProbeIds.length === 0 &&
			newIncidents.length === 0 &&
			resolvedIncidentIds.length === 0
		) {
			return null;
		}

		const delta: DashboardDomainDelta = {
			changed,
			removedProbeIds,
			newIncidents,
			resolvedIncidentIds,
			timestamp: now
		};

		// - 5. Notify subscribers ------------------------
		this.notifySubscribers(delta);

		return delta;
	}

	// ============================================================================
	// PUB/SUB
	// ============================================================================

	subscribe(callback: DeltaCallback): () => void {
		this.subscribers.add(callback);
		return () => {
			this.subscribers.delete(callback);
		};
	}

	getSubscriberCount(): number {
		return this.subscribers.size;
	}

	// ============================================================================
	// PRIVATE METHODS
	// ============================================================================

	private hasOpenIncident(probeId: ProbeId, type?: 'down' | 'degraded'): boolean {
		for (const incident of this.incidents.values()) {
			if (
				incident.probeId === probeId &&
				incident.resolvedAt === null &&
				(type === undefined || incident.type === type)
			) {
				return true;
			}
		}
		return false;
	}

	private openIncident(probe: StoredProbe, now: Temporal.Instant): StoredIncident {
		return {
			id: toIncidentId(probe.id, now),
			probeId: probe.id,
			probeName: probe.name,
			type: probe.status === 'down' ? 'down' : 'degraded',
			startedAt: now,
			resolvedAt: null,
			duration: null
		};
	}

	private closeIncident(probeId: ProbeId, now: Temporal.Instant): IncidentId[] {
		const resolved: IncidentId[] = [];

		for (const incident of this.incidents.values()) {
			if (incident.probeId === probeId && incident.resolvedAt === null) {
				const elapsedSec = Math.max(
					1,
					Math.round((now.epochMilliseconds - incident.startedAt.epochMilliseconds) / 1000)
				);
				incident.resolvedAt = now;
				incident.duration = Temporal.Duration.from({ seconds: elapsedSec });
				resolved.push(incident.id);
			}
		}

		return resolved;
	}

	private purgeOldIncidents(now: Temporal.Instant): void {
		const cutoffMs = now.epochMilliseconds - INCIDENT_ROLLING_WINDOW_MS;
		for (const [id, incident] of this.incidents) {
			if (incident.resolvedAt !== null && incident.resolvedAt.epochMilliseconds < cutoffMs) {
				this.incidents.delete(id);
			}
		}
	}

	private notifySubscribers(delta: DashboardDomainDelta): void {
		for (const cb of this.subscribers) {
			try {
				cb(delta);
			} catch (err) {
				this.logger.error('Error in subscriber callback:', err);
			}
		}
	}

	reset(): void {
		this.probes.clear();
		this.incidents.clear();
		this.sources.clear();
		this.subscribers.clear();
		this.lastUpdate = Temporal.Now.instant();
	}
}

function hasResponseTimeChanged(a: number | null, b: number | null): boolean {
	if (a === null && b === null) return false;
	if (a === null || b === null) return true;
	return Math.abs(a - b) > RESPONSE_TIME_JITTER_THRESHOLD_MS;
}

export const dashboardService = new DashboardService(probeStore, incidentStore, sourceStore);
