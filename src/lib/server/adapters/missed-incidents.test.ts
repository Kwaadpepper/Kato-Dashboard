import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import type { Logger } from '../services/logger.ts';
import { DashboardService } from '../services/dashboard.ts';
import { IncidentStore } from '../stores/incident.ts';
import { ProbeStore } from '../stores/probe.ts';
import { SourceStore } from '../stores/source.ts';
import { toIncidentId } from '../../types/incident.type.ts';
import { toProbeId } from '../../types/probe.type.ts';
import { Temporal } from '../../shared/temporal.ts';
import { UptimeKumaAdapter } from './uptime-kuma/adapter.ts';
import { UptimeRobotAdapter } from './uptime-robot/adapter.ts';

const noopLogger: Logger = {
	withContext: () => noopLogger,
	log: () => {},
	debug: () => {},
	info: () => {},
	warn: () => {},
	error: () => {}
};

const realFetch = globalThis.fetch;
afterEach(() => {
	globalThis.fetch = realFetch;
});

function stubFetch(handler: (url: string) => unknown): string[] {
	const calls: string[] = [];
	globalThis.fetch = (async (input: string | URL | Request) => {
		const url = String(input);
		calls.push(url);
		const body = handler(url);
		return typeof body === 'string' ? new Response(body) : Response.json(body);
	}) as typeof fetch;
	return calls;
}

function kumaMetrics(status: number, ratio: number): string {
	const labels = 'monitor_name="Miniflux",monitor_type="http",monitor_url="https://rss.test"';
	return [
		`monitor_status{${labels}} ${status}`,
		`monitor_response_time{${labels}} 50`,
		`monitor_uptime_ratio{${labels},window="1d"} ${ratio}`,
		`monitor_uptime_ratio{${labels},window="30d"} 0.5`
	].join('\n');
}

describe('Uptime Kuma between-poll outage inference', () => {
	const adapter = () =>
		new UptimeKumaAdapter(
			{ id: 'kuma_prs', baseUrl: 'https://kuma.test', pollInterval: 30_000 },
			noopLogger
		);

	it('records a micro-outage when the 1d ratio drops without status ever being down', async () => {
		const a = adapter();
		const metrics = [kumaMetrics(1, 1), kumaMetrics(1, 1 - 1 / 1440)];
		stubFetch(() => metrics.shift());

		await a.fetchProbes();
		assert.deepEqual(await a.fetchMissedIncidents(), []);

		await a.fetchProbes();
		const missed = await a.fetchMissedIncidents();
		assert.equal(missed.length, 1);
		assert.equal(missed[0].probeId, 'kuma_prs:Miniflux');
		assert.equal(missed[0].duration?.total('seconds'), 60);
		assert.ok(missed[0].resolvedAt);

		// drained: not reported twice
		assert.deepEqual(await a.fetchMissedIncidents(), []);
	});

	it('ignores ratio drops explained by an outage already observed as DOWN', async () => {
		const a = adapter();
		const metrics = [kumaMetrics(1, 1), kumaMetrics(0, 0.99), kumaMetrics(1, 0.98)];
		stubFetch(() => metrics.shift());

		await a.fetchProbes();
		await a.fetchProbes();
		await a.fetchProbes();
		assert.deepEqual(await a.fetchMissedIncidents(), []);
	});

	it('ignores ratio increases (old downtime leaving the 24h window)', async () => {
		const a = adapter();
		const metrics = [kumaMetrics(1, 0.99), kumaMetrics(1, 0.995)];
		stubFetch(() => metrics.shift());

		await a.fetchProbes();
		await a.fetchProbes();
		assert.deepEqual(await a.fetchMissedIncidents(), []);
	});
});

describe('Uptime Robot remote incidents', () => {
	const adapter = () =>
		new UptimeRobotAdapter(
			{
				id: 'robot_ldc',
				apiKey: 'k',
				baseUrl: 'https://api.ur.test/v3',
				pollInterval: 60_000
			},
			noopLogger
		);

	const incident = {
		id: '385776829134043746',
		status: 'Resolved',
		type: 'Downtime',
		cause: 333333,
		reason: 'Connection Timeout',
		monitor: { id: 800909655, friendlyName: 'www.volailles-ardeche.fr' },
		startedAt: '2026-11-30T12:59:23.452Z',
		resolvedAt: '2026-11-30T12:59:58.452Z',
		duration: 35
	};

	it('reports a 35s outage that polling never saw, with exact timestamps', async () => {
		const calls = stubFetch(() => ({ data: [incident] }));
		const missed = await adapter().fetchMissedIncidents();

		assert.equal(missed.length, 1);
		assert.equal(missed[0].probeId, 'robot_ldc:800909655');
		assert.equal(missed[0].startedAt.toString(), '2026-11-30T12:59:23.452Z');
		assert.equal(missed[0].duration?.total('seconds'), 35);
		assert.equal(missed[0].cause, '333333 - Connection Timeout');
		assert.match(calls[0], /\/incidents\?started_after=/);
	});

	it('fetchProbeHistory queries /incidents scoped to the monitor', async () => {
		const calls = stubFetch(() => ({ data: [incident] }));
		const history = await adapter().fetchProbeHistory(toProbeId('robot_ldc', 800909655));

		assert.equal(history.length, 1);
		assert.match(calls[0], /monitor_id=800909655/);
	});
});

describe('DashboardService.ingestMissedIncidents', () => {
	const newService = () =>
		new DashboardService(new ProbeStore(), new IncidentStore(), new SourceStore(), noopLogger, {
			getClientDefaults: () => ({}) as never
		});

	const probeId = toProbeId('robot_ldc', 1);
	const mk = (start: string, end: string) => {
		const startedAt = Temporal.Instant.from(start);
		const resolvedAt = Temporal.Instant.from(end);
		return {
			id: toIncidentId(probeId, startedAt),
			probeId,
			probeName: 'Site',
			type: 'down' as const,
			startedAt,
			resolvedAt,
			duration: Temporal.Duration.from({
				seconds: (resolvedAt.epochMilliseconds - startedAt.epochMilliseconds) / 1000
			})
		};
	};

	it('adds the incident once and emits a delta', () => {
		const service = newService();
		const deltas: unknown[] = [];
		service.subscribe((d) => deltas.push(d));
		const inc = mk('2026-11-30T12:59:23Z', '2026-11-30T12:59:58Z');

		assert.equal(service.ingestMissedIncidents([inc])?.newIncidents.length, 1);
		assert.equal(service.ingestMissedIncidents([inc]), null);
		assert.equal(service.getIncidents().length, 1);
		assert.equal(deltas.length, 1);
	});

	it('refines an overlapping polled incident instead of duplicating it', () => {
		const service = newService();
		const polled = mk('2026-11-30T12:59:50Z', '2026-11-30T13:00:50Z');
		service.loadInitialIncidents([polled]);

		service.ingestMissedIncidents([mk('2026-11-30T12:59:23Z', '2026-11-30T12:59:58Z')]);

		const all = service.getIncidents();
		assert.equal(all.length, 1);
		assert.equal(all[0].startedAt.toString(), '2026-11-30T12:59:23Z');
		assert.equal(all[0].duration?.total('seconds'), 35);
	});
});
