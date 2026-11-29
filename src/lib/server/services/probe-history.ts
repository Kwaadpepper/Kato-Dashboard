import type { IncidentId, ProbeHistory, StoredIncident } from '../../types/incident.type.ts';
import type { ProbeId } from '../../types/probe.type.ts';
import { HistoryStore, historyStore } from '../stores/history.ts';
import { Temporal } from '../../shared/temporal.ts';
import { AdapterService, adapterService } from './adapter.ts';
import { DashboardService, dashboardService } from './dashboard.ts';
import { logger, type Logger } from './logger.ts';

/**
 * Pure domain service orchestrating per-probe 24h incident history lookup:
 * HistoryStore TTL cache -> upstream MonitoringAdapter -> live DashboardService merge -> cache write.
 */
export class ProbeHistoryService {
	private readonly history: HistoryStore;
	private readonly dashboard: DashboardService;
	private readonly adapters: Pick<AdapterService, 'getForProbe'>;
	private readonly logger: Logger;

	constructor(
		history: HistoryStore = historyStore,
		dashboard: DashboardService = dashboardService,
		adapters: Pick<AdapterService, 'getForProbe'> = adapterService,
		log: Logger = logger
	) {
		this.history = history;
		this.dashboard = dashboard;
		this.adapters = adapters;
		this.logger = log.withContext('ProbeHistoryService');
	}

	async getHistory(
		probeId: ProbeId,
		now: Temporal.Instant = Temporal.Now.instant()
	): Promise<ProbeHistory> {
		// 1. Check bounded TTL cache
		const cached = this.history.get(probeId, now);
		if (cached) {
			return {
				probeId,
				source: 'cache',
				incidents: cached
			};
		}

		// 2. Query upstream adapter if it supports per-probe domain history
		const adapter = this.adapters.getForProbe(probeId, this.dashboard);
		let adapterIncidents: StoredIncident[] = [];

		if (adapter && typeof adapter.fetchProbeHistory === 'function') {
			try {
				adapterIncidents = await adapter.fetchProbeHistory(probeId);
			} catch (err) {
				this.logger.warn(`Error fetching history for ${probeId}:`, err);
			}
		}

		// 3. Merge with live domain incidents from DashboardService (adapter entries override same ID)
		const liveMatches = this.dashboard.getIncidents().filter((i) => i.probeId === probeId);
		const merged = new Map<IncidentId, StoredIncident>();
		for (const inc of liveMatches) {
			merged.set(inc.id, inc);
		}
		for (const inc of adapterIncidents) {
			merged.set(inc.id, inc);
		}

		const incidents = Array.from(merged.values()).sort(
			(a, b) => b.startedAt.epochMilliseconds - a.startedAt.epochMilliseconds
		);

		// 4. Cache in HistoryStore
		this.history.set(probeId, incidents, now);

		return {
			probeId,
			source: adapter?.name ?? 'store',
			incidents
		};
	}
}

export const probeHistoryService = new ProbeHistoryService(
	historyStore,
	dashboardService,
	adapterService
);
