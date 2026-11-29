import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { toIncidentId, type StoredIncident } from '../../types/incident.type.ts';
import { toProbeId } from '../../types/probe.type.ts';
import { Temporal } from '../../shared/temporal.ts';
import {
	HISTORY_CACHE_TTL_MS,
	HistoryStore,
	MAX_HISTORY_CACHE_ENTRIES
} from './history.ts';

describe('HistoryStore', () => {
	let store: HistoryStore;

	beforeEach(() => {
		store = new HistoryStore();
	});

	it('caches probe history within TTL and expires after HISTORY_CACHE_TTL_MS', () => {
		const t0 = Temporal.Instant.from('2026-11-29T10:00:00Z');
		const probeId = toProbeId('ur', 1);
		const inc: StoredIncident = {
			id: toIncidentId(probeId, t0),
			probeId,
			probeName: 'API',
			type: 'down',
			startedAt: Temporal.Instant.from('2026-11-29T09:55:00Z'),
			resolvedAt: Temporal.Instant.from('2026-11-29T09:57:00Z'),
			duration: Temporal.Duration.from({ seconds: 120 })
		};

		store.set(probeId, [inc], t0);

		const beforeExpiry = Temporal.Instant.fromEpochMilliseconds(
			t0.epochMilliseconds + HISTORY_CACHE_TTL_MS - 1
		);
		const hit = store.get(probeId, beforeExpiry);
		assert.ok(hit !== null);
		assert.equal(hit.length, 1);
		assert.equal(hit[0].id, toIncidentId(probeId, t0));

		const atExpiry = Temporal.Instant.fromEpochMilliseconds(
			t0.epochMilliseconds + HISTORY_CACHE_TTL_MS
		);
		assert.equal(store.get(probeId, atExpiry), null);
		assert.equal(store.size, 0);
	});

	it('caps entries at MAX_HISTORY_CACHE_ENTRIES via FIFO eviction', () => {
		const t0 = Temporal.Instant.from('2026-11-29T10:00:00Z');

		for (let i = 0; i < MAX_HISTORY_CACHE_ENTRIES; i++) {
			store.set(toProbeId('p', i), [], t0);
		}
		assert.equal(store.size, MAX_HISTORY_CACHE_ENTRIES);
		assert.ok(store.get(toProbeId('p', 0), t0) !== null);

		store.set(toProbeId('p', 'overflow'), [], t0);
		assert.equal(store.size, MAX_HISTORY_CACHE_ENTRIES);
		assert.equal(store.get(toProbeId('p', 0), t0), null);
		assert.ok(store.get(toProbeId('p', 'overflow'), t0) !== null);
	});
});
