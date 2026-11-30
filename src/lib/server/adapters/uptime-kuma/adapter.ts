import * as z from 'zod';
import {
	incidentsOverlap,
	mergeAuthoritativeIncidents
} from '../../../domain/incidents/reconcile.ts';
import { INCIDENT_RETENTION_MS } from '../../../domain/incidents/retention.ts';
import type { IncidentId, StoredIncident } from '../../../types/incident.type.ts';
import {
	toProbeId,
	toProbeResponseTime,
	toProbeSource,
	toUptimePercentage,
	type ProbeId,
	type ProbeResponseTime,
	type ProbeStatus,
	type ProbeType,
	type StoredProbe,
	type UptimePercentage
} from '../../../types/probe.type.ts';
import type { Logger } from '../../services/logger.ts';
import { Temporal } from '../../../shared/temporal.ts';
import { AdapterRequestError, BaseMonitoringAdapter } from '../base.adapter.ts';
import {
	UPTIME_KUMA_DEFAULT_PREFIX,
	UPTIME_KUMA_INITIALS,
	UPTIME_KUMA_TYPE,
	type UptimeKumaConfig
} from './config.ts';
import {
	KUMA_STATUS_DOWN,
	KUMA_STATUS_MAINTENANCE,
	KUMA_STATUS_PENDING,
	KUMA_STATUS_UP,
	heartbeatsToIncidents,
	latestHeartbeat,
	type KumaHeartbeat
} from './heartbeats.ts';

/** Public status page API: monitor metadata grouped by public group. */
const kumaStatusPageSchema = z.object({
	publicGroupList: z.array(
		z.object({
			name: z.string(),
			monitorList: z.array(
				z.object({
					id: z.number(),
					name: z.string(),
					type: z.string().optional(),
					url: z.string().nullable().optional()
				})
			)
		})
	)
});

/** Public status page API: heartbeat history and 24h uptime ratios per monitor id. */
const kumaHeartbeatResponseSchema = z.object({
	heartbeatList: z.record(
		z.string(),
		z.array(
			z.object({
				status: z.number(),
				time: z.string(),
				msg: z.string().nullable().optional(),
				ping: z.number().nullable().optional()
			})
		)
	),
	uptimeList: z.record(z.string(), z.number().nullable()).optional()
});

interface StatusPageMonitor {
	readonly id: number;
	readonly name: string;
	readonly group: string | null;
	readonly url: string;
}

/** How often `/api/status-page/<slug>` (groups, names, urls) is refreshed. */
const STATUS_PAGE_MAPPING_TTL_MS = 10 * 60 * 1000;

/** Minimum interval before re-fetching the page metadata when an unknown monitor id appears. */
const UNKNOWN_MONITOR_REFRESH_COOLDOWN_MS = 60_000;

/**
 * Uptime Kuma adapter for Kato Dashboard.
 *
 * Uses the official public Status Page API (`/api/status-page/<slug>` and
 * `/api/status-page/heartbeat/<slug>`), which requires no credentials, works out of the box
 * on both Uptime Kuma v2 and v3, and provides groups, stable numeric IDs, status, latency,
 * 24h uptime, and exact heartbeat history for outages shorter than the polling interval.
 */
export class UptimeKumaAdapter extends BaseMonitoringAdapter {
	readonly type: ProbeType = UPTIME_KUMA_TYPE;
	readonly initials = UPTIME_KUMA_INITIALS;

	private readonly baseUrl: string;
	private readonly statusPageSlug: string;
	private readonly nowFn: () => Temporal.Instant;

	/** Monitors published on the status page: Kuma monitor id -> metadata. */
	private monitors = new Map<number, StatusPageMonitor>();
	private mappingFetchedAt = 0;

	/** Exact incidents derived from status page heartbeats, retained for 24h per probe. */
	private retainedIncidents = new Map<ProbeId, Map<IncidentId, StoredIncident>>();

	protected get defaultPrefix(): string {
		return UPTIME_KUMA_DEFAULT_PREFIX;
	}

	protected get defaultAdapterName(): string {
		return UPTIME_KUMA_TYPE;
	}

	constructor(
		config: UptimeKumaConfig,
		logger: Logger,
		now: () => Temporal.Instant = () => Temporal.Now.instant()
	) {
		super(config.id, logger.withContext('UptimeKuma'), config.pollInterval);
		this.baseUrl = config.baseUrl.replace(/\/+$/, '');
		this.statusPageSlug = config.statusPageSlug;
		this.nowFn = now;
	}

	async initialize(): Promise<void> {
		try {
			await this.refreshPageMetadata(this.nowFn());
			if (this.monitors.size === 0) {
				this.logger.warn(
					`Connected to ${this.baseUrl}, but status page "${this.statusPageSlug}" lists 0 monitors.`
				);
			} else {
				this.logger.info(
					`Connected to ${this.baseUrl} (status page "${this.statusPageSlug}"). Monitors found: ${this.monitors.size}`
				);
			}
		} catch (err: unknown) {
			if (err instanceof AdapterRequestError && err.status === 404) {
				this.logger.warn(
					`Status page "${this.statusPageSlug}" returned 404 on ${this.baseUrl} — check that the page exists and is published.`
				);
				return;
			}
			this.logger.warn(
				'Warning during initial validation:',
				err instanceof Error ? err.message : String(err)
			);
		}
	}

	/**
	 * Loads initial exact incidents (both active and resolved) from the status page before the
	 * first poll so DashboardService gets accurate `downSince` and recent outages on boot.
	 */
	override async fetchIncidents(since: Temporal.Instant): Promise<StoredIncident[]> {
		const memory = await super.fetchIncidents(since);
		const now = this.nowFn();
		try {
			await this.syncStatusPage(now);
		} catch (err: unknown) {
			this.logger.warn(
				'Failed to load initial incidents from status page:',
				err instanceof Error ? err.message : String(err)
			);
			return memory;
		}

		const sinceMs = since.epochMilliseconds;
		const remote: StoredIncident[] = [];
		for (const probeMap of this.retainedIncidents.values()) {
			for (const inc of probeMap.values()) {
				const endMs = inc.resolvedAt ? inc.resolvedAt.epochMilliseconds : now.epochMilliseconds;
				if (inc.startedAt.epochMilliseconds >= sinceMs || endMs >= sinceMs) {
					remote.push({ ...inc });
				}
			}
		}

		return mergeAuthoritativeIncidents(remote, memory);
	}

	async fetchProbes(): Promise<StoredProbe[]> {
		const now = this.nowFn();
		try {
			const { heartbeatList, uptimeList } = await this.syncStatusPage(now);

			const newProbesMap = new Map<ProbeId, StoredProbe>();
			const currentDownIds = new Set<ProbeId>();
			const useDefaultInitials = this.name === this.defaultAdapterName;

			for (const monitor of this.monitors.values()) {
				const probeId = toProbeId(this.idPrefix, monitor.id);
				const beats = heartbeatList[String(monitor.id)] ?? [];
				const latest = latestHeartbeat(beats);
				const status: ProbeStatus = latest ? this.mapStatus(latest.status) : 'pending';
				const responseTime: ProbeResponseTime | null =
					latest !== null && latest.ping !== null && latest.ping >= 0
						? toProbeResponseTime(latest.ping)
						: null;
				const rawUptime = uptimeList?.[`${monitor.id}_24`];
				const uptime24h: UptimePercentage | null =
					typeof rawUptime === 'number' &&
					Number.isFinite(rawUptime) &&
					rawUptime >= 0 &&
					rawUptime <= 1
						? toUptimePercentage(rawUptime * 100)
						: null;

				const openRetained = this.findOpenRetainedIncident(probeId);
				if (status === 'down' && openRetained) {
					this.downMonitors.set(probeId, {
						incidentId: openRetained.id,
						startedAt: openRetained.startedAt,
						probeName: monitor.name
					});
				} else {
					this.trackIncidentState(probeId, monitor.name, status, now);
				}

				if (status === 'down') currentDownIds.add(probeId);
				const downSince =
					status === 'down'
						? (openRetained?.startedAt ?? this.downMonitors.get(probeId)?.startedAt)
						: undefined;

				newProbesMap.set(probeId, {
					id: probeId,
					type: this.type,
					source: toProbeSource(this.name),
					...(useDefaultInitials ? { sourceInitials: this.initials } : {}),
					name: monitor.name,
					url: monitor.url,
					status,
					responseTime,
					uptime24h,
					uptime7d: null,
					lastCheck: latest ? latest.at : now,
					group: monitor.group,
					criticality: 'medium',
					...(downSince ? { downSince } : {})
				});
			}

			this.pruneRemovedDownMonitors(currentDownIds);
			this.purgeResolvedIncidents(now);
			this.cachedProbes = newProbesMap;

			return Array.from(this.cachedProbes.values());
		} catch (err: unknown) {
			if (err instanceof AdapterRequestError && err.isTimeout) {
				this.logger.warn('Timeout reached during polling, preserving last known state.');
			} else {
				this.logger.warn(
					'Network down or API error, preserving last known state:',
					err instanceof Error ? err.message : String(err)
				);
			}
			return Array.from(this.cachedProbes.values());
		}
	}

	/**
	 * Returns all resolved 24h incidents retained from status page heartbeats for active monitors.
	 * DashboardService.ingestMissedIncidents handles O(1) idempotence and refines polled entries.
	 */
	override async fetchMissedIncidents(): Promise<StoredIncident[]> {
		const resolved: StoredIncident[] = [];
		for (const [probeId, probeMap] of this.retainedIncidents) {
			if (this.cachedProbes.size > 0 && !this.cachedProbes.has(probeId)) continue;
			for (const inc of probeMap.values()) {
				if (inc.resolvedAt !== null) {
					resolved.push({ ...inc });
				}
			}
		}
		return resolved;
	}

	override async fetchProbeHistory(probeId: ProbeId): Promise<StoredIncident[]> {
		const exact = Array.from(this.retainedIncidents.get(probeId)?.values() ?? []);
		return mergeAuthoritativeIncidents(exact, this.getMemoryProbeHistory(probeId));
	}

	// ============================================================================
	// PROVIDER-SPECIFIC HELPERS
	// ============================================================================

	private async syncStatusPage(now: Temporal.Instant): Promise<{
		heartbeatList: Record<string, KumaHeartbeat[]>;
		uptimeList?: Record<string, number | null>;
	}> {
		const needsMappingRefresh =
			this.mappingFetchedAt === 0 ||
			now.epochMilliseconds - this.mappingFetchedAt > STATUS_PAGE_MAPPING_TTL_MS;

		const heartbeatPromise = this.fetchPublicJson(
			`/api/status-page/heartbeat/${encodeURIComponent(this.statusPageSlug)}`
		).then((raw) => kumaHeartbeatResponseSchema.parse(raw));

		let heartbeatData: z.infer<typeof kumaHeartbeatResponseSchema>;
		if (needsMappingRefresh) {
			const [, hb] = await Promise.all([this.refreshPageMetadata(now), heartbeatPromise]);
			heartbeatData = hb;
		} else {
			heartbeatData = await heartbeatPromise;
			const hasUnknownMonitor = Object.keys(heartbeatData.heartbeatList).some(
				(id) => !this.monitors.has(Number(id))
			);
			if (
				hasUnknownMonitor &&
				now.epochMilliseconds - this.mappingFetchedAt > UNKNOWN_MONITOR_REFRESH_COOLDOWN_MS
			) {
				await this.refreshPageMetadata(now);
			}
		}

		this.reconcileRetainedIncidents(heartbeatData.heartbeatList, now);
		return heartbeatData;
	}

	private async refreshPageMetadata(now: Temporal.Instant): Promise<void> {
		const raw = await this.fetchPublicJson(
			`/api/status-page/${encodeURIComponent(this.statusPageSlug)}`
		);
		const page = kumaStatusPageSchema.parse(raw);

		const nextMonitors = new Map<number, StatusPageMonitor>();
		for (const group of page.publicGroupList) {
			const groupName = group.name.trim() || null;
			for (const m of group.monitorList) {
				nextMonitors.set(m.id, {
					id: m.id,
					name: m.name,
					group: groupName,
					url: m.url?.trim() ?? ''
				});
			}
		}

		this.monitors = nextMonitors;
		this.mappingFetchedAt = now.epochMilliseconds;
	}

	private reconcileRetainedIncidents(
		heartbeatList: Record<string, KumaHeartbeat[]>,
		now: Temporal.Instant
	): void {
		const cutoffMs = now.epochMilliseconds - INCIDENT_RETENTION_MS;
		const activeProbeIds = new Set<ProbeId>();

		for (const monitor of this.monitors.values()) {
			const probeId = toProbeId(this.idPrefix, monitor.id);
			activeProbeIds.add(probeId);

			const beats = heartbeatList[String(monitor.id)] ?? [];
			const parsed = heartbeatsToIncidents(probeId, monitor.name, beats);

			let probeMap = this.retainedIncidents.get(probeId);
			if (!probeMap) {
				probeMap = new Map();
				this.retainedIncidents.set(probeId, probeMap);
			}

			for (const { incident, startTruncated } of parsed) {
				const endMs = incident.resolvedAt
					? incident.resolvedAt.epochMilliseconds
					: now.epochMilliseconds;
				if (endMs < cutoffMs) continue;

				const overlapping = Array.from(probeMap.values()).find(
					(existing) => existing.id === incident.id || incidentsOverlap(existing, incident)
				);

				// A window-truncated outage started before the oldest beat in the 100-beat slice:
				// preserve any earlier known start time rather than sliding startedAt forward.
				if (
					startTruncated &&
					overlapping &&
					overlapping.startedAt.epochMilliseconds < incident.startedAt.epochMilliseconds
				) {
					if (incident.resolvedAt !== null) {
						const durationSec = Math.max(
							1,
							Math.round(
								(incident.resolvedAt.epochMilliseconds - overlapping.startedAt.epochMilliseconds) /
									1000
							)
						);
						probeMap.set(overlapping.id, {
							...overlapping,
							probeName: monitor.name,
							resolvedAt: incident.resolvedAt,
							duration: Temporal.Duration.from({ seconds: durationSec }),
							...(incident.cause ? { cause: incident.cause } : {})
						});
					}
					continue;
				}

				if (overlapping && overlapping.id !== incident.id) {
					probeMap.delete(overlapping.id);
				}
				probeMap.set(incident.id, incident);
			}

			// If no open incident remains in the latest beats, drop any stale open retained entry
			// once the latest beat confirms the monitor is no longer DOWN.
			const latest = latestHeartbeat(beats);
			if (latest && latest.status !== KUMA_STATUS_DOWN && latest.status !== KUMA_STATUS_PENDING) {
				for (const [id, inc] of probeMap) {
					if (inc.resolvedAt === null) {
						const durationSec = Math.max(
							1,
							Math.round((latest.at.epochMilliseconds - inc.startedAt.epochMilliseconds) / 1000)
						);
						probeMap.set(id, {
							...inc,
							resolvedAt: latest.at,
							duration: Temporal.Duration.from({ seconds: durationSec })
						});
					}
				}
			}

			// Prune entries that fell outside the 24h rolling retention window
			for (const [id, inc] of probeMap) {
				if (inc.resolvedAt !== null && inc.resolvedAt.epochMilliseconds < cutoffMs) {
					probeMap.delete(id);
				}
			}
		}

		// Drop retained history for monitors removed from the status page
		for (const probeId of this.retainedIncidents.keys()) {
			if (!activeProbeIds.has(probeId)) {
				this.retainedIncidents.delete(probeId);
			}
		}
	}

	private findOpenRetainedIncident(probeId: ProbeId): StoredIncident | undefined {
		const probeMap = this.retainedIncidents.get(probeId);
		if (!probeMap) return undefined;
		for (const inc of probeMap.values()) {
			if (inc.resolvedAt === null) return inc;
		}
		return undefined;
	}

	/**
	 * Maps Uptime Kuma heartbeat status codes to Kato ProbeStatus:
	 * 0 -> down, 1 -> up, 2 -> pending, 3 -> maintenance
	 */
	private mapStatus(value: number): ProbeStatus {
		switch (value) {
			case KUMA_STATUS_UP:
				return 'up';
			case KUMA_STATUS_PENDING:
				return 'pending';
			case KUMA_STATUS_MAINTENANCE:
				return 'maintenance';
			case KUMA_STATUS_DOWN:
			default:
				return 'down';
		}
	}

	private async fetchPublicJson(path: string): Promise<unknown> {
		const response = await this.fetchWithTimeout(`${this.baseUrl}${path}`, {
			headers: { Accept: 'application/json' }
		});
		return response.json();
	}
}
