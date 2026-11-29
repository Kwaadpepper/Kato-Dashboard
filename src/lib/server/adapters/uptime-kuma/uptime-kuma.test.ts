import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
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

describe('uptime-kuma provider', () => {
	describe('parseUptimeKumaConfig', () => {
		it('parses named mode config and normalizes trailing slashes', () => {
			const source = new EnvConfigSource({
				ADAPTER_KUMA_PROD_URL: 'https://kuma.prod.internal///',
				ADAPTER_KUMA_PROD_API_KEY: 'secret-token',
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
					apiKey: 'secret-token',
					pollInterval: 45_000
				});
				assert.equal(Object.isFrozen(result.value), true);
			}
		});

		it('parses legacy mode config with default poll interval and optional apiKey', () => {
			const source = new EnvConfigSource({
				UPTIME_KUMA_URL: 'http://localhost:3001/'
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
					pollInterval: UPTIME_KUMA_DEFAULT_POLL_INTERVAL
				});
				assert.equal(Object.isFrozen(result.value), true);
			}
		});

		it('returns fail-fast errors with exact resolved key names in named and legacy modes', () => {
			const namedSource = new EnvConfigSource({
				ADAPTER_KUMA_PROD_URL: 'not-a-url'
			}).scoped('ADAPTER_KUMA_PROD_');

			const namedResult = parseUptimeKumaConfig({
				id: 'kuma_prod',
				source: namedSource,
				mode: 'named'
			});

			assert.equal(namedResult.ok, false);
			if (!namedResult.ok) {
				assert.equal(namedResult.error.length, 1);
				assert.equal(namedResult.error[0].key, 'ADAPTER_KUMA_PROD_URL');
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
					['UPTIME_KUMA_URL', 'UPTIME_KUMA_POLL_INTERVAL']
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
		it('exposes expected metadata, idPrefix, and polling interval', () => {
			const defaultAdapter = new UptimeKumaAdapter(
				{
					id: 'uptimekuma',
					baseUrl: 'https://kuma.internal',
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
					apiKey: 'secret',
					pollInterval: 15_000
				},
				noopLogger
			);

			assert.equal(namedAdapter.type, 'uptimekuma');
			assert.equal(namedAdapter.initials, 'UK');
			assert.equal(namedAdapter.idPrefix, 'kuma_prod');
			assert.equal(namedAdapter.getPollingInterval(), 15_000);
		});
	});
});
