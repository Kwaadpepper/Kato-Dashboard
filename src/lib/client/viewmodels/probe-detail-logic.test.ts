import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { NormalizedIncident, NormalizedProbe } from '#lib/types';
import {
	formatDownDuration,
	getSlotBgClass,
	mergeProbeDetailIncidents
} from './probe-detail-logic.ts';

const probe = { id: 'p1', name: 'API' } as NormalizedProbe;

function inc(id: string, startedAt: string, extra: Partial<NormalizedIncident> = {}) {
	return { id, probeId: 'p1', probeName: 'old', startedAt, ...extra } as NormalizedIncident;
}

describe('mergeProbeDetailIncidents', () => {
	it('returns [] without probe', () => {
		assert.deepEqual(mergeProbeDetailIncidents(null, [inc('a', '2026-01-01T00:00:00Z')], null, false), []);
	});

	it('filters SSE incidents by probe id when server history is null or empty', () => {
		const sse = [inc('a', '2026-01-01T00:00:00Z'), inc('b', '2026-01-02T00:00:00Z', { probeId: 'other' })];
		assert.deepEqual(mergeProbeDetailIncidents(probe, sse, null, false).map((i) => i.id), ['a']);
		assert.deepEqual(mergeProbeDetailIncidents(probe, sse, [], false).map((i) => i.id), ['a']);
		assert.deepEqual(mergeProbeDetailIncidents(probe, sse, undefined, true).map((i) => i.id), ['a']);
	});

	it('deduplicates by id, server wins, and overrides probeName', () => {
		const sse = [inc('a', '2026-01-01T00:00:00Z', { cause: 'sse' })];
		const server = [inc('a', '2026-01-01T00:00:00Z', { cause: 'server' })];
		const out = mergeProbeDetailIncidents(probe, sse, server, false);
		assert.equal(out.length, 1);
		assert.equal(out[0]?.cause, 'server');
		assert.equal(out[0]?.probeName, 'API');
	});

	it('deduplicates overlapping SSE and server incidents with different ids', () => {
		const sse = [
			inc('polled', '2026-11-30T13:15:18Z', {
				type: 'down',
				resolvedAt: '2026-11-30T13:16:18Z'
			})
		];
		const server = [
			inc('exact', '2026-11-30T13:15:07Z', {
				type: 'down',
				resolvedAt: '2026-11-30T13:16:07Z',
				cause: 'Connection Timeout'
			})
		];
		const out = mergeProbeDetailIncidents(probe, sse, server, false);
		assert.equal(out.length, 1);
		assert.equal(out[0]?.id, 'exact');
		assert.equal(out[0]?.cause, 'Connection Timeout');
	});

	it('sorts newest first', () => {
		const sse = [inc('old', '2026-01-01T00:00:00Z')];
		const server = [inc('new', '2026-03-01T00:00:00Z'), inc('mid', '2026-02-01T00:00:00Z')];
		const ids = mergeProbeDetailIncidents(probe, sse, server, false).map((i) => i.id);
		assert.deepEqual(ids, ['new', 'mid', 'old']);
	});

	it('anonymizes server causes only when requested', () => {
		const cause = 'Connection refused to 192.168.1.10';
		const server = [inc('s', '2026-01-01T00:00:00Z', { cause })];
		assert.equal(mergeProbeDetailIncidents(probe, [], server, false)[0]?.cause, cause);
		const anon = mergeProbeDetailIncidents(probe, [], server, true)[0]?.cause;
		assert.ok(anon !== undefined && !anon.includes('192.168.1.10'));
	});

	it('keeps cause undefined when absent', () => {
		const server = [inc('s', '2026-01-01T00:00:00Z')];
		const out = mergeProbeDetailIncidents(probe, [], server, true)[0];
		assert.equal(out?.cause, undefined);
	});
});

describe('formatDownDuration', () => {
	const now = Date.parse('2026-01-01T01:00:00Z');
	it('returns recent label when downSince is missing', () => {
		assert.equal(formatDownDuration(undefined, now, 'en', 'recent'), 'recent');
	});
	it('formats elapsed time', () => {
		assert.equal(formatDownDuration('2026-01-01T00:59:30Z', now, 'en', 'r'), '30s');
		assert.equal(formatDownDuration('2026-01-01T00:00:00Z', now, 'en', 'r'), '1h');
		assert.equal(formatDownDuration('2025-12-30T00:00:00Z', now, 'fr', 'r'), '2j 1h');
	});
	it('clamps future dates to 0s', () => {
		assert.equal(formatDownDuration('2026-01-01T02:00:00Z', now, 'en', 'r'), '0s');
	});
});

describe('getSlotBgClass', () => {
	it('maps statuses', () => {
		assert.match(getSlotBgClass('down'), /bg-error/);
		assert.match(getSlotBgClass('degraded'), /bg-warning/);
		assert.match(getSlotBgClass('paused'), /bg-base-content/);
		assert.match(getSlotBgClass('up'), /bg-success/);
	});
	it('defaults to up', () => {
		assert.equal(getSlotBgClass('whatever'), getSlotBgClass('up'));
	});
});
