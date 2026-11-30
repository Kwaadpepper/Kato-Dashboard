import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type {
	DashboardDelta,
	NormalizedIncident,
	NormalizedProbe,
	ProbeStatus
} from '#lib/types';
import {
	applyDashboardDelta,
	buildInitialStatusMap,
	computeDownStats
} from './dashboard-logic.ts';

function makeProbe(id: string, status: ProbeStatus = 'up', name = `Probe ${id}`): NormalizedProbe {
	return {
		id,
		name,
		type: 'http',
		status,
		url: `https://${id}.example.com`,
		uptime24h: 100,
		latencyMs: 25,
		lastCheck: '2026-11-29T10:00:00.000Z',
		criticality: 'normal'
	} as unknown as NormalizedProbe;
}

function makeIncident(
	id: string,
	probeId: string,
	resolvedAt: string | null = null,
	startedAt = '2026-11-29T10:00:00.000Z'
): NormalizedIncident {
	return {
		id,
		probeId,
		probeName: `Probe ${probeId}`,
		type: 'down',
		startedAt,
		resolvedAt,
		duration: null
	};
}

function makeDelta(partial: Partial<DashboardDelta> = {}): DashboardDelta {
	return {
		changed: [],
		removedProbeIds: [],
		newIncidents: [],
		resolvedIncidentIds: [],
		timestamp: '2026-11-29T10:05:00.000Z',
		...partial
	};
}

describe('buildInitialStatusMap', () => {
	it('maps each probe id to its current status', () => {
		const probes = [makeProbe('p1', 'up'), makeProbe('p2', 'down'), makeProbe('p3', 'degraded')];
		assert.deepEqual(buildInitialStatusMap(probes), {
			p1: 'up',
			p2: 'down',
			p3: 'degraded'
		});
	});
});

describe('computeDownStats', () => {
	it('returns zero and non-critical for empty probes', () => {
		assert.deepEqual(computeDownStats([]), { downCount: 0, isCriticalDownRatio: false });
	});

	it('flags critical ratio when >= 30% of probes are down', () => {
		const below = [makeProbe('1', 'up'), makeProbe('2', 'up'), makeProbe('3', 'up'), makeProbe('4', 'down')];
		assert.deepEqual(computeDownStats(below), { downCount: 1, isCriticalDownRatio: false });

		const exact = [
			makeProbe('1', 'up'),
			makeProbe('2', 'up'),
			makeProbe('3', 'up'),
			makeProbe('4', 'up'),
			makeProbe('5', 'up'),
			makeProbe('6', 'up'),
			makeProbe('7', 'up'),
			makeProbe('8', 'down'),
			makeProbe('9', 'down'),
			makeProbe('10', 'down')
		];
		assert.deepEqual(computeDownStats(exact), { downCount: 3, isCriticalDownRatio: true });
	});
});

describe('applyDashboardDelta', () => {
	it('detects up -> down transitions, populates flashingProbeIds, and updates selectedProbe', () => {
		const p1 = makeProbe('p1', 'up');
		const p2 = makeProbe('p2', 'up');
		const p1Down = makeProbe('p1', 'down');

		const res = applyDashboardDelta(
			{
				probes: [p1, p2],
				previousStatuses: { p1: 'up', p2: 'up' },
				incidents: [],
				selectedProbe: p1,
				lastUpdate: '2026-11-29T10:00:00.000Z'
			},
			makeDelta({ changed: [p1Down] })
		);

		assert.equal(res.upToDownCount, 1);
		assert.equal(res.downToUpCount, 0);
		assert.deepEqual([...res.flashingProbeIds], ['p1']);
		assert.equal(res.statusChangedProbes.length, 1);
		assert.equal(res.statusChangedProbes[0].oldStatus, 'up');
		assert.equal(res.statusChangedProbes[0].probe.status, 'down');
		assert.equal(res.selectedProbe?.status, 'down');
		assert.equal(res.previousStatuses.p1, 'down');
		assert.equal(res.lastUpdate, '2026-11-29T10:05:00.000Z');
	});

	it('detects down -> up recoveries without flashing', () => {
		const p1 = makeProbe('p1', 'down');
		const p1Up = makeProbe('p1', 'up');

		const res = applyDashboardDelta(
			{
				probes: [p1],
				previousStatuses: { p1: 'down' },
				incidents: [],
				selectedProbe: null,
				lastUpdate: '2026-11-29T10:00:00.000Z'
			},
			makeDelta({ changed: [p1Up] })
		);

		assert.equal(res.upToDownCount, 0);
		assert.equal(res.downToUpCount, 1);
		assert.equal(res.flashingProbeIds.size, 0);
		assert.equal(res.statusChangedProbes.length, 1);
		assert.equal(res.statusChangedProbes[0].oldStatus, 'down');
	});

	it('supports >= 3 simultaneous up -> down transitions for critical alert threshold', () => {
		const probes = [makeProbe('p1', 'up'), makeProbe('p2', 'up'), makeProbe('p3', 'up')];
		const changed = [makeProbe('p1', 'down'), makeProbe('p2', 'down'), makeProbe('p3', 'down')];

		const res = applyDashboardDelta(
			{
				probes,
				previousStatuses: buildInitialStatusMap(probes),
				incidents: [],
				selectedProbe: null,
				lastUpdate: '2026-11-29T10:00:00.000Z'
			},
			makeDelta({ changed })
		);

		assert.equal(res.upToDownCount, 3);
		assert.equal(res.flashingProbeIds.size, 3);
		assert.equal(res.statusChangedProbes.length, 3);
	});

	it('removes deleted probes, their previousStatuses, their incidents, and clears selectedProbe', () => {
		const p1 = makeProbe('p1', 'down');
		const p2 = makeProbe('p2', 'up');
		const inc1 = makeIncident('inc1', 'p1');
		const inc2 = makeIncident('inc2', 'p2');

		const res = applyDashboardDelta(
			{
				probes: [p1, p2],
				previousStatuses: { p1: 'down', p2: 'up' },
				incidents: [inc1, inc2],
				selectedProbe: p1,
				lastUpdate: '2026-11-29T10:00:00.000Z'
			},
			makeDelta({ removedProbeIds: ['p1'] })
		);

		assert.deepEqual(
			res.probes.map((p) => p.id),
			['p2']
		);
		assert.equal('p1' in res.previousStatuses, false);
		assert.equal(res.selectedProbe, null);
		assert.deepEqual(
			res.incidents.map((i) => i.id),
			['inc2']
		);
	});

	it('merges new and resolved incidents and purges resolved incidents older than 24h', () => {
		const oldResolved = makeIncident(
			'old-inc',
			'p1',
			'2026-11-28T09:00:00.000Z',
			'2026-11-28T08:00:00.000Z'
		);
		const activeInc = makeIncident('active-inc', 'p2', null, '2026-11-29T09:00:00.000Z');
		const brandNewInc = makeIncident('new-inc', 'p3', null, '2026-11-29T10:05:00.000Z');

		const res = applyDashboardDelta(
			{
				probes: [makeProbe('p1'), makeProbe('p2'), makeProbe('p3')],
				previousStatuses: { p1: 'up', p2: 'down', p3: 'down' },
				incidents: [oldResolved, activeInc],
				selectedProbe: null,
				lastUpdate: '2026-11-29T10:00:00.000Z'
			},
			makeDelta({
				newIncidents: [brandNewInc],
				resolvedIncidentIds: ['active-inc'],
				timestamp: '2026-11-29T10:05:00.000Z'
			})
		);

		const ids = res.incidents.map((i) => i.id);
		assert.equal(ids.includes('old-inc'), false);
		assert.equal(ids.includes('active-inc'), true);
		assert.equal(ids.includes('new-inc'), true);
		const resolvedActive = res.incidents.find((i) => i.id === 'active-inc');
		assert.equal(resolvedActive?.resolvedAt, '2026-11-29T10:05:00.000Z');
	});

	it('replaces superseded incidents when delta carries removedIncidentIds', () => {
		const polled = makeIncident('polled-inc', 'p1', '2026-11-29T10:01:00.000Z', '2026-11-29T10:00:18.000Z');
		const exact = makeIncident('exact-inc', 'p1', '2026-11-29T10:00:58.000Z', '2026-11-29T10:00:07.000Z');

		const res = applyDashboardDelta(
			{
				probes: [makeProbe('p1')],
				previousStatuses: { p1: 'up' },
				incidents: [polled],
				selectedProbe: null,
				lastUpdate: '2026-11-29T10:01:00.000Z'
			},
			makeDelta({
				newIncidents: [exact],
				removedIncidentIds: ['polled-inc'],
				timestamp: '2026-11-29T10:01:30.000Z'
			})
		);

		assert.deepEqual(
			res.incidents.map((i) => i.id),
			['exact-inc']
		);
	});
});
