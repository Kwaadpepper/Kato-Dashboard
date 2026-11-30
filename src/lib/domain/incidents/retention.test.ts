import type { NormalizedIncident } from '#lib/types';
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
	CLIENT_INCIDENT_RETENTION_MS,
	INCIDENT_RETENTION_MS,
	MAX_CLIENT_RESOLVED_INCIDENTS,
	MAX_RESOLVED_INCIDENTS,
	mergeClientIncidents
} from './retention.ts';

describe('domain/incidents/retention', () => {
	it('exposes consistent retention constants and aliases', () => {
		assert.equal(INCIDENT_RETENTION_MS, 24 * 60 * 60 * 1000);
		assert.equal(CLIENT_INCIDENT_RETENTION_MS, INCIDENT_RETENTION_MS);
		assert.equal(MAX_RESOLVED_INCIDENTS, 1000);
		assert.equal(MAX_CLIENT_RESOLVED_INCIDENTS, MAX_RESOLVED_INCIDENTS);
	});

	it('resolves incidents immutably and computes duration in seconds', () => {
		const startIso = '2026-11-29T10:00:00.000Z';
		const resolveIso = '2026-11-29T10:02:05.000Z';
		const original: NormalizedIncident = {
			id: 'inc-1',
			probeId: 'p1',
			probeName: 'API',
			type: 'down',
			startedAt: startIso,
			resolvedAt: null,
			duration: null
		};

		const merged = mergeClientIncidents([original], [], ['inc-1'], resolveIso);

		assert.equal(original.resolvedAt, null, 'original object must not be mutated');
		assert.equal(merged.length, 1);
		assert.equal(merged[0].resolvedAt, resolveIso);
		assert.equal(merged[0].duration, 125);
	});

	it('prunes resolved incidents older than 24h while keeping active ones', () => {
		const nowMs = Date.parse('2026-11-29T12:00:00.000Z');
		const nowIso = new Date(nowMs).toISOString();

		const oldResolved: NormalizedIncident = {
			id: 'old-res',
			probeId: 'p1',
			probeName: 'Old',
			type: 'down',
			startedAt: new Date(nowMs - INCIDENT_RETENTION_MS - 60_000).toISOString(),
			resolvedAt: new Date(nowMs - INCIDENT_RETENTION_MS - 1_000).toISOString(),
			duration: 59
		};
		const recentResolved: NormalizedIncident = {
			id: 'recent-res',
			probeId: 'p2',
			probeName: 'Recent',
			type: 'down',
			startedAt: new Date(nowMs - 3_600_000).toISOString(),
			resolvedAt: new Date(nowMs - 3_500_000).toISOString(),
			duration: 100
		};
		const oldActive: NormalizedIncident = {
			id: 'old-active',
			probeId: 'p3',
			probeName: 'Still Down',
			type: 'down',
			startedAt: new Date(nowMs - INCIDENT_RETENTION_MS - 3_600_000).toISOString(),
			resolvedAt: null,
			duration: null
		};

		const merged = mergeClientIncidents([oldResolved, recentResolved, oldActive], [], [], nowIso);
		const ids = merged.map((i) => i.id);

		assert.equal(ids.includes('old-res'), false);
		assert.equal(ids.includes('recent-res'), true);
		assert.equal(ids.includes('old-active'), true);
	});

	it('caps resolved incidents at MAX_RESOLVED_INCIDENTS while preserving active incidents', () => {
		const nowMs = Date.parse('2026-11-29T12:00:00.000Z');
		const nowIso = new Date(nowMs).toISOString();

		const active: NormalizedIncident = {
			id: 'active-1',
			probeId: 'p-active',
			probeName: 'Active',
			type: 'down',
			startedAt: new Date(nowMs - 10_000).toISOString(),
			resolvedAt: null,
			duration: null
		};

		const manyResolved: NormalizedIncident[] = Array.from(
			{ length: MAX_RESOLVED_INCIDENTS + 25 },
			(_, idx) => ({
				id: `res-${idx}`,
				probeId: `p-${idx}`,
				probeName: `Probe ${idx}`,
				type: 'down',
				startedAt: new Date(nowMs - (idx + 2) * 1000).toISOString(),
				resolvedAt: new Date(nowMs - (idx + 1) * 1000).toISOString(),
				duration: 1
			})
		);

		const merged = mergeClientIncidents([active, ...manyResolved], [], [], nowIso);

		assert.equal(merged.length, MAX_RESOLVED_INCIDENTS + 1);
		assert.equal(
			merged.some((i) => i.id === 'active-1'),
			true
		);
	});

	it('removes superseded incident ids when replacing a polled incident with an exact provider one', () => {
		const polled = {
			id: 'inc:p1:polled',
			probeId: 'p1',
			probeName: 'API',
			type: 'down' as const,
			startedAt: '2026-11-30T13:15:18.000Z',
			resolvedAt: '2026-11-30T13:16:18.000Z',
			duration: 60
		};
		const exact = {
			...polled,
			id: 'inc:p1:exact',
			startedAt: '2026-11-30T13:15:07.000Z',
			resolvedAt: '2026-11-30T13:16:07.000Z'
		};

		const merged = mergeClientIncidents([polled], [exact], [], '2026-11-30T13:17:00.000Z', [
			polled.id
		]);
		assert.deepEqual(
			merged.map((i) => i.id),
			['inc:p1:exact']
		);
	});
});
