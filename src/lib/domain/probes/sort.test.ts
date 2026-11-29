import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Criticality, NormalizedProbe, ProbeStatus } from '#lib/types';
import { CRITICALITY_PRIORITY, STATUS_PRIORITY, sortProbesSmart } from './sort.ts';

function makeProbe(
	overrides: Partial<NormalizedProbe> & { id: string; name: string }
): NormalizedProbe {
	return {
		source: 'test',
		url: 'https://example.com',
		status: 'up',
		responseTime: 50,
		uptime24h: 100,
		uptime7d: 100,
		lastCheck: '2026-11-29T12:00:00.000Z',
		group: null,
		criticality: 'medium',
		...overrides
	};
}

describe('domain/probes/sort', () => {
	it('exports expected status and criticality priority weights', () => {
		assert.ok(STATUS_PRIORITY.down < STATUS_PRIORITY.degraded);
		assert.ok(STATUS_PRIORITY.degraded < STATUS_PRIORITY.up);
		assert.ok(STATUS_PRIORITY.up < STATUS_PRIORITY.paused);
		assert.ok(STATUS_PRIORITY.paused < STATUS_PRIORITY.pending);
		assert.ok(STATUS_PRIORITY.pending < STATUS_PRIORITY.maintenance);

		assert.ok(CRITICALITY_PRIORITY.critical < CRITICALITY_PRIORITY.high);
		assert.ok(CRITICALITY_PRIORITY.high < CRITICALITY_PRIORITY.medium);
		assert.ok(CRITICALITY_PRIORITY.medium < CRITICALITY_PRIORITY.low);
	});

	it('orders probes by status priority: down < degraded < up < paused < pending < maintenance', () => {
		const statuses: ProbeStatus[] = ['maintenance', 'pending', 'paused', 'up', 'degraded', 'down'];
		const input = statuses.map((status, idx) =>
			makeProbe({ id: `p-${idx}`, name: 'same-name', status })
		);

		const sorted = sortProbesSmart(input);
		assert.deepEqual(
			sorted.map((p) => p.status),
			['down', 'degraded', 'up', 'paused', 'pending', 'maintenance']
		);
	});

	it('orders UP probes by criticality: critical < high < medium < low', () => {
		const criticalities: Criticality[] = ['low', 'medium', 'high', 'critical'];
		const input = criticalities.map((criticality, idx) =>
			makeProbe({ id: `up-${idx}`, name: `service-${idx}`, status: 'up', criticality })
		);

		const sorted = sortProbesSmart(input);
		assert.deepEqual(
			sorted.map((p) => p.criticality),
			['critical', 'high', 'medium', 'low']
		);
	});

	it('orders DOWN probes by most recent downSince first', () => {
		const olderDown = makeProbe({
			id: 'down-old',
			name: 'alpha-service',
			status: 'down',
			downSince: '2026-11-29T10:00:00.000Z'
		});
		const newerDown = makeProbe({
			id: 'down-new',
			name: 'zebra-service',
			status: 'down',
			downSince: '2026-11-29T11:30:00.000Z'
		});

		const sorted = sortProbesSmart([olderDown, newerDown]);
		assert.deepEqual(
			sorted.map((p) => p.id),
			['down-new', 'down-old']
		);
	});

	it('resolves ties with natural numeric alphabetical order (srv-2 before srv-10)', () => {
		const p10 = makeProbe({ id: '10', name: 'srv-10', status: 'up', criticality: 'medium' });
		const p2 = makeProbe({ id: '2', name: 'srv-2', status: 'up', criticality: 'medium' });
		const p1 = makeProbe({ id: '1', name: 'srv-1', status: 'up', criticality: 'medium' });

		const sorted = sortProbesSmart([p10, p2, p1]);
		assert.deepEqual(
			sorted.map((p) => p.name),
			['srv-1', 'srv-2', 'srv-10']
		);
	});

	it('does not mutate the input array', () => {
		const p1 = makeProbe({ id: '1', name: 'b-up', status: 'up' });
		const p2 = makeProbe({ id: '2', name: 'a-down', status: 'down' });
		const input = [p1, p2];

		const sorted = sortProbesSmart(input);

		assert.notEqual(sorted, input);
		assert.deepEqual(
			input.map((p) => p.id),
			['1', '2']
		);
		assert.deepEqual(
			sorted.map((p) => p.id),
			['2', '1']
		);
	});
});
