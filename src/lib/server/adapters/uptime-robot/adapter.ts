import * as z from 'zod';
import { toIncidentId, type StoredIncident } from '../../../types/incident.type.ts';
import {
	toProbeId,
	toProbeSource,
	type ProbeId,
	type ProbeStatus,
	type StoredProbe
} from '../../../types/probe.type.ts';
import type { Logger } from '../../services/logger.ts';
import { Temporal, parseInstant } from '../../../shared/temporal.ts';
import { AdapterRequestError, BaseMonitoringAdapter } from '../base.adapter.ts';
import {
	UPTIME_ROBOT_DEFAULT_PREFIX,
	UPTIME_ROBOT_INITIALS,
	UPTIME_ROBOT_TYPE,
	type UptimeRobotConfig
} from './config.ts';

/** Zod schema for a monitor returned by Uptime Robot REST API v3 (GET /monitors). */
const urMonitorSchema = z.object({
	id: z.union([z.number(), z.string()]),
	friendly_name: z.string().optional(),
	friendlyName: z.string().optional(),
	name: z.string().optional(),
	url: z.string().optional(),
	type: z.union([z.number(), z.string()]).optional(),
	status: z.union([z.number(), z.string()]),
	interval: z.number().optional(),
	create_datetime: z.string().optional(),
	createDateTime: z.string().optional()
});

type URMonitor = z.infer<typeof urMonitorSchema>;

/** Zod schema for an incident returned by Uptime Robot REST API v3 (GET /incidents). */
const urIncidentSchema = z.object({
	id: z.union([z.number(), z.string()]),
	status: z.string().optional(),
	type: z.string().optional(),
	cause: z.union([z.number(), z.string()]).optional(),
	reason: z.string().optional(),
	monitor: z.object({
		id: z.union([z.number(), z.string()]),
		friendlyName: z.string().optional()
	}),
	startedAt: z.string(),
	resolvedAt: z.string().nullable().optional(),
	duration: z.number().nullable().optional()
});

type URIncident = z.infer<typeof urIncidentSchema>;

/** Overlap kept when polling /incidents so outages straddling two checks are never lost. */
const INCIDENT_LOOKBACK_MS = 10 * 60 * 1000;
const INCIDENT_MAX_PAGES = 10;

const urPaginationSchema = z.object({
	next_cursor: z.string().optional(),
	has_more: z.boolean().optional(),
	total: z.number().optional(),
	total_monitors: z.number().optional()
});

function urResponseSchema<T extends z.ZodTypeAny>(dataSchema: T) {
	return z.object({
		data: dataSchema.optional(),
		pagination: urPaginationSchema.optional(),
		error: z.object({ message: z.string() }).optional()
	});
}

const urMonitorsResponseSchema = urResponseSchema(z.array(urMonitorSchema));
const urIncidentsResponseSchema = urResponseSchema(z.array(urIncidentSchema));

/**
 * Uptime Robot v3 adapter for Kato Dashboard.
 * Maps raw REST v3 payloads directly into domain StoredProbe / StoredIncident models.
 */
export class UptimeRobotAdapter extends BaseMonitoringAdapter {
	readonly type = UPTIME_ROBOT_TYPE;
	readonly initials = UPTIME_ROBOT_INITIALS;

	private readonly apiKey: string;
	private readonly baseUrl: string;

	protected get defaultPrefix(): string {
		return UPTIME_ROBOT_DEFAULT_PREFIX;
	}

	protected get defaultAdapterName(): string {
		return UPTIME_ROBOT_TYPE;
	}

	constructor(config: UptimeRobotConfig, logger: Logger) {
		super(config.id, logger.withContext('UptimeRobot'), config.pollInterval);
		this.apiKey = config.apiKey;
		this.baseUrl = config.baseUrl;
	}

	async initialize(): Promise<void> {
		try {
			const res = await this.request('/monitors?per_page=1', urMonitorsResponseSchema);
			const total =
				res.pagination?.total ??
				res.pagination?.total_monitors ??
				(res.pagination?.has_more ? '>= 1' : res.data?.length ?? 0);
			this.logger.info(`API key validated. Total monitors found: ${total}`);
		} catch (err: unknown) {
			if (err instanceof AdapterRequestError && (err.isAuthError || err.status === 401)) {
				return;
			}
			this.logger.warn(
				'Warning during initial validation:',
				err instanceof Error ? err.message : String(err)
			);
		}
	}

	async fetchProbes(): Promise<StoredProbe[]> {
		try {
			const monitors: URMonitor[] = [];
			let cursor: string | undefined;
			let hasMore = true;

			while (hasMore) {
				const endpoint = cursor
					? `/monitors?per_page=100&cursor=${encodeURIComponent(cursor)}`
					: '/monitors?per_page=100';

				const response = await this.request(endpoint, urMonitorsResponseSchema);
				if (Array.isArray(response.data)) {
					monitors.push(...response.data);
				}

				hasMore = Boolean(response.pagination?.has_more);
				cursor = response.pagination?.next_cursor;
				if (!cursor) hasMore = false;
			}

			const now = Temporal.Now.instant();
			const newProbesMap = new Map<ProbeId, StoredProbe>();
			const currentDownIds = new Set<ProbeId>();
			const useDefaultInitials = this.name === this.defaultAdapterName;

			for (const m of monitors) {
				const probeId = toProbeId(this.idPrefix, m.id);
				const status = this.mapStatus(m.status);
				const rawName = m.friendlyName || m.friendly_name || m.name || m.url || '';
				const { group, name } = this.parseNameAndGroup(rawName);

				this.trackIncidentState(probeId, name, status, now);
				if (status === 'down') currentDownIds.add(probeId);

				const downSince = this.downMonitors.get(probeId)?.startedAt;

				newProbesMap.set(probeId, {
					id: probeId,
					type: this.type,
					source: toProbeSource(this.name),
					...(useDefaultInitials ? { sourceInitials: this.initials } : {}),
					name,
					url: m.url || '',
					status,
					responseTime: null,
					uptime24h: null,
					uptime7d: null,
					lastCheck: now,
					group,
					criticality: 'medium',
					...(downSince ? { downSince } : {})
				});
			}

			this.pruneRemovedDownMonitors(currentDownIds);
			this.purgeResolvedIncidents(now);
			this.cachedProbes = newProbesMap;

			return Array.from(this.cachedProbes.values());
		} catch (err: unknown) {
			if (err instanceof AdapterRequestError && (err.isAuthError || err.status === 401)) {
				// Already logged by fetchWithTimeout
			} else if (err instanceof AdapterRequestError && err.isTimeout) {
				this.logger.warn(
					'Timeout (>10s) reached during polling, preserving last known state.'
				);
			} else {
				this.logger.warn(
					'Network down or API error, preserving last known state:',
					err instanceof Error ? err.message : String(err)
				);
			}
			return Array.from(this.cachedProbes.values());
		}
	}

	/** Time of the last successful /incidents sync, used to bound the next lookup. */
	private lastIncidentSync: Temporal.Instant | null = null;

	/**
	 * Returns remote incidents since `since` (all monitors), merged with in-memory tracking.
	 * Remote incidents carry the exact start/end reported by Uptime Robot, so outages shorter
	 * than the polling interval are preserved.
	 */
	override async fetchIncidents(since: Temporal.Instant): Promise<StoredIncident[]> {
		const memory = await super.fetchIncidents(since);
		try {
			const remote = await this.fetchRemoteIncidents(since);
			this.lastIncidentSync = Temporal.Now.instant();
			return this.mergeIncidents(remote, memory);
		} catch (err) {
			this.logger.warn('Failed to fetch remote incidents:', err);
			return memory;
		}
	}

	/**
	 * Incidents that started and ended between two polls and were never observed as DOWN.
	 * Consumed by the poller after every cycle.
	 */
	override async fetchMissedIncidents(): Promise<StoredIncident[]> {
		const now = Temporal.Now.instant();
		const since = this.lastIncidentSync
			? Temporal.Instant.fromEpochMilliseconds(
					this.lastIncidentSync.epochMilliseconds - INCIDENT_LOOKBACK_MS
				)
			: Temporal.Instant.fromEpochMilliseconds(now.epochMilliseconds - INCIDENT_LOOKBACK_MS);
		try {
			const remote = await this.fetchRemoteIncidents(since);
			this.lastIncidentSync = now;
			return remote.filter((i) => i.resolvedAt !== null);
		} catch (err) {
			this.logger.warn('Failed to fetch remote incidents:', err);
			return [];
		}
	}

	/**
	 * Fetches recent 24h incident history for a probe via GET /incidents?monitor_id=...,
	 * mapping directly into domain StoredIncident objects.
	 */
	override async fetchProbeHistory(probeId: ProbeId): Promise<StoredIncident[]> {
		const numericId = probeId.replace(`${this.idPrefix}:`, '');
		const now = Temporal.Now.instant();
		const since = Temporal.Instant.fromEpochMilliseconds(now.epochMilliseconds - 24 * 60 * 60 * 1000);
		let incidents: StoredIncident[] = [];

		try {
			incidents = await this.fetchRemoteIncidents(since, numericId);
		} catch (err) {
			this.logger.warn(`Failed to fetch remote incidents for ${probeId}:`, err);
		}

		return this.mergeIncidents(incidents, this.getMemoryProbeHistory(probeId));
	}

	private async fetchRemoteIncidents(
		since: Temporal.Instant,
		monitorId?: string
	): Promise<StoredIncident[]> {
		const now = Temporal.Now.instant();
		const raw: URIncident[] = [];
		let cursor: string | undefined;

		for (let page = 0; page < INCIDENT_MAX_PAGES; page++) {
			const params = new URLSearchParams({ started_after: since.toString() });
			if (monitorId) params.set('monitor_id', monitorId);
			if (cursor) params.set('cursor', cursor);

			const response = await this.request(
				`/incidents?${params.toString()}`,
				urIncidentsResponseSchema
			);
			if (Array.isArray(response.data)) raw.push(...response.data);

			cursor = response.pagination?.next_cursor;
			if (!response.pagination?.has_more || !cursor) break;
		}

		const result: StoredIncident[] = [];
		for (const inc of raw) {
			const mapped = this.mapRemoteIncident(inc, now);
			if (mapped) result.push(mapped);
		}
		return result;
	}

	private mapRemoteIncident(inc: URIncident, now: Temporal.Instant): StoredIncident | null {
		if (inc.type && inc.type.toLowerCase() !== 'downtime') return null;

		const probeId = toProbeId(this.idPrefix, inc.monitor.id);
		const startedAt = parseInstant(inc.startedAt, now);
		const resolvedAt = inc.resolvedAt ? parseInstant(inc.resolvedAt, now) : null;
		const durationSec =
			resolvedAt !== null
				? typeof inc.duration === 'number' && inc.duration > 0
					? Math.round(inc.duration)
					: Math.max(
							1,
							Math.round((resolvedAt.epochMilliseconds - startedAt.epochMilliseconds) / 1000)
						)
				: null;

		const rawName = inc.monitor.friendlyName || this.cachedProbes.get(probeId)?.name || probeId;
		const cause = inc.reason
			? inc.cause !== undefined && String(inc.cause) !== inc.reason
				? `${inc.cause} - ${inc.reason}`
				: inc.reason
			: undefined;

		return {
			id: toIncidentId(probeId, startedAt),
			probeId,
			probeName: this.cachedProbes.get(probeId)?.name || this.parseNameAndGroup(rawName).name,
			type: 'down',
			startedAt,
			resolvedAt,
			duration: durationSec !== null ? Temporal.Duration.from({ seconds: durationSec }) : null,
			...(cause ? { cause } : {})
		};
	}

	/**
	 * Merges remote (authoritative timestamps) and in-memory incidents.
	 * A memory incident overlapping a remote one for the same probe is the same outage seen
	 * through polling, so the remote entry wins.
	 */
	private mergeIncidents(remote: StoredIncident[], memory: StoredIncident[]): StoredIncident[] {
		const slackMs = Math.max(this.pollIntervalMs, 60_000) * 2;
		const kept = memory.filter(
			(m) =>
				!remote.some(
					(r) =>
						r.probeId === m.probeId &&
						m.startedAt.epochMilliseconds <=
							(r.resolvedAt?.epochMilliseconds ?? Number.POSITIVE_INFINITY) + slackMs &&
						(m.resolvedAt?.epochMilliseconds ?? Number.POSITIVE_INFINITY) >=
							r.startedAt.epochMilliseconds - slackMs
				)
		);
		return [...remote, ...kept].sort(
			(a, b) => b.startedAt.epochMilliseconds - a.startedAt.epochMilliseconds
		);
	}

	// ============================================================================
	// PROVIDER-SPECIFIC HELPERS
	// ============================================================================

	private parseNameAndGroup(friendlyName: string): { group: string | null; name: string } {
		const trimmed = (friendlyName || '').trim();
		const match = trimmed.match(/^\[(.*?)\]\s*(.*)$/);
		if (match) {
			const group = match[1].trim();
			const name = match[2].trim();
			return { group: group || null, name: name || trimmed };
		}
		return { group: null, name: trimmed };
	}

	private mapStatus(status: number | string): ProbeStatus {
		const normalized = typeof status === 'string' ? status.trim().toUpperCase() : String(status);
		switch (normalized) {
			case '0':
			case 'PAUSED':
				return 'paused';
			case '1':
			case 'PENDING':
				return 'pending';
			case '2':
			case 'UP':
				return 'up';
			case '8':
			case 'DEGRADED':
				return 'degraded';
			case '9':
			case 'DOWN':
				return 'down';
			default:
				return 'up';
		}
	}

	private async request<T>(path: string, schema: z.ZodType<T>): Promise<T> {
		const response = await this.fetchWithTimeout(`${this.baseUrl}${path}`, {
			headers: {
				Authorization: `Bearer ${this.apiKey}`,
				Accept: 'application/json'
			},
			authErrorStatuses: [401],
			authErrorMessage: 'Invalid API key',
			backoff429DelaysMs: [60_000, 120_000, 240_000]
		});
		const raw: unknown = await response.json();
		return schema.parse(raw);
	}
}
