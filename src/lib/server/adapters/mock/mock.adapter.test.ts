import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { EnvConfigSource } from '../../config/source.ts';
import { ConsoleLogger } from '../../services/logger.ts';
import { MockAdapter } from './adapter.ts';
import {
	MOCK_DEFAULT_COUNT,
	MOCK_DEFAULT_POLL_INTERVAL,
	MOCK_INITIALS,
	MOCK_TYPE,
	parseMockConfig
} from './config.ts';
import { mockProvider } from './provider.ts';

describe('MockAdapter multi-source demo mode', () => {
	it('should assign realistic multi-sources (kuma-prod, kuma-lan, uptimerobot) when name is default "mock"', async () => {
		const adapter = new MockAdapter({
			id: 'mock',
			count: 12,
			pollInterval: MOCK_DEFAULT_POLL_INTERVAL
		});
		await adapter.initialize();
		const probes = await adapter.fetchProbes();

		assert.equal(probes.length, 12);
		const sources = new Set(probes.map((p) => p.source));
		assert.deepEqual(Array.from(sources), ['kuma-prod', 'kuma-lan', 'uptimerobot']);
		assert.equal(probes[0].id, 'mock:1');
		assert.equal(probes[0].source, 'kuma-prod');
		assert.equal(probes[1].source, 'kuma-lan');
		assert.equal(probes[2].source, 'uptimerobot');
		assert.equal(probes[2].sourceInitials, 'UR');
	});

	it('should preserve custom instance name as source when named explicitly', async () => {
		const adapter = new MockAdapter({
			id: 'demo_staging',
			count: 6,
			pollInterval: 2_500
		});
		await adapter.initialize();
		const probes = await adapter.fetchProbes();

		assert.equal(probes.length, 6);
		assert.equal(adapter.getPollingInterval(), 2_500);
		assert.equal(adapter.idPrefix, 'demo_staging');
		assert.equal(adapter.initials, MOCK_INITIALS);
		for (const p of probes) {
			assert.equal(p.source, 'demo_staging');
			assert.ok(p.id.startsWith('demo_staging:'));
		}
	});
});

describe('parseMockConfig', () => {
	it('returns defaults in legacy mode when env vars are absent', () => {
		const res = parseMockConfig({
			id: 'mock',
			mode: 'legacy',
			source: new EnvConfigSource({})
		});

		assert.equal(res.ok, true);
		if (res.ok) {
			assert.deepEqual(res.value, {
				id: 'mock',
				count: MOCK_DEFAULT_COUNT,
				pollInterval: MOCK_DEFAULT_POLL_INTERVAL
			});
			assert.equal(Object.isFrozen(res.value), true);
		}
	});

	it('parses KATO_MOCK_* values in legacy mode', () => {
		const res = parseMockConfig({
			id: 'mock',
			mode: 'legacy',
			source: new EnvConfigSource({
				KATO_MOCK_COUNT: '24',
				KATO_MOCK_POLL_INTERVAL: '10000'
			})
		});

		assert.equal(res.ok, true);
		if (res.ok) {
			assert.deepEqual(res.value, {
				id: 'mock',
				count: 24,
				pollInterval: 10_000
			});
		}
	});

	it('parses scoped values in named mode', () => {
		const res = parseMockConfig({
			id: 'demo',
			mode: 'named',
			source: new EnvConfigSource({
				ADAPTER_DEMO_COUNT: '15',
				ADAPTER_DEMO_POLL_INTERVAL: '3000'
			}).scoped('ADAPTER_DEMO_')
		});

		assert.equal(res.ok, true);
		if (res.ok) {
			assert.deepEqual(res.value, {
				id: 'demo',
				count: 15,
				pollInterval: 3_000
			});
		}
	});

	it('fails fast on KATO_MOCK_COUNT=0 in legacy mode', () => {
		const res = parseMockConfig({
			id: 'mock',
			mode: 'legacy',
			source: new EnvConfigSource({
				KATO_MOCK_COUNT: '0'
			})
		});

		assert.equal(res.ok, false);
		if (!res.ok) {
			assert.equal(res.error.length, 1);
			assert.equal(res.error[0].key, 'KATO_MOCK_COUNT');
		}
	});

	it('fails fast on ADAPTER_DEMO_POLL_INTERVAL=-1 in named mode', () => {
		const res = parseMockConfig({
			id: 'demo',
			mode: 'named',
			source: new EnvConfigSource({
				ADAPTER_DEMO_POLL_INTERVAL: '-1'
			}).scoped('ADAPTER_DEMO_')
		});

		assert.equal(res.ok, false);
		if (!res.ok) {
			assert.equal(res.error.length, 1);
			assert.equal(res.error[0].key, 'ADAPTER_DEMO_POLL_INTERVAL');
		}
	});
});

describe('mockProvider', () => {
	it('matches mock and demo aliases case-insensitively', () => {
		assert.equal(mockProvider.matchesAlias?.('mock'), true);
		assert.equal(mockProvider.matchesAlias?.('DEMO_STAGING'), true);
		assert.equal(mockProvider.matchesAlias?.('uptimerobot'), false);
	});

	it('createAdapter creates and initializes a MockAdapter', async () => {
		const adapter = await mockProvider.createAdapter(
			{ id: 'mock', count: 9, pollInterval: 7_500 },
			new ConsoleLogger('test')
		);

		assert.equal(adapter.name, 'mock');
		assert.equal(adapter.type, MOCK_TYPE);
		assert.equal(adapter.idPrefix, 'mock');
		assert.equal(adapter.initials, MOCK_INITIALS);
		assert.equal(adapter.getPollingInterval(), 7_500);

		const probes = await adapter.fetchProbes();
		assert.equal(probes.length, 9);
	});
});
