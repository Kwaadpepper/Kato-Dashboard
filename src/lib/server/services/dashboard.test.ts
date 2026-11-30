import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { incidentIdSchema, toIncidentId } from '../../types/incident.type.ts';
import {
	toProbeId,
	toProbeResponseTime,
	toProbeSource,
	toProbeType,
	toUptimePercentage,
	type StoredProbe
} from '../../types/probe.type.ts';
import { Temporal } from '../../shared/temporal.ts';
import { dashboardService as store } from './dashboard.ts';

function makeProbe(overrides: Partial<StoredProbe> & { id: StoredProbe['id'] }): StoredProbe {
	return {
		type: toProbeType('mock'),
		source: toProbeSource('test'),
		name: 'Probe',
		url: 'https://test.kato.io',
		status: 'up',
		responseTime: toProbeResponseTime(50),
		uptime24h: toUptimePercentage(100),
		uptime7d: toUptimePercentage(100),
		lastCheck: Temporal.Now.instant(),
		group: 'APIs',
		criticality: 'medium',
		...overrides
	};
}

describe('DashboardService lifecycle and domain behavior', () => {
	it('should cleanly register and deregister subscribers without leaks', () => {
		const initialCount = store.getSubscriberCount();

		const unsub1 = store.subscribe(() => {});
		const unsub2 = store.subscribe(() => {});

		assert.equal(store.getSubscriberCount(), initialCount + 2);

		unsub1();
		assert.equal(store.getSubscriberCount(), initialCount + 1);

		unsub2();
		assert.equal(store.getSubscriberCount(), initialCount);
	});

	it('should dispatch domain deltas to subscribers when probes change status', () => {
		const receivedDeltas: unknown[] = [];
		const unsub = store.subscribe((delta) => {
			receivedDeltas.push(delta);
		});

		const probe1 = makeProbe({
			id: toProbeId('test', 'probe-1'),
			name: 'Test Probe 1',
			criticality: 'critical'
		});

		store.updateProbes([probe1], 'test');

		const downProbe: StoredProbe = {
			...probe1,
			status: 'down',
			downSince: Temporal.Now.instant()
		};

		store.updateProbes([downProbe], 'test');

		assert.ok(receivedDeltas.length >= 1, 'Expected at least one delta dispatched');
		unsub();
	});

	it('should not crash or drop other subscribers if one subscriber throws an error', () => {
		let secondReceived = false;

		const unsubBad = store.subscribe(() => {
			throw new Error('Failing subscriber');
		});

		const unsubGood = store.subscribe(() => {
			secondReceived = true;
		});

		const probe = makeProbe({
			id: toProbeId('test', 'probe-2'),
			name: 'Test Probe 2',
			url: 'https://test2.kato.io',
			status: 'down',
			responseTime: null,
			uptime24h: toUptimePercentage(90),
			uptime7d: toUptimePercentage(90),
			criticality: 'high'
		});

		store.updateProbes([probe], 'test');

		assert.equal(secondReceived, true, 'Healthy subscriber should still receive the update');

		unsubBad();
		unsubGood();
	});

	it('should aggregate probes from multiple sources and retrieve them via getProbe', () => {
		store.reset();

		const probeA = makeProbe({
			id: toProbeId('kuma_prod', 1),
			name: 'Prod API',
			url: 'https://api.prod.lan',
			responseTime: toProbeResponseTime(45),
			criticality: 'critical',
			source: toProbeSource('kuma_prod')
		});

		const probeB = makeProbe({
			id: toProbeId('kuma_lan', 1),
			name: 'Lab API',
			url: 'https://lab.internal',
			status: 'down',
			responseTime: null,
			uptime24h: toUptimePercentage(98),
			uptime7d: toUptimePercentage(99),
			criticality: 'low',
			group: 'Infrastructure',
			source: toProbeSource('kuma_lan')
		});

		store.updateProbes([probeA], 'kuma_prod');
		store.updateProbes([probeB], 'kuma_lan');

		assert.equal(store.getProbe(toProbeId('kuma_prod', 1))?.name, 'Prod API');
		assert.equal(store.getProbe(toProbeId('kuma_lan', 1))?.name, 'Lab API');
		assert.equal(store.getProbe(toProbeId('test', 'nonexistent')), undefined);

		const state = store.getState();
		assert.equal(state.probes.length, 2);
		assert.equal(
			state.sources.some((s) => s.name === 'kuma_prod'),
			true
		);
		assert.equal(
			state.sources.some((s) => s.name === 'kuma_lan'),
			true
		);
	});

	it('should detect deleted probes for a source, emit removedProbeIds, and purge incidents', () => {
		store.reset();

		const probe1 = makeProbe({
			id: toProbeId('uk', 1),
			name: 'Monitor 1',
			url: 'https://m1.example.com',
			status: 'down',
			responseTime: null,
			group: null,
			source: toProbeSource('UptimeKuma')
		});
		const probe2 = makeProbe({
			id: toProbeId('uk', 2),
			name: 'Monitor 2',
			url: 'https://m2.example.com',
			group: null,
			source: toProbeSource('UptimeKuma')
		});
		const probeOtherSource = makeProbe({
			id: toProbeId('ur', 1),
			name: 'Robot Monitor',
			url: 'https://r1.example.com',
			group: null,
			source: toProbeSource('UptimeRobot')
		});

		store.updateProbes([probe1, probe2], 'UptimeKuma');
		store.updateProbes([probeOtherSource], 'UptimeRobot');

		assert.equal(store.getState().probes.length, 3);
		assert.equal(store.getState().incidents.length, 1);
		assert.equal(store.getState().incidents[0].probeId, toProbeId('uk', 1));

		const delta = store.updateProbes([probe2], 'UptimeKuma');

		assert.ok(delta !== null, 'Delta must be produced for probe deletion');
		assert.deepEqual(delta.removedProbeIds, [toProbeId('uk', 1)]);
		assert.ok(delta.resolvedIncidentIds.length >= 1, 'Active incident must be resolved/cleared');

		const updatedState = store.getState();
		assert.equal(updatedState.probes.length, 2);
		assert.equal(store.getProbe(toProbeId('uk', 1)), undefined);
		assert.equal(store.getProbe(toProbeId('uk', 2))?.name, 'Monitor 2');
		assert.equal(store.getProbe(toProbeId('ur', 1))?.name, 'Robot Monitor');
		assert.equal(updatedState.incidents.length, 0);
	});

	it('should escalate degraded incident to down incident on status transition', () => {
		store.reset();
		const baseProbe = makeProbe({
			id: toProbeId('esc', 1),
			name: 'Checkout API',
			url: 'https://checkout.example.com',
			status: 'degraded',
			responseTime: toProbeResponseTime(900),
			uptime24h: toUptimePercentage(99),
			uptime7d: toUptimePercentage(99),
			criticality: 'critical',
			group: 'Core'
		});

		store.updateProbes([{ ...baseProbe }], 'test');
		const openDegraded = store.getIncidents().filter((i) => i.resolvedAt === null);
		assert.equal(openDegraded.length, 1);
		assert.equal(openDegraded[0].type, 'degraded');

		const delta = store.updateProbes([{ ...baseProbe, status: 'down', responseTime: null }], 'test');
		assert.ok(delta !== null);
		assert.equal(delta.resolvedIncidentIds.length, 1);
		assert.equal(delta.newIncidents.length, 1);
		assert.equal(delta.newIncidents[0].type, 'down');

		const openAfter = store.getIncidents().filter((i) => i.resolvedAt === null);
		assert.equal(openAfter.length, 1);
		assert.equal(openAfter[0].type, 'down');
	});

	it('should not duplicate an open incident already loaded via loadInitialIncidents', () => {
		store.reset();
		const probeId = toProbeId('uk', 42);
		const startedAt = Temporal.Instant.fromEpochMilliseconds(Date.now() - 60_000);
		store.loadInitialIncidents([
			{
				id: incidentIdSchema.parse('init:down:1'),
				probeId,
				probeName: 'Auth DB',
				type: 'down',
				startedAt,
				resolvedAt: null,
				duration: null
			}
		]);

		store.updateProbes(
			[
				makeProbe({
					id: probeId,
					name: 'Auth DB',
					url: 'db.internal:5432',
					status: 'down',
					responseTime: null,
					uptime24h: toUptimePercentage(95),
					uptime7d: toUptimePercentage(99),
					criticality: 'high',
					group: null,
					source: toProbeSource('uptimekuma')
				})
			],
			'uptimekuma'
		);

		const openIncidents = store.getIncidents().filter((i) => i.resolvedAt === null);
		assert.equal(openIncidents.length, 1);
		assert.equal(openIncidents[0].id, 'init:down:1');
		assert.equal(store.getProbe(probeId)?.downSince?.toString(), startedAt.toString());
	});

	it('ingests between-poll incidents once and emits a delta', () => {
		store.reset();
		const deltas: unknown[] = [];
		const unsub = store.subscribe((d) => deltas.push(d));
		const probeId = toProbeId('robot_ldc', 1);
		const startedAt = Temporal.Instant.from('2026-11-30T12:59:23Z');
		const resolvedAt = Temporal.Instant.from('2026-11-30T12:59:58Z');
		const inc = {
			id: toIncidentId(probeId, startedAt),
			probeId,
			probeName: 'Site',
			type: 'down' as const,
			startedAt,
			resolvedAt,
			duration: Temporal.Duration.from({ seconds: 35 })
		};

		const first = store.ingestMissedIncidents([inc]);
		assert.equal(first?.newIncidents.length, 1);
		assert.deepEqual(first?.removedIncidentIds, []);
		assert.equal(store.ingestMissedIncidents([inc]), null);
		assert.equal(store.getIncidents().length, 1);
		assert.equal(deltas.length, 1);
		unsub();
	});

	it('replaces an overlapping polled incident with the canonical provider id and emits removedIncidentIds', () => {
		store.reset();
		const probeId = toProbeId('robot_ldc', 1);
		const polledStart = Temporal.Instant.from('2026-11-30T12:59:50Z');
		const polledEnd = Temporal.Instant.from('2026-11-30T13:00:50Z');
		const polledId = toIncidentId(probeId, polledStart);
		store.loadInitialIncidents([
			{
				id: polledId,
				probeId,
				probeName: 'Site',
				type: 'down',
				startedAt: polledStart,
				resolvedAt: polledEnd,
				duration: Temporal.Duration.from({ seconds: 60 })
			}
		]);

		const exactStart = Temporal.Instant.from('2026-11-30T12:59:23Z');
		const exactEnd = Temporal.Instant.from('2026-11-30T12:59:58Z');
		const exactId = toIncidentId(probeId, exactStart);

		const delta = store.ingestMissedIncidents([
			{
				id: exactId,
				probeId,
				probeName: 'Site',
				type: 'down',
				startedAt: exactStart,
				resolvedAt: exactEnd,
				duration: Temporal.Duration.from({ seconds: 35 }),
				cause: '333333 - Connection Timeout'
			}
		]);

		assert.ok(delta !== null);
		assert.deepEqual(delta.removedIncidentIds, [polledId]);
		assert.equal(delta.newIncidents.length, 1);
		assert.equal(delta.newIncidents[0].id, exactId);

		const all = store.getIncidents();
		assert.equal(all.length, 1);
		assert.equal(all[0].id, exactId);
		assert.equal(all[0].startedAt.toString(), '2026-11-30T12:59:23Z');
		assert.equal(all[0].duration?.total('seconds'), 35);
	});

	it('refines resolvedAt when an incident with the same id was closed at poll time', () => {
		store.reset();
		const probeId = toProbeId('kuma_prs', 9);
		const start = Temporal.Instant.from('2026-11-30T13:15:07Z');
		const id = toIncidentId(probeId, start);
		store.loadInitialIncidents([
			{
				id,
				probeId,
				probeName: 'Miniflux',
				type: 'down',
				startedAt: start,
				resolvedAt: Temporal.Instant.from('2026-11-30T13:16:30Z'),
				duration: Temporal.Duration.from({ seconds: 83 })
			}
		]);

		const exactEnd = Temporal.Instant.from('2026-11-30T13:16:07Z');
		const delta = store.ingestMissedIncidents([
			{
				id,
				probeId,
				probeName: 'Miniflux',
				type: 'down',
				startedAt: start,
				resolvedAt: exactEnd,
				duration: Temporal.Duration.from({ seconds: 60 })
			}
		]);

		assert.equal(delta?.newIncidents.length, 1);
		assert.deepEqual(delta?.removedIncidentIds, []);
		assert.equal(store.getIncidents()[0].resolvedAt?.toString(), '2026-11-30T13:16:07Z');
		assert.equal(store.getIncidents()[0].duration?.total('seconds'), 60);
	});

	it('filters sub-threshold uptime float jitter while propagating real drops and 100% transitions', () => {
		store.reset();
		const probeId = toProbeId('kuma_prs', 9);
		store.updateProbes([makeProbe({ id: probeId, uptime24h: toUptimePercentage(99.9305) })], 'kuma_prs');

		const microDrift = store.updateProbes(
			[makeProbe({ id: probeId, uptime24h: toUptimePercentage(99.931) })],
			'kuma_prs'
		);
		assert.equal(microDrift, null);

		const realChange = store.updateProbes(
			[makeProbe({ id: probeId, uptime24h: toUptimePercentage(99.92) })],
			'kuma_prs'
		);
		assert.equal(realChange?.changed.length, 1);

		const backTo100 = store.updateProbes(
			[makeProbe({ id: probeId, uptime24h: toUptimePercentage(100) })],
			'kuma_prs'
		);
		assert.equal(backTo100?.changed.length, 1);

		const dropFrom100 = store.updateProbes(
			[makeProbe({ id: probeId, uptime24h: toUptimePercentage(99.999) })],
			'kuma_prs'
		);
		assert.equal(dropFrom100?.changed.length, 1);
	});
});
