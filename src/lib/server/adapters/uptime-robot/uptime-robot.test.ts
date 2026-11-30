import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { toProbeId } from '../../../types/probe.type.ts';
import { EnvConfigSource } from '../../config/source.ts';
import type { Logger } from '../../services/logger.ts';
import { UptimeRobotAdapter } from './adapter.ts';
import {
	UPTIME_ROBOT_DEFAULT_BASE_URL,
	UPTIME_ROBOT_DEFAULT_POLL_INTERVAL,
	UPTIME_ROBOT_INITIALS,
	UPTIME_ROBOT_PLACEHOLDER_API_KEY,
	UPTIME_ROBOT_TYPE,
	canAutoDetectUptimeRobot,
	parseUptimeRobotConfig
} from './config.ts';
import { uptimeRobotProvider } from './provider.ts';

const noopLogger: Logger = {
	withContext: () => noopLogger,
	log: () => {},
	debug: () => {},
	info: () => {},
	warn: () => {},
	error: () => {}
};

describe('Uptime Robot provider', () => {
	describe('parseUptimeRobotConfig', () => {
		it('parses named mode configuration with defaults and trailing slash stripping', () => {
			const source = new EnvConfigSource(
				{
					ADAPTER_ROBOT_MAIN_API_KEY: 'ur-secret-key',
					ADAPTER_ROBOT_MAIN_BASE_URL: 'https://custom.uptimerobot.test/v3/',
					ADAPTER_ROBOT_MAIN_POLL_INTERVAL: '45000'
				},
				'ADAPTER_ROBOT_MAIN_'
			);

			const result = parseUptimeRobotConfig({
				id: 'robot_main',
				source,
				mode: 'named'
			});

			assert.equal(result.ok, true);
			if (result.ok) {
				assert.deepEqual(result.value, {
					id: 'robot_main',
					apiKey: 'ur-secret-key',
					baseUrl: 'https://custom.uptimerobot.test/v3',
					pollInterval: 45_000
				});
			}
		});

		it('parses legacy mode configuration using UPTIMEROBOT_ prefix and defaults', () => {
			const source = new EnvConfigSource({
				UPTIMEROBOT_API_KEY: 'ur-legacy-key'
			});

			const result = parseUptimeRobotConfig({
				id: 'uptimerobot',
				source,
				mode: 'legacy'
			});

			assert.equal(result.ok, true);
			if (result.ok) {
				assert.deepEqual(result.value, {
					id: 'uptimerobot',
					apiKey: 'ur-legacy-key',
					baseUrl: UPTIME_ROBOT_DEFAULT_BASE_URL,
					pollInterval: UPTIME_ROBOT_DEFAULT_POLL_INTERVAL
				});
			}
		});

		it('fails fast with exact resolved key names in named mode', () => {
			const source = new EnvConfigSource({}, 'ADAPTER_ROBOT_MAIN_');
			const result = parseUptimeRobotConfig({
				id: 'robot_main',
				source,
				mode: 'named'
			});

			assert.equal(result.ok, false);
			if (!result.ok) {
				assert.equal(result.error.length, 1);
				assert.equal(result.error[0].key, 'ADAPTER_ROBOT_MAIN_API_KEY');
			}
		});

		it('fails fast with exact resolved key names in legacy mode for all invalid fields', () => {
			const source = new EnvConfigSource({
				UPTIMEROBOT_API_KEY: '   ',
				UPTIMEROBOT_BASE_URL: 'not-a-url',
				UPTIMEROBOT_POLL_INTERVAL: '0'
			});

			const result = parseUptimeRobotConfig({
				id: 'uptimerobot',
				source,
				mode: 'legacy'
			});

			assert.equal(result.ok, false);
			if (!result.ok) {
				const keys = result.error.map((issue) => issue.key);
				assert.deepEqual(keys, [
					'UPTIMEROBOT_API_KEY',
					'UPTIMEROBOT_BASE_URL',
					'UPTIMEROBOT_POLL_INTERVAL'
				]);
			}
		});
	});

	describe('canAutoDetectUptimeRobot', () => {
		it('returns true for a real API key', () => {
			const source = new EnvConfigSource({ UPTIMEROBOT_API_KEY: 'ur123456-real' });
			assert.equal(canAutoDetectUptimeRobot(source), true);
		});

		it('returns false for placeholder or empty API key', () => {
			assert.equal(
				canAutoDetectUptimeRobot(
					new EnvConfigSource({ UPTIMEROBOT_API_KEY: UPTIME_ROBOT_PLACEHOLDER_API_KEY })
				),
				false
			);
			assert.equal(
				canAutoDetectUptimeRobot(
					new EnvConfigSource({ UPTIMEROBOT_API_KEY: 'YOUR_UPTIMEROBOT_API_KEY_HERE' })
				),
				false
			);
			assert.equal(canAutoDetectUptimeRobot(new EnvConfigSource({ UPTIMEROBOT_API_KEY: '' })), false);
			assert.equal(canAutoDetectUptimeRobot(new EnvConfigSource({})), false);
		});
	});

	describe('uptimeRobotProvider.matchesAlias', () => {
		it('matches aliases containing "robot" case-insensitively', () => {
			assert.equal(uptimeRobotProvider.matchesAlias?.('robot_main'), true);
			assert.equal(uptimeRobotProvider.matchesAlias?.('UPTIME_ROBOT_EU'), true);
			assert.equal(uptimeRobotProvider.matchesAlias?.('kuma_prod'), false);
		});
	});

	describe('UptimeRobotAdapter', () => {
		it('exposes expected metadata, idPrefix, and polling interval for default and custom instances', () => {
			const defaultAdapter = new UptimeRobotAdapter(
				{
					id: 'uptimerobot',
					apiKey: 'key-1',
					baseUrl: UPTIME_ROBOT_DEFAULT_BASE_URL,
					pollInterval: 30_000
				},
				noopLogger
			);
			assert.equal(defaultAdapter.type, UPTIME_ROBOT_TYPE);
			assert.equal(defaultAdapter.initials, UPTIME_ROBOT_INITIALS);
			assert.equal(defaultAdapter.idPrefix, 'ur');
			assert.equal(defaultAdapter.getPollingInterval(), 30_000);

			const customAdapter = new UptimeRobotAdapter(
				{
					id: 'robot_main',
					apiKey: 'key-2',
					baseUrl: UPTIME_ROBOT_DEFAULT_BASE_URL,
					pollInterval: 60_000
				},
				noopLogger
			);
			assert.equal(customAdapter.type, 'uptimerobot');
			assert.equal(customAdapter.initials, 'UR');
			assert.equal(customAdapter.idPrefix, 'robot_main');
			assert.equal(customAdapter.getPollingInterval(), 60_000);
		});

		const realFetch = globalThis.fetch;
		afterEach(() => {
			globalThis.fetch = realFetch;
		});

		const sampleIncident = {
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

		it('reports a short between-poll outage via GET /incidents with exact timestamps', async () => {
			const calls: string[] = [];
			globalThis.fetch = (async (input: string | URL | Request) => {
				calls.push(String(input));
				return Response.json({ data: [sampleIncident] });
			}) as typeof fetch;

			const adapter = new UptimeRobotAdapter(
				{
					id: 'robot_ldc',
					apiKey: 'k',
					baseUrl: 'https://api.ur.test/v3',
					pollInterval: 60_000
				},
				noopLogger
			);

			const missed = await adapter.fetchMissedIncidents();
			assert.equal(missed.length, 1);
			assert.equal(missed[0].probeId, 'robot_ldc:800909655');
			assert.equal(missed[0].startedAt.toString(), '2026-11-30T12:59:23.452Z');
			assert.equal(missed[0].duration?.total('seconds'), 35);
			assert.equal(missed[0].cause, '333333 - Connection Timeout');
			assert.match(calls[0], /\/incidents\?started_after=/);
		});

		it('queries GET /incidents scoped to the monitor for fetchProbeHistory', async () => {
			const calls: string[] = [];
			globalThis.fetch = (async (input: string | URL | Request) => {
				calls.push(String(input));
				return Response.json({ data: [sampleIncident] });
			}) as typeof fetch;

			const adapter = new UptimeRobotAdapter(
				{
					id: 'robot_ldc',
					apiKey: 'k',
					baseUrl: 'https://api.ur.test/v3',
					pollInterval: 60_000
				},
				noopLogger
			);

			const history = await adapter.fetchProbeHistory(toProbeId('robot_ldc', 800909655));
			assert.equal(history.length, 1);
			assert.match(calls[0], /monitor_id=800909655/);
		});
	});
});
