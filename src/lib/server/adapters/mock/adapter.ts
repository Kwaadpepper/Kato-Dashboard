import type { MonitoringAdapter } from '../../../types/index.ts';
import {
	toIncidentId,
	type IncidentId,
	type IncidentType,
	type StoredIncident
} from '../../../types/incident.type.ts';
import {
	toProbeId,
	type Criticality,
	type ProbeId,
	type ProbeResponseTime,
	type ProbeSource,
	type ProbeStatus,
	type ProbeType,
	type StoredProbe,
	type UptimePercentage
} from '../../../types/probe.type.ts';
import { Temporal } from '../../utils/temporal.ts';
import {
	MOCK_DEFAULT_COUNT,
	MOCK_DEFAULT_POLL_INTERVAL,
	MOCK_INITIALS,
	MOCK_TYPE,
	type MockConfig
} from './config.ts';

interface ServiceBlueprint {
	name: string;
	group: string;
	criticality: 'critical' | 'high' | 'medium' | 'low';
	url: string;
}

const BLUEPRINTS: ServiceBlueprint[] = [
	{ name: 'API Gateway Prod', group: 'APIs', criticality: 'critical', url: 'https://api.kato.internal/v1' },
	{ name: 'Auth Service OAuth2', group: 'APIs', criticality: 'critical', url: 'https://auth.kato.internal/oauth' },
	{ name: 'Billing & Subscriptions', group: 'APIs', criticality: 'critical', url: 'https://billing.kato.internal' },
	{ name: 'User Management API', group: 'APIs', criticality: 'high', url: 'https://users.kato.internal/api' },
	{ name: 'Notification Service', group: 'APIs', criticality: 'medium', url: 'https://notify.kato.internal' },
	{ name: 'Search Service ES', group: 'APIs', criticality: 'high', url: 'https://search.kato.internal/_cluster' },
	{ name: 'Webhooks Dispatcher', group: 'APIs', criticality: 'medium', url: 'https://webhooks.kato.internal' },
	{ name: 'GraphQL Gateway', group: 'APIs', criticality: 'high', url: 'https://graphql.kato.internal' },

	{ name: 'PostgreSQL Master', group: 'Infrastructure', criticality: 'critical', url: 'postgresql://pg-master.internal:5432' },
	{ name: 'PostgreSQL Read Replica', group: 'Infrastructure', criticality: 'high', url: 'postgresql://pg-replica.internal:5432' },
	{ name: 'Redis Cache Cluster', group: 'Infrastructure', criticality: 'high', url: 'redis://redis-cluster.internal:6379' },
	{ name: 'RabbitMQ Message Broker', group: 'Infrastructure', criticality: 'medium', url: 'amqp://broker.internal:5672' },
	{ name: 'Kafka Event Bus', group: 'Infrastructure', criticality: 'high', url: 'kafka://kafka-1.internal:9092' },
	{ name: 'Kubernetes Ingress LB', group: 'Infrastructure', criticality: 'critical', url: 'https://k8s-lb.internal/healthz' },
	{ name: 'S3 Object Storage', group: 'Infrastructure', criticality: 'high', url: 'https://s3.eu-west-1.kato-storage.io' },
	{ name: 'DNS Primary Anycast', group: 'Infrastructure', criticality: 'critical', url: 'dns://ns1.kato-dns.net' },

	{ name: 'Customer Web App', group: 'Websites', criticality: 'high', url: 'https://app.kato.io' },
	{ name: 'Marketing Website', group: 'Websites', criticality: 'medium', url: 'https://kato.io' },
	{ name: 'Documentation Hub', group: 'Websites', criticality: 'low', url: 'https://docs.kato.io' },
	{ name: 'Public Status Page', group: 'Websites', criticality: 'critical', url: 'https://status.kato.io' },
	{ name: 'Admin Backoffice', group: 'Websites', criticality: 'medium', url: 'https://admin.kato.internal' },
	{ name: 'Developer Portal', group: 'Websites', criticality: 'low', url: 'https://developer.kato.io' },

	{ name: 'Worker Analytics Engine', group: 'Production', criticality: 'medium', url: 'https://workers.kato.internal/analytics' },
	{ name: 'Worker Log Ingestion', group: 'Production', criticality: 'high', url: 'https://workers.kato.internal/logs' },
	{ name: 'Worker Transaction Sync', group: 'Production', criticality: 'high', url: 'https://workers.kato.internal/sync' },
	{ name: 'Worker Email Delivery', group: 'Production', criticality: 'medium', url: 'https://workers.kato.internal/mailer' },
	{ name: 'CDN Edge Paris', group: 'Production', criticality: 'high', url: 'https://edge-par.kato-cdn.net/ping' },
	{ name: 'CDN Edge Frankfurt', group: 'Production', criticality: 'high', url: 'https://edge-fra.kato-cdn.net/ping' },
	{ name: 'CDN Edge London', group: 'Production', criticality: 'high', url: 'https://edge-lon.kato-cdn.net/ping' },
	{ name: 'Backup Snapshot Engine', group: 'Production', criticality: 'low', url: 'https://backup.kato.internal/status' },

	{ name: 'Staging API Gateway', group: 'Staging', criticality: 'low', url: 'https://api-staging.kato.dev' },
	{ name: 'Staging Web App', group: 'Staging', criticality: 'low', url: 'https://staging.kato.dev' },
	{ name: 'Staging Database', group: 'Staging', criticality: 'low', url: 'postgresql://pg-staging.internal:5432' },
	{ name: 'QA Testing Cluster', group: 'Staging', criticality: 'low', url: 'https://qa-cluster.kato.dev' }
];

const GROUPS = ['Production', 'Staging', 'Infrastructure', 'APIs', 'Websites'];
const CRITICALITIES: Criticality[] = ['critical', 'high', 'medium', 'low'] as Criticality[];
const DEMO_SOURCES = ['kuma-prod', 'kuma-lan', 'uptimerobot'] as const;

/**
 * Mock monitoring adapter for development and visual validation.
 * Produces pure domain StoredProbe and StoredIncident models directly.
 */
export class MockAdapter implements MonitoringAdapter {
	readonly name: string;
	readonly type: ProbeType = MOCK_TYPE;
	readonly idPrefix: string;
	readonly initials = MOCK_INITIALS;

	private readonly probeCount: number;
	private readonly pollIntervalMs: number;
	private readonly probes: Map<ProbeId, StoredProbe> = new Map();
	private readonly incidents: Map<IncidentId, StoredIncident> = new Map();
	private initialized = false;

	constructor(
		config: MockConfig = {
			id: 'mock',
			count: MOCK_DEFAULT_COUNT,
			pollInterval: MOCK_DEFAULT_POLL_INTERVAL
		}
	) {
		this.name = config.id;
		this.idPrefix = config.id;
		this.probeCount = config.count > 0 ? Math.floor(config.count) : MOCK_DEFAULT_COUNT;
		this.pollIntervalMs =
			config.pollInterval > 0 ? Math.floor(config.pollInterval) : MOCK_DEFAULT_POLL_INTERVAL;
	}

	async initialize(): Promise<void> {
		if (this.initialized) {
			return;
		}

		this.probes.clear();
		this.incidents.clear();
		this.generateInitialData();
		this.initialized = true;
	}

	async fetchProbes(): Promise<StoredProbe[]> {
		if (!this.initialized) {
			this.generateInitialData();
			this.initialized = true;
		} else {
			this.simulateLiveCycle();
		}

		return Array.from(this.probes.values());
	}

	async fetchIncidents(since: Temporal.Instant): Promise<StoredIncident[]> {
		const sinceMs = since.epochMilliseconds;
		const list: StoredIncident[] = [];

		for (const incident of this.incidents.values()) {
			const startedMs = incident.startedAt.epochMilliseconds;
			if (incident.resolvedAt === null) {
				list.push({ ...incident });
				continue;
			}

			const resolvedMs = incident.resolvedAt.epochMilliseconds;
			if (startedMs >= sinceMs || resolvedMs >= sinceMs) {
				list.push({ ...incident });
			}
		}

		return list.sort((a, b) => b.startedAt.epochMilliseconds - a.startedAt.epochMilliseconds);
	}

	async fetchProbeHistory(probeId: ProbeId): Promise<StoredIncident[]> {
		const past24h = Temporal.Instant.fromEpochMilliseconds(Date.now() - 24 * 60 * 60 * 1000);
		const incidents = await this.fetchIncidents(past24h);
		return incidents.filter((i) => i.probeId === probeId);
	}

	getPollingInterval(): number {
		return this.pollIntervalMs;
	}

	// ============================================================================
	// PRIVATE GENERATION & SIMULATION METHODS
	// ============================================================================

	private generateInitialData(): void {
		const now = Temporal.Now.instant();
		const nowMs = now.epochMilliseconds;

		for (let i = 1; i <= this.probeCount; i++) {
			const id = toProbeId(this.name, i);
			const blueprint = this.resolveBlueprint(i);
			const status = this.resolveInitialStatus(i);
			const responseTime = this.computeResponseTime(status);
			const uptime24h = this.computeUptime(status, i * 7);
			const uptime7d = this.computeUptime(status, i * 13);
			const source = this.resolveSource(i);

			const probe: StoredProbe = {
				id,
				type: this.type,
				source,
				...(source === 'uptimerobot' ? { sourceInitials: 'UR' } : {}),
				name: blueprint.name,
				url: blueprint.url,
				status,
				responseTime,
				uptime24h,
				uptime7d,
				lastCheck: now,
				group: blueprint.group,
				criticality: blueprint.criticality as Criticality
			};

			this.probes.set(id, probe);

			if (status === 'down') {
				const startedAt = Temporal.Instant.fromEpochMilliseconds(nowMs - 10 * 60 * 1000);
				const incidentId = toIncidentId(id, startedAt);
				this.incidents.set(incidentId, {
					id: incidentId,
					probeId: id,
					probeName: probe.name,
					type: 'down' as IncidentType,
					startedAt,
					resolvedAt: null,
					duration: null
				});
			}
		}

		const probeOne = this.probes.get(toProbeId(this.name, 1)) ?? Array.from(this.probes.values())[0];
		if (probeOne) {
			const startedAt = Temporal.Instant.fromEpochMilliseconds(nowMs - 2 * 3600 * 1000);
			const resolvedAt = Temporal.Instant.fromEpochMilliseconds(nowMs - (2 * 3600 - 320) * 1000);
			const pastIncidentId = toIncidentId(probeOne.id, startedAt);
			this.incidents.set(pastIncidentId, {
				id: pastIncidentId,
				probeId: probeOne.id,
				probeName: probeOne.name,
				type: 'down' as IncidentType,
				startedAt,
				resolvedAt,
				duration: Temporal.Duration.from({ seconds: 320 }),
				cause: 'HTTP 503 - Service Unavailable'
			});
		}

		const probeThree = this.probes.get(toProbeId(this.name, 3));
		if (probeThree) {
			const startedAt = Temporal.Instant.fromEpochMilliseconds(nowMs - 5 * 3600 * 1000);
			const resolvedAt = Temporal.Instant.fromEpochMilliseconds(nowMs - (5 * 3600 - 720) * 1000);
			const pastIncId3 = toIncidentId(probeThree.id, startedAt);
			this.incidents.set(pastIncId3, {
				id: pastIncId3,
				probeId: probeThree.id,
				probeName: probeThree.name,
				type: 'down' as IncidentType,
				startedAt,
				resolvedAt,
				duration: Temporal.Duration.from({ seconds: 720 }),
				cause: 'Connection Pool Timeout (504)'
			});
		}

		const probeSeven = this.probes.get(toProbeId(this.name, 7));
		if (probeSeven) {
			const startedAt = Temporal.Instant.fromEpochMilliseconds(nowMs - 9 * 3600 * 1000);
			const resolvedAt = Temporal.Instant.fromEpochMilliseconds(nowMs - (9 * 3600 - 1500) * 1000);
			const pastIncId7 = toIncidentId(probeSeven.id, startedAt);
			this.incidents.set(pastIncId7, {
				id: pastIncId7,
				probeId: probeSeven.id,
				probeName: probeSeven.name,
				type: 'degraded' as IncidentType,
				startedAt,
				resolvedAt,
				duration: Temporal.Duration.from({ seconds: 1500 }),
				cause: 'Latency spike (>1800ms) - GC Pause'
			});
		}
	}

	private resolveBlueprint(index: number): ServiceBlueprint {
		if (index <= BLUEPRINTS.length) {
			return BLUEPRINTS[index - 1];
		}

		const group = GROUPS[index % GROUPS.length];
		const criticality = CRITICALITIES[index % CRITICALITIES.length];
		const name = `${group} Service #${index}`;
		const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-');

		return {
			name,
			group,
			criticality,
			url: `https://${slug}.kato.internal`
		};
	}

	private resolveSource(index: number): ProbeSource {
		if (this.name !== 'mock') {
			return this.name as ProbeSource;
		}
		return DEMO_SOURCES[(index - 1) % DEMO_SOURCES.length] as ProbeSource;
	}

	private resolveInitialStatus(index: number): ProbeStatus {
		const mod = index % 50;
		if (mod === 12) return 'down' as ProbeStatus;
		if (mod === 3 || mod === 28) return 'degraded' as ProbeStatus;
		if (mod === 8 || mod === 44) return 'paused' as ProbeStatus;
		if (mod === 23) return 'pending' as ProbeStatus;
		return 'up' as ProbeStatus;
	}

	private computeResponseTime(status: ProbeStatus): ProbeResponseTime | null {
		if (status === 'down' || status === 'paused' || status === 'pending') {
			return null;
		}
		if (status === 'degraded') {
			return Math.floor(350 + Math.random() * 150) as ProbeResponseTime;
		}
		return Math.floor(50 + Math.random() * 200) as ProbeResponseTime;
	}

	private computeUptime(status: ProbeStatus, seedOffset: number): UptimePercentage {
		const base = status === 'down' ? 96.2 : status === 'degraded' ? 97.8 : 99.4;
		const variance = ((seedOffset % 17) / 17) * 0.6;
		const finalValue = Math.min(100, Math.max(95, base + variance));
		return (Math.round(finalValue * 100) / 100) as UptimePercentage;
	}

	private simulateLiveCycle(): void {
		const now = Temporal.Now.instant();

		for (const probe of this.probes.values()) {
			probe.lastCheck = now;

			if (Math.random() < 0.05) {
				const oldStatus = probe.status;
				const newStatus = this.pickNextStatus(oldStatus);

				if (oldStatus !== newStatus) {
					probe.status = newStatus;
					probe.responseTime = this.computeResponseTime(newStatus);

					if (newStatus === 'down' && oldStatus !== 'down') {
						const incidentId = toIncidentId(probe.id, now);
						this.incidents.set(incidentId, {
							id: incidentId,
							probeId: probe.id,
							probeName: probe.name,
							type: 'down' as IncidentType,
							startedAt: now,
							resolvedAt: null,
							duration: null
						});
					} else if (oldStatus === 'down' && newStatus !== 'down') {
						for (const incident of this.incidents.values()) {
							if (incident.probeId === probe.id && incident.resolvedAt === null) {
								incident.resolvedAt = now;
								const durationSec = Math.max(
									1,
									Math.round((now.epochMilliseconds - incident.startedAt.epochMilliseconds) / 1000)
								);
								incident.duration = Temporal.Duration.from({ seconds: durationSec });
							}
						}
					}
				}
			} else if (probe.status === 'up' || probe.status === 'degraded') {
				if (probe.responseTime !== null) {
					const delta = (Math.random() - 0.5) * 30;
					const updated = Math.round(probe.responseTime + delta);
					probe.responseTime = Math.min(500, Math.max(50, updated)) as ProbeResponseTime;
				}
			}
		}
	}

	private pickNextStatus(current: ProbeStatus): ProbeStatus {
		const roll = Math.random();
		switch (current) {
			case 'down':
				return (roll < 0.8 ? 'up' : 'degraded') as ProbeStatus;
			case 'degraded':
				return (roll < 0.7 ? 'up' : roll < 0.9 ? 'down' : 'degraded') as ProbeStatus;
			case 'paused':
				return (roll < 0.6 ? 'up' : 'paused') as ProbeStatus;
			case 'pending':
				return (roll < 0.8 ? 'up' : 'pending') as ProbeStatus;
			case 'maintenance':
				return (roll < 0.7 ? 'up' : 'maintenance') as ProbeStatus;
			case 'up':
			default:
				return (roll < 0.5 ? 'degraded' : roll < 0.8 ? 'down' : 'paused') as ProbeStatus;
		}
	}
}
