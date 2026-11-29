import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
	formatDurationCompact,
	formatEventDateTime,
	formatIncidentDuration
} from './duration.ts';

describe('duration & relative date utilities', () => {
	describe('formatDurationCompact', () => {
		it('formats seconds, minutes, hours, and days in EN and FR', () => {
			assert.equal(formatDurationCompact(0), '0s');
			assert.equal(formatDurationCompact(-10), '0s');
			assert.equal(formatDurationCompact(45), '45s');
			assert.equal(formatDurationCompact(120), '2m');
			assert.equal(formatDurationCompact(192), '3m 12s');
			assert.equal(formatDurationCompact(7200), '2h');
			assert.equal(formatDurationCompact(8100), '2h 15m');
			assert.equal(formatDurationCompact(86400, 'en'), '1d');
			assert.equal(formatDurationCompact(100800, 'en'), '1d 4h');
			assert.equal(formatDurationCompact(100800, 'fr'), '1j 4h');
		});
	});

	describe('formatIncidentDuration', () => {
		it('handles empty or invalid startedAt strings', () => {
			assert.equal(formatIncidentDuration('', 1_000_000), '0s');
			assert.equal(formatIncidentDuration('not-a-date', 1_000_000), '0s');
		});

		it('formats elapsed duration in EN and FR', () => {
			const start = '2026-09-19T12:00:00.000Z';
			const startMs = new Date(start).getTime();

			assert.equal(formatIncidentDuration(start, startMs + 134_000), '2m 14s');
			assert.equal(formatIncidentDuration(start, startMs + 3912_000), '1h 5m 12s');
			assert.equal(formatIncidentDuration(start, startMs + (86400 + 3 * 3600 + 10 * 60) * 1000, 'en'), '1d 3h 10m');
			assert.equal(formatIncidentDuration(start, startMs + (86400 + 3 * 3600 + 10 * 60) * 1000, 'fr'), '1j 3h 10m');
		});
	});

	describe('formatEventDateTime', () => {
		it('returns "-" for empty or invalid ISO strings', () => {
			assert.equal(formatEventDateTime(''), '-');
			assert.equal(formatEventDateTime('invalid-date'), '-');
		});

		it('formats today, yesterday, and older dates in EN and FR', () => {
			const now = new Date(2026, 8, 19, 15, 0, 0); // Sept 19, 2026 15:00 local
			const todayEvent = new Date(2026, 8, 19, 14, 30, 0);
			const yesterdayEvent = new Date(2026, 8, 18, 22, 15, 0);
			const olderEvent = new Date(2026, 8, 10, 9, 5, 0);

			assert.equal(formatEventDateTime(todayEvent.toISOString(), now, 'en'), 'Today at 14:30');
			assert.equal(formatEventDateTime(todayEvent.toISOString(), now, 'fr'), "Aujourd'hui à 14:30");

			assert.equal(formatEventDateTime(yesterdayEvent.toISOString(), now, 'en'), 'Yesterday at 22:15');
			assert.equal(formatEventDateTime(yesterdayEvent.toISOString(), now, 'fr'), 'Hier à 22:15');

			assert.equal(formatEventDateTime(olderEvent.toISOString(), now, 'en'), '09/10 at 09:05');
			assert.equal(formatEventDateTime(olderEvent.toISOString(), now, 'fr'), '10/09 à 09:05');
		});
	});
});
