import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { MonitoringAdapter } from '../../types/index.ts';
import { toIncidentId } from '../../types/incident.type.ts';
import { toProbeId, toProbeType } from '../../types/probe.type.ts';
import { HistoryStore } from '../stores/history.ts';
import { IncidentStore } from '../stores/incident.ts';
import { ProbeStore } from '../stores/probe.ts';
import { SourceStore } from '../stores/source.ts';
import { Temporal } from '../../shared/temporal.ts';
import { DashboardService } from './dashboard.ts';
import { ProbeHistoryService } from './probe-history.ts';

function createDashboard() {
	return new DashboardService(new ProbeStore(), new IncidentStore(), new SourceStore());
}

describe('ProbeHistoryService', () => {
	it('merges adapter domain incidents with live DashboardService incidents and caches result', async () => {
		const historyStore = new HistoryStore();
		const dashboard = createDashboard();
		const now = Temporal.Instant.from('2026-11-29T12:00:00Z');
		const probeId = toProbeId('ur', 10);

		const liveStart = Temporal.Instant.from('2026-11-29T11:50:00Z');
		dashboard.loadInitialIncidents([
			{
				id: toIncidentId(probeId, liveStart),
				probeId,
				probeName: 'Payments',
				type: 'down',
				startedAt: liveStart,
				resolvedAt: null,
				duration: null
			}
		]);

		const pastStart = Temporal.Instant.from('2026-11-29T09:00:00Z');
		const pastEnd = Temporal.Instant.from('2026-11-29T09:05:00Z');
		const pastId = toIncidentId(probeId, pastStart);

		let adapterCalls = 0;
		const adapter: MonitoringAdapter = {
			name: 'uptimerobot',
			type: toProbeType('uptimerobot'),
			initialize: async () => {},
			fetchProbes: async () => [],
			fetchIncidents: async () => [],
			getPollingInterval: () => 30_000,
			fetchProbeHistory: async () => {
				adapterCalls++;
				return [
					{
						id: pastId,
						probeId,
						probeName: 'Payments',
						type: 'down',
						startedAt: pastStart,
						resolvedAt: pastEnd,
						duration: Temporal.Duration.from({ seconds: 300 }),
						cause: '503 Service Unavailable'
					}
				];
			}
		};

		const service = new ProbeHistoryService(historyStore, dashboard, {
			getForProbe: () => adapter
		});

		const first = await service.getHistory(probeId, now);
		assert.equal(first.source, 'uptimerobot');
		assert.equal(first.incidents.length, 2);
		assert.equal(first.incidents[0].startedAt.toString(), '2026-11-29T11:50:00Z');
		assert.equal(first.incidents[1].id, pastId);
		assert.equal(adapterCalls, 1);

		const second = await service.getHistory(probeId, now);
		assert.equal(second.source, 'cache');
		assert.equal(second.incidents.length, 2);
		assert.equal(adapterCalls, 1);
	});

	it('falls back to live DashboardService incidents when adapter throws or is absent', async () => {
		const historyStore = new HistoryStore();
		const dashboard = createDashboard();
		const now = Temporal.Instant.from('2026-11-29T12:00:00Z');
		const probeId = toProbeId('uk', 5);

		dashboard.loadInitialIncidents([
			{
				id: toIncidentId(probeId, now),
				probeId,
				probeName: 'Redis',
				type: 'down',
				startedAt: now,
				resolvedAt: null,
				duration: null
			}
		]);

		const failingAdapter: MonitoringAdapter = {
			name: 'uptimekuma',
			type: toProbeType('uptimekuma'),
			initialize: async () => {},
			fetchProbes: async () => [],
			fetchIncidents: async () => [],
			getPollingInterval: () => 60_000,
			fetchProbeHistory: async () => {
				throw new Error('Upstream timeout');
			}
		};

		const service = new ProbeHistoryService(historyStore, dashboard, {
			getForProbe: () => failingAdapter
		});
		const res = await service.getHistory(probeId, now);

		assert.equal(res.source, 'uptimekuma');
		assert.equal(res.incidents.length, 1);
		assert.equal(res.incidents[0].probeName, 'Redis');

		const noAdapterService = new ProbeHistoryService(new HistoryStore(), dashboard, {
			getForProbe: () => null
		});
		const storeOnly = await noAdapterService.getHistory(probeId, now);
		assert.equal(storeOnly.source, 'store');
		assert.equal(storeOnly.incidents.length, 1);
	});

	it('deduplicates overlapping polled and authoritative provider incidents with different ids', async () => {
		const historyStore = new HistoryStore();
		const dashboard = createDashboard();
		const now = Temporal.Instant.from('2026-11-30T14:00:00Z');
		const probeId = toProbeId('kuma_prs', 9);

		const polledStart = Temporal.Instant.from('2026-11-30T13:15:18Z');
		const polledEnd = Temporal.Instant.from('2026-11-30T13:16:18Z');
		dashboard.loadInitialIncidents([
			{
				id: toIncidentId(probeId, polledStart),
				probeId,
				probeName: 'Miniflux',
				type: 'down',
				startedAt: polledStart,
				resolvedAt: polledEnd,
				duration: Temporal.Duration.from({ seconds: 60 })
			}
		]);

		const exactStart = Temporal.Instant.from('2026-11-30T13:15:07.174Z');
		const exactEnd = Temporal.Instant.from('2026-11-30T13:16:07.200Z');
		const exactId = toIncidentId(probeId, exactStart);

		const adapter: MonitoringAdapter = {
			name: 'kuma_prs',
			type: toProbeType('uptimekuma'),
			initialize: async () => {},
			fetchProbes: async () => [],
			fetchIncidents: async () => [],
			getPollingInterval: () => 30_000,
			fetchProbeHistory: async () => [
				{
					id: exactId,
					probeId,
					probeName: 'Miniflux',
					type: 'down',
					startedAt: exactStart,
					resolvedAt: exactEnd,
					duration: Temporal.Duration.from({ seconds: 60 })
				}
			]
		};

		const service = new ProbeHistoryService(historyStore, dashboard, {
			getForProbe: () => adapter
		});

		const history = await service.getHistory(probeId, now);
		assert.equal(history.incidents.length, 1);
		assert.equal(history.incidents[0].id, exactId);
		assert.equal(history.incidents[0].startedAt.toString(), '2026-11-30T13:15:07.174Z');
	});
});
