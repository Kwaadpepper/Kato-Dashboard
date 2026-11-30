import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { toProbeId } from '../../../types/probe.type.ts';
import { heartbeatsToIncidents, latestHeartbeat, parseKumaTime } from './heartbeats.ts';

const probeId = toProbeId('kuma_prs', 9);
const beat = (status: number, time: string, extra: { msg?: string | null; ping?: number | null } = {}) => ({
	status,
	time,
	...extra
});

describe('parseKumaTime', () => {
	it('treats zone-less Kuma UTC timestamps as UTC', () => {
		assert.equal(
			parseKumaTime('2026-11-30 13:15:07.174')?.toString(),
			'2026-11-30T13:15:07.174Z'
		);
	});

	it('accepts ISO strings with a zone and rejects blank or invalid values', () => {
		assert.equal(parseKumaTime('2026-11-30T13:15:07.000Z')?.toString(), '2026-11-30T13:15:07Z');
		assert.equal(parseKumaTime('2026-11-30T14:15:07+01:00')?.toString(), '2026-11-30T13:15:07Z');
		assert.equal(parseKumaTime('   '), null);
		assert.equal(parseKumaTime('not a date'), null);
	});
});

describe('latestHeartbeat', () => {
	it('returns the chronologically newest valid beat regardless of input order', () => {
		const latest = latestHeartbeat([
			beat(1, '2026-11-30 13:16:07.200', { ping: 62 }),
			beat(1, '2026-11-30 13:14:07.100', { ping: 50 }),
			beat(0, 'invalid-date', { ping: null })
		]);

		assert.equal(latest?.at.toString(), '2026-11-30T13:16:07.2Z');
		assert.equal(latest?.status, 1);
		assert.equal(latest?.ping, 62);
	});

	it('returns null when no valid beat exists', () => {
		assert.equal(latestHeartbeat([]), null);
		assert.equal(latestHeartbeat([beat(1, 'bad')]), null);
	});
});

describe('heartbeatsToIncidents', () => {
	it('derives the exact 60s Miniflux outage with startTruncated=false', () => {
		const entries = heartbeatsToIncidents(probeId, 'Miniflux', [
			beat(1, '2026-11-30 13:14:07.100'),
			beat(0, '2026-11-30 13:15:07.174', { msg: 'timeout of 48000ms exceeded' }),
			beat(1, '2026-11-30 13:16:07.200')
		]);

		assert.equal(entries.length, 1);
		assert.equal(entries[0].startTruncated, false);
		assert.equal(entries[0].incident.startedAt.toString(), '2026-11-30T13:15:07.174Z');
		assert.equal(entries[0].incident.resolvedAt?.toString(), '2026-11-30T13:16:07.2Z');
		assert.equal(entries[0].incident.duration?.total('seconds'), 60);
		assert.equal(entries[0].incident.cause, 'timeout of 48000ms exceeded');
	});

	it('marks an outage as startTruncated when no UP/MAINTENANCE beat preceded the opening DOWN beat', () => {
		const entries = heartbeatsToIncidents(probeId, 'Miniflux', [
			beat(2, '2026-11-30 13:14:00'),
			beat(0, '2026-11-30 13:15:00'),
			beat(1, '2026-11-30 13:16:00')
		]);

		assert.equal(entries.length, 1);
		assert.equal(entries[0].startTruncated, true);
	});

	it('omits the cause when the public API returns an empty or null msg', () => {
		const [entry] = heartbeatsToIncidents(probeId, 'Miniflux', [
			beat(1, '2026-11-30 13:14:07', { msg: '' }),
			beat(0, '2026-11-30 13:15:07', { msg: null }),
			beat(1, '2026-11-30 13:16:07', { msg: '' })
		]);
		assert.equal('cause' in entry.incident, false);
	});

	it('ignores PENDING and unknown status codes while keeping one incident across consecutive DOWN beats', () => {
		const entries = heartbeatsToIncidents(probeId, 'M', [
			beat(1, '2026-11-30 09:59:00'),
			beat(2, '2026-11-30 10:00:00'),
			beat(0, '2026-11-30 10:01:00'),
			beat(99, '2026-11-30 10:01:30'),
			beat(0, '2026-11-30 10:02:00'),
			beat(2, '2026-11-30 10:03:00'),
			beat(1, '2026-11-30 10:04:00')
		]);
		assert.equal(entries.length, 1);
		assert.equal(entries[0].incident.duration?.total('seconds'), 180);
	});

	it('returns an open incident when the history ends while DOWN', () => {
		const [entry] = heartbeatsToIncidents(probeId, 'M', [
			beat(1, '2026-11-30 10:00:00'),
			beat(0, '2026-11-30 10:01:00')
		]);
		assert.equal(entry.startTruncated, false);
		assert.equal(entry.incident.resolvedAt, null);
		assert.equal(entry.incident.duration, null);
	});

	it('handles several outages, unsorted input, and maintenance closing an outage', () => {
		const entries = heartbeatsToIncidents(probeId, 'M', [
			beat(1, '2026-11-30 10:04:00'),
			beat(0, '2026-11-30 10:03:00'),
			beat(1, '2026-11-30 10:02:00'),
			beat(0, '2026-11-30 10:01:00'),
			beat(3, '2026-11-30 10:05:00')
		]);
		assert.equal(entries.length, 2);
		assert.equal(
			entries.map((e) => e.incident.startedAt.toString()).join(),
			'2026-11-30T10:01:00Z,2026-11-30T10:03:00Z'
		);
		assert.equal(entries[0].startTruncated, true);
		assert.equal(entries[1].startTruncated, false);
	});

	it('produces stable ids so re-processing is idempotent', () => {
		const beats = [
			beat(1, '2026-11-30 10:00:00'),
			beat(0, '2026-11-30 10:01:00'),
			beat(1, '2026-11-30 10:02:00')
		];
		assert.equal(
			heartbeatsToIncidents(probeId, 'M', beats)[0].incident.id,
			heartbeatsToIncidents(probeId, 'M', beats)[0].incident.id
		);
	});
});
