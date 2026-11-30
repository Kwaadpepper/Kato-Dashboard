import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { Temporal } from '../../../shared/temporal.ts';
import { toProbeId } from '../../../types/probe.type.ts';
import { EnvConfigSource } from '../../config/source.ts';
import type { Logger } from '../../services/logger.ts';
import { UptimeKumaAdapter } from './adapter.ts';
import {
	canAutoDetectUptimeKuma,
	parseUptimeKumaConfig,
	UPTIME_KUMA_DEFAULT_POLL_INTERVAL,
	UPTIME_KUMA_INITIALS,
	UPTIME_KUMA_PLACEHOLDER_URL,
	UPTIME_KUMA_TYPE
} from './config.ts';
import { uptimeKumaProvider } from './provider.ts';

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

function stubFetch(handler: (url: string) => Response): string[] {
	const calls: string[] = [];
	globalThis.fetch = (async (input: string | URL | Request) => {
		const url = String(input);
		calls.push(url);
		return handler(url);
	}) as typeof fetch;
	return calls;
}

describe('uptime-kuma provider', () => {
	describe('parseUptimeKumaConfig', () => {
		it('parses named mode config with required STATUS_PAGE and normalizes trailing slashes', () => {
			const source = new EnvConfigSource({
				ADAPTER_KUMA_PROD_URL: 'https://kuma.prod.internal///',
				ADAPTER_KUMA_PROD_STATUS_PAGE: 'global',
				ADAPTER_KUMA_PROD_POLL_INTERVAL: '45000'
			}).scoped('ADAPTER_KUMA_PROD_');

			const result = parseUptimeKumaConfig({
				id: 'kuma_prod',
				source,
				mode: 'named'
			});

			assert.equal(result.ok, true);
			if (result.ok) {
				assert.deepEqual(result.value, {
					id: 'kuma_prod',
					baseUrl: 'https://kuma.prod.internal',
					statusPageSlug: 'global',
					pollInterval: 45_000
				});
				assert.equal(Object.isFrozen(result.value), true);
			}
		});

		it('parses legacy mode config with default poll interval and required STATUS_PAGE', () => {
			const source = new EnvConfigSource({
				UPTIME_KUMA_URL: 'http://localhost:3001/',
				UPTIME_KUMA_STATUS_PAGE: 'main-status_1'
			});

			const result = parseUptimeKumaConfig({
				id: 'uptimekuma',
				source,
				mode: 'legacy'
			});

			assert.equal(result.ok, true);
			if (result.ok) {
				assert.deepEqual(result.value, {
					id: 'uptimekuma',
					baseUrl: 'http://localhost:3001',
					statusPageSlug: 'main-status_1',
					pollInterval: UPTIME_KUMA_DEFAULT_POLL_INTERVAL
				});
				assert.equal(Object.isFrozen(result.value), true);
			}
		});

		it('returns fail-fast errors for missing/invalid URL, STATUS_PAGE, and POLL_INTERVAL', () => {
			const namedSource = new EnvConfigSource({
				ADAPTER_KUMA_PROD_URL: 'not-a-url',
				ADAPTER_KUMA_PROD_STATUS_PAGE: 'https://kuma.prod.internal/status/global'
			}).scoped('ADAPTER_KUMA_PROD_');

			const namedResult = parseUptimeKumaConfig({
				id: 'kuma_prod',
				source: namedSource,
				mode: 'named'
			});

			assert.equal(namedResult.ok, false);
			if (!namedResult.ok) {
				assert.deepEqual(
					namedResult.error.map((issue) => issue.key),
					['ADAPTER_KUMA_PROD_URL', 'ADAPTER_KUMA_PROD_STATUS_PAGE']
				);
			}

			const legacySource = new EnvConfigSource({
				UPTIME_KUMA_POLL_INTERVAL: '0'
			});

			const legacyResult = parseUptimeKumaConfig({
				id: 'uptimekuma',
				source: legacySource,
				mode: 'legacy'
			});

			assert.equal(legacyResult.ok, false);
			if (!legacyResult.ok) {
				assert.deepEqual(
					legacyResult.error.map((issue) => issue.key),
					['UPTIME_KUMA_URL', 'UPTIME_KUMA_STATUS_PAGE', 'UPTIME_KUMA_POLL_INTERVAL']
				);
			}
		});
	});

	describe('canAutoDetectUptimeKuma', () => {
		it('returns true for a real URL and false for placeholder or empty', () => {
			assert.equal(
				canAutoDetectUptimeKuma(
					new EnvConfigSource({ UPTIME_KUMA_URL: 'https://status.example.org' })
				),
				true
			);
			assert.equal(
				canAutoDetectUptimeKuma(
					new EnvConfigSource({ UPTIME_KUMA_URL: UPTIME_KUMA_PLACEHOLDER_URL })
				),
				false
			);
			assert.equal(
				canAutoDetectUptimeKuma(
					new EnvConfigSource({ UPTIME_KUMA_URL: `${UPTIME_KUMA_PLACEHOLDER_URL}/` })
				),
				false
			);
			assert.equal(
				canAutoDetectUptimeKuma(new EnvConfigSource({ UPTIME_KUMA_URL: '   ' })),
				false
			);
			assert.equal(canAutoDetectUptimeKuma(new EnvConfigSource({})), false);
		});
	});

	describe('uptimeKumaProvider.matchesAlias', () => {
		it('matches aliases containing kuma case-insensitively', () => {
			assert.equal(uptimeKumaProvider.matchesAlias?.('kuma_prod'), true);
			assert.equal(uptimeKumaProvider.matchesAlias?.('KUMA_MAIN'), true);
			assert.equal(uptimeKumaProvider.matchesAlias?.('robot_main'), false);
		});
	});

	describe('UptimeKumaAdapter', () => {
		const samplePage = {
			publicGroupList: [
				{
					name: 'Sites',
					monitorList: [{ id: 1, name: 'Blog', type: 'http', url: 'https://blog.test' }]
				},
				{
					name: 'Services',
					monitorList: [
						{ id: 9, name: 'Miniflux', type: 'http' },
						{ id: 12, name: 'New Probe', type: 'http' }
					]
				}
			]
		};

		const sampleHeartbeats = {
			heartbeatList: {
				'1': [{ status: 1, time: '2026-11-30 13:19:07.100', msg: '', ping: 42 }],
				'9': [
					{ status: 1, time: '2026-11-30 13:14:07.100', msg: '', ping: 50 },
					{ status: 0, time: '2026-11-30 13:15:07.174', msg: '', ping: null },
					{ status: 1, time: '2026-11-30 13:16:07.200', msg: '', ping: 62 }
				],
				'12': []
			},
			uptimeList: {
				'1_24': 1,
				'9_24': 0.9993055555555556
			}
		};

		it('exposes expected metadata, idPrefix, and polling interval', () => {
			const defaultAdapter = new UptimeKumaAdapter(
				{
					id: 'uptimekuma',
					baseUrl: 'https://kuma.internal',
					statusPageSlug: 'global',
					pollInterval: 60_000
				},
				noopLogger
			);

			assert.equal(defaultAdapter.type, UPTIME_KUMA_TYPE);
			assert.equal(defaultAdapter.initials, UPTIME_KUMA_INITIALS);
			assert.equal(defaultAdapter.idPrefix, 'uk');
			assert.equal(defaultAdapter.getPollingInterval(), 60_000);

			const namedAdapter = new UptimeKumaAdapter(
				{
					id: 'kuma_prod',
					baseUrl: 'https://kuma.prod.internal',
					statusPageSlug: 'global',
					pollInterval: 15_000
				},
				noopLogger
			);

			assert.equal(namedAdapter.type, 'uptimekuma');
			assert.equal(namedAdapter.initials, 'UK');
			assert.equal(namedAdapter.idPrefix, 'kuma_prod');
			assert.equal(namedAdapter.getPollingInterval(), 15_000);
		});

		it('maps numeric IDs, groups, status, latency, full-precision uptime24h, and exact outage history', async () => {
			let clock = Temporal.Instant.from('2026-11-30T13:20:00Z');
			const adapter = new UptimeKumaAdapter(
				{
					id: 'kuma_prs',
					baseUrl: 'https://kuma.test',
					statusPageSlug: 'global',
					pollInterval: 30_000
				},
				noopLogger,
				() => clock
			);

			const calls = stubFetch((url) => {
				if (url.endsWith('/api/status-page/global')) return Response.json(samplePage);
				if (url.endsWith('/api/status-page/heartbeat/global')) {
					return Response.json(sampleHeartbeats);
				}
				return new Response('not found', { status: 404 });
			});

			const probes = await adapter.fetchProbes();
			assert.equal(probes.length, 3);
			assert.equal(
				calls.some((u) => u.includes('/metrics')),
				false
			);

			const blog = probes.find((p) => p.id === 'kuma_prs:1');
			assert.equal(blog?.group, 'Sites');
			assert.equal(blog?.url, 'https://blog.test');
			assert.equal(blog?.status, 'up');
			assert.equal(blog?.responseTime, 42);
			assert.equal(blog?.uptime24h, 100);

			const miniflux = probes.find((p) => p.id === 'kuma_prs:9');
			assert.equal(miniflux?.group, 'Services');
			assert.equal(miniflux?.url, '');
			assert.equal(miniflux?.status, 'up');
			assert.equal(miniflux?.responseTime, 62);
			assert.equal(miniflux?.uptime24h, 0.9993055555555556 * 100);
			assert.equal(miniflux?.lastCheck.toString(), '2026-11-30T13:16:07.2Z');

			const emptyMonitor = probes.find((p) => p.id === 'kuma_prs:12');
			assert.equal(emptyMonitor?.status, 'pending');
			assert.equal(emptyMonitor?.responseTime, null);
			assert.equal(emptyMonitor?.uptime24h, null);

			const missed = await adapter.fetchMissedIncidents();
			assert.equal(missed.length, 1);
			assert.equal(missed[0].probeId, 'kuma_prs:9');
			assert.equal(missed[0].startedAt.toString(), '2026-11-30T13:15:07.174Z');
			assert.equal(missed[0].duration?.total('seconds'), 60);

			// 2 hours later, the outage scrolled out of the 100-beat window, but 24h retention keeps it
			clock = Temporal.Instant.from('2026-11-30T15:30:00Z');
			stubFetch((url) => {
				if (url.endsWith('/api/status-page/global')) return Response.json(samplePage);
				return Response.json({
					heartbeatList: {
						'1': [{ status: 1, time: '2026-11-30 15:29:00', ping: 40 }],
						'9': [{ status: 1, time: '2026-11-30 15:29:00', ping: 55 }],
						'12': []
					},
					uptimeList: { '1_24': 1, '9_24': 0.9993055555555556 }
				});
			});

			await adapter.fetchProbes();
			const history = await adapter.fetchProbeHistory(toProbeId('kuma_prs', 9));
			assert.equal(history.length, 1);
			assert.equal(history[0].startedAt.toString(), '2026-11-30T13:15:07.174Z');
		});

		it('loads ongoing and resolved incidents on startup via fetchIncidents and preserves exact downSince', async () => {
			const clock = Temporal.Instant.from('2026-11-30T13:15:40Z');
			const adapter = new UptimeKumaAdapter(
				{
					id: 'kuma_prs',
					baseUrl: 'https://kuma.test',
					statusPageSlug: 'global',
					pollInterval: 30_000
				},
				noopLogger,
				() => clock
			);

			stubFetch((url) => {
				if (url.endsWith('/api/status-page/global')) return Response.json(samplePage);
				return Response.json({
					heartbeatList: {
						'9': [
							{ status: 1, time: '2026-11-30 13:14:07.100', ping: 50 },
							{ status: 0, time: '2026-11-30 13:15:07.174', ping: null }
						]
					},
					uptimeList: { '9_24': 0.999 }
				});
			});

			const initial = await adapter.fetchIncidents(Temporal.Instant.from('2026-11-29T13:15:40Z'));
			assert.equal(initial.length, 1);
			assert.equal(initial[0].resolvedAt, null);
			assert.equal(initial[0].startedAt.toString(), '2026-11-30T13:15:07.174Z');

			const probes = await adapter.fetchProbes();
			const miniflux = probes.find((p) => p.id === 'kuma_prs:9');
			assert.equal(miniflux?.status, 'down');
			assert.equal(miniflux?.downSince?.toString(), '2026-11-30T13:15:07.174Z');
		});

		it('does not slide startedAt forward when a long outage becomes startTruncated in the 100-beat window', async () => {
			let clock = Temporal.Instant.from('2026-11-30T10:02:00Z');
			const adapter = new UptimeKumaAdapter(
				{
					id: 'kuma_prs',
					baseUrl: 'https://kuma.test',
					statusPageSlug: 'global',
					pollInterval: 60_000
				},
				noopLogger,
				() => clock
			);

			const page = {
				publicGroupList: [{ name: 'Services', monitorList: [{ id: 9, name: 'Miniflux' }] }]
			};

			// Poll 1: outage opens cleanly after an UP beat at 10:00:00Z
			stubFetch((url) =>
				url.endsWith('/api/status-page/global')
					? Response.json(page)
					: Response.json({
							heartbeatList: {
								'9': [
									{ status: 1, time: '2026-11-30 09:59:00' },
									{ status: 0, time: '2026-11-30 10:00:00' },
									{ status: 0, time: '2026-11-30 10:01:00' }
								]
							}
						})
			);
			await adapter.fetchProbes();

			// Poll 2 (2 hours later): 100-beat window now starts with DOWN at 10:20:00Z (truncated) and recovers at 12:00:00Z
			clock = Temporal.Instant.from('2026-11-30T12:01:00Z');
			stubFetch((url) =>
				url.endsWith('/api/status-page/global')
					? Response.json(page)
					: Response.json({
							heartbeatList: {
								'9': [
									{ status: 0, time: '2026-11-30 10:20:00' },
									{ status: 0, time: '2026-11-30 11:59:00' },
									{ status: 1, time: '2026-11-30 12:00:00', ping: 50 }
								]
							}
						})
			);
			await adapter.fetchProbes();

			const history = await adapter.fetchProbeHistory(toProbeId('kuma_prs', 9));
			assert.equal(history.length, 1);
			assert.equal(history[0].startedAt.toString(), '2026-11-30T10:00:00Z');
			assert.equal(history[0].resolvedAt?.toString(), '2026-11-30T12:00:00Z');
			assert.equal(history[0].duration?.total('seconds'), 7200);
		});

		it('preserves last known probes when the status page returns a real HTTP 500', async () => {
			const adapter = new UptimeKumaAdapter(
				{
					id: 'kuma_prs',
					baseUrl: 'https://kuma.test',
					statusPageSlug: 'global',
					pollInterval: 30_000
				},
				noopLogger,
				() => Temporal.Instant.from('2026-11-30T13:20:00Z')
			);

			stubFetch((url) =>
				url.endsWith('/api/status-page/global')
					? Response.json(samplePage)
					: Response.json(sampleHeartbeats)
			);
			const initial = await adapter.fetchProbes();
			assert.equal(initial.length, 3);

			// Real HTTP 500 on next poll -> preserves cached probes
			stubFetch(() => new Response('Internal Server Error', { status: 500 }));
			const preserved = await adapter.fetchProbes();
			assert.equal(preserved.length, 3);
		});
	});
});
