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

/** Zod schema for a monitor log entry returned by Uptime Robot REST API v3. */
const urMonitorLogSchema = z.object({
	type: z.number(),
	datetime: z.string(),
	duration: z.number().optional(),
	reason: z
		.object({
			code: z.union([z.string(), z.number()]).optional(),
			detail: z.string().optional()
		})
		.optional()
});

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
const urMonitorLogsResponseSchema = urResponseSchema(z.array(urMonitorLogSchema));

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

	/**
	 * Fetches recent 24h incident history for a probe via GET /monitors/{id}/logs,
	 * mapping directly into domain StoredIncident objects.
	 */
	override async fetchProbeHistory(probeId: ProbeId): Promise<StoredIncident[]> {
		const numericId = probeId.replace(`${this.idPrefix}:`, '');
		const now = Temporal.Now.instant();
		const sinceMs = now.epochMilliseconds - 24 * 60 * 60 * 1000;
		const probeName = this.cachedProbes.get(probeId)?.name || probeId;
		const incidents: StoredIncident[] = [];

		try {
			const response = await this.request(
				`/monitors/${numericId}/logs`,
				urMonitorLogsResponseSchema
			);

			if (Array.isArray(response.data)) {
				for (const log of response.data) {
					if (log.type !== 1) continue;

					const startedAt = parseInstant(log.datetime, now);
					if (startedAt.epochMilliseconds < sinceMs) continue;

					const durationSec =
						typeof log.duration === 'number' && log.duration > 0 ? Math.round(log.duration) : null;
					const resolvedAt =
						durationSec !== null
							? Temporal.Instant.fromEpochMilliseconds(
									startedAt.epochMilliseconds + durationSec * 1000
								)
							: null;

					const causeDetail = log.reason?.detail || '';
					const causeCode = log.reason?.code ? String(log.reason.code) : '';
					const separator = causeCode && causeDetail ? ' - ' : '';
					const cause =
						causeCode || causeDetail
							? `${causeCode}${separator}${causeDetail}`
							: undefined;

					incidents.push({
						id: toIncidentId(probeId, startedAt),
						probeId,
						probeName,
						type: 'down',
						startedAt,
						resolvedAt,
						duration:
							durationSec !== null ? Temporal.Duration.from({ seconds: durationSec }) : null,
						cause
					});
				}
			}
		} catch (err) {
			this.logger.warn(`Failed to fetch remote logs for ${probeId}:`, err);
		}

		// Merge active outage from memory if remote logs don't include an open one
		const active = this.downMonitors.get(probeId);
		if (active && !incidents.some((i) => i.resolvedAt === null)) {
			incidents.unshift({
				id: active.incidentId,
				probeId,
				probeName: active.probeName,
				type: 'down',
				startedAt: active.startedAt,
				resolvedAt: null,
				duration: null,
				cause: 'Confirmed ongoing outage'
			});
		}

		if (incidents.length === 0) {
			return this.getMemoryProbeHistory(probeId);
		}

		return incidents.sort(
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
