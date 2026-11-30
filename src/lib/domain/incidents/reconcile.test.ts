import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { Temporal } from '../../shared/temporal.ts';
import {
	incidentsOverlap,
	mergeAuthoritativeIncidents,
	type IncidentOverlapLike
} from './reconcile.ts';

function isoInc(
	id: string,
	startedAt: string,
	resolvedAt: string | null,
	probeId = 'robot_ldc:1',
	type = 'down'
): IncidentOverlapLike {
	return { id, probeId, type, startedAt, resolvedAt };
}

function temporalInc(
	id: string,
	startedAt: string,
	resolvedAt: string | null,
	probeId = 'robot_ldc:1',
	type = 'down'
): IncidentOverlapLike {
	return {
		id,
		probeId,
		type,
		startedAt: Temporal.Instant.from(startedAt),
		resolvedAt: resolvedAt ? Temporal.Instant.from(resolvedAt) : null
	};
}

describe('incident reconciliation', () => {
	it('detects overlap across both ISO strings and Temporal.Instant within slack', () => {
		const polled = temporalInc('inc:p:polled', '2026-11-30T13:15:18Z', '2026-11-30T13:16:18Z');
		const exact = temporalInc('inc:p:exact', '2026-11-30T13:15:07Z', '2026-11-30T13:16:07Z');
		assert.equal(incidentsOverlap(polled, exact), true);

		const isoA = isoInc('a', '2026-11-30T13:15:00Z', '2026-11-30T13:16:00Z');
		const isoB = isoInc('b', '2026-11-30T13:17:30Z', '2026-11-30T13:18:00Z');
		assert.equal(incidentsOverlap(isoA, isoB), true);
	});

	it('returns false for different probe, different type, or intervals beyond slack', () => {
		const a = isoInc('a', '2026-11-30T10:00:00Z', '2026-11-30T10:01:00Z', 'p1', 'down');
		assert.equal(
			incidentsOverlap(a, isoInc('b', '2026-11-30T10:00:00Z', '2026-11-30T10:01:00Z', 'p2', 'down')),
			false
		);
		assert.equal(
			incidentsOverlap(
				a,
				isoInc('c', '2026-11-30T10:00:00Z', '2026-11-30T10:01:00Z', 'p1', 'degraded')
			),
			false
		);
		assert.equal(
			incidentsOverlap(a, isoInc('d', '2026-11-30T10:10:00Z', '2026-11-30T10:11:00Z', 'p1', 'down')),
			false
		);
	});

	it('treats open incidents (resolvedAt === null) as overlapping same-probe ongoing outages', () => {
		const localOpen = temporalInc('local', '2026-11-30T13:15:30Z', null);
		const providerOpen = temporalInc('exact', '2026-11-30T13:15:07Z', null);
		assert.equal(incidentsOverlap(localOpen, providerOpen), true);
	});

	it('drops overlapping fallback entries and keeps unrelated ones, sorted newest first', () => {
		const authoritative = [
			temporalInc('exact-recent', '2026-11-30T13:15:07Z', '2026-11-30T13:16:07Z')
		];
		const fallback = [
			temporalInc('polled-recent', '2026-11-30T13:15:18Z', '2026-11-30T13:16:18Z'),
			temporalInc('older-local', '2026-11-30T09:00:00Z', '2026-11-30T09:02:00Z')
		];

		const merged = mergeAuthoritativeIncidents(authoritative, fallback);
		assert.deepEqual(
			merged.map((i) => i.id),
			['exact-recent', 'older-local']
		);
	});
});
