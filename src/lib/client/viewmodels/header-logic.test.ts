import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { NormalizedProbe } from '#lib/types';
import { computeFreshness, computeProbeCounts, getScoreColor } from './header-logic.ts';

function probes(...statuses: string[]): NormalizedProbe[] {
	return statuses.map((status, i) => ({ id: `p${i}`, status }) as unknown as NormalizedProbe);
}

describe('computeProbeCounts', () => {
	it('returns zeros and 100% for empty input', () => {
		const c = computeProbeCounts([]);
		assert.deepEqual(c, {
			total: 0,
			up: 0,
			down: 0,
			degraded: 0,
			paused: 0,
			pending: 0,
			maintenance: 0,
			upRatio: 100
		});
	});

	it('counts every status in one pass', () => {
		const c = computeProbeCounts(
			probes('up', 'up', 'down', 'degraded', 'paused', 'pending', 'maintenance', 'up')
		);
		assert.equal(c.total, 8);
		assert.equal(c.up, 3);
		assert.equal(c.down, 1);
		assert.equal(c.degraded, 1);
		assert.equal(c.paused, 1);
		assert.equal(c.pending, 1);
		assert.equal(c.maintenance, 1);
		assert.equal(c.upRatio, 37.5);
	});

	it('ignores unknown statuses but counts them in total', () => {
		const c = computeProbeCounts(probes('up', 'empty'));
		assert.equal(c.total, 2);
		assert.equal(c.up, 1);
		assert.equal(c.upRatio, 50);
	});

	it('gives 100% when all are up', () => {
		assert.equal(computeProbeCounts(probes('up', 'up')).upRatio, 100);
	});

	it('gives 0% when none are up', () => {
		assert.equal(computeProbeCounts(probes('down', 'down')).upRatio, 0);
	});
});

describe('getScoreColor', () => {
	it('is up above 95', () => {
		assert.equal(getScoreColor(100), 'var(--status-up-text)');
		assert.equal(getScoreColor(95.1), 'var(--status-up-text)');
	});
	it('is degraded in (80, 95]', () => {
		assert.equal(getScoreColor(95), 'var(--status-degraded-text)');
		assert.equal(getScoreColor(80.1), 'var(--status-degraded-text)');
	});
	it('is down at or below 80', () => {
		assert.equal(getScoreColor(80), 'var(--status-down-text)');
		assert.equal(getScoreColor(0), 'var(--status-down-text)');
	});
});

describe('computeFreshness', () => {
	const now = Date.parse('2026-01-01T12:00:00Z');
	const ago = (s: number) => new Date(now - s * 1000).toISOString();

	it('is green under 30s', () => {
		const f = computeFreshness(ago(5), now, 'connected');
		assert.equal(f.seconds, 5);
		assert.equal(f.level, 'green');
		assert.equal(f.isRed, false);
		assert.equal(f.cssClass, 'freshness-indicator-green');
	});

	it('is amber from 30s to 59s', () => {
		assert.equal(computeFreshness(ago(30), now, 'connected').level, 'amber');
		const f = computeFreshness(ago(59), now, 'connected');
		assert.equal(f.level, 'amber');
		assert.equal(f.cssClass, 'freshness-indicator-amber');
	});

	it('is red at 60s or more', () => {
		const f = computeFreshness(ago(60), now, 'connected');
		assert.equal(f.level, 'red');
		assert.equal(f.isRed, true);
		assert.match(f.cssClass, /freshness-indicator-red/);
		assert.match(f.cssClass, /animate-pulse/);
	});

	it('is red immediately when disconnected or reconnecting', () => {
		assert.equal(computeFreshness(ago(1), now, 'disconnected').level, 'red');
		assert.equal(computeFreshness(ago(1), now, 'reconnecting').isRed, true);
	});

	it('handles empty, invalid and future lastUpdate', () => {
		assert.equal(computeFreshness('', now, 'connected').seconds, 0);
		assert.equal(computeFreshness('garbage', now, 'connected').seconds, 0);
		assert.equal(computeFreshness(ago(-10), now, 'connected').seconds, 0);
	});
});
