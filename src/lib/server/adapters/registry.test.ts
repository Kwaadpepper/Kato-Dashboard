import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { MonitoringAdapter } from '../../types/index.ts';
import type { StoredIncident } from '../../types/incident.type.ts';
import { toProbeType, type StoredProbe } from '../../types/probe.type.ts';
import { EnvConfigSource } from '../config/source.ts';
import { ConsoleLogger } from '../services/logger.ts';
import { Err, Ok } from '../../shared/result.ts';
import type { AdapterProvider } from './provider.ts';
import { AdapterProviderRegistry } from './registry.ts';

interface DummyHttpConfig {
	id: string;
	endpoint: string;
	pollIntervalMs: number;
}

class DummyHttpAdapter implements MonitoringAdapter {
	readonly name: string;
	readonly type = toProbeType('custom-http');
	readonly idPrefix = 'ch';
	readonly initials = 'CH';
	readonly endpoint: string;
	private readonly pollIntervalMs: number;

	constructor(config: Readonly<DummyHttpConfig>) {
		this.name = config.id;
		this.endpoint = config.endpoint;
		this.pollIntervalMs = config.pollIntervalMs;
	}

	async initialize(): Promise<void> {}
	async fetchProbes(): Promise<StoredProbe[]> {
		return [];
	}
	async fetchIncidents(): Promise<StoredIncident[]> {
		return [];
	}
	getPollingInterval(): number {
		return this.pollIntervalMs;
	}
}

function createDummyProvider(options?: { isDefault?: boolean }): AdapterProvider<DummyHttpConfig> {
	return {
		type: toProbeType('custom-http'),
		defaultPrefix: 'ch',
		isDefault: options?.isDefault ?? false,
		matchesAlias(alias: string): boolean {
			return alias.toLowerCase().startsWith('http_');
		},
		canAutoDetect(source): boolean {
			return source.has('CUSTOM_HTTP_ENDPOINT');
		},
		parseConfig(ctx) {
			const endpoint = ctx.source.get('CUSTOM_HTTP_ENDPOINT') ?? 'https://default.example.com';
			if (!endpoint.startsWith('http')) {
				return Err([
					{
						key: ctx.source.resolveKey('CUSTOM_HTTP_ENDPOINT'),
						message: 'Must be a valid HTTP URL'
					}
				]);
			}
			return Ok({
				id: ctx.id,
				endpoint,
				pollIntervalMs: 15_000
			});
		},
		async createAdapter(config) {
			return new DummyHttpAdapter(config);
		}
	};
}

describe('AdapterProviderRegistry', () => {
	const logger = new ConsoleLogger('test');

	it('registers arbitrary providers, prevents duplicates, and exposes lookup methods', () => {
		const registry = new AdapterProviderRegistry();
		const custom = createDummyProvider();

		registry.register(custom);

		assert.equal(registry.get(toProbeType('custom-http')), custom);
		assert.equal(registry.get(toProbeType('non-existent')), undefined);
		assert.deepEqual(registry.getSupportedTypes(), ['custom-http']);
		assert.equal(registry.getAll().length, 1);

		assert.throws(() => registry.register(custom), /already registered/);
	});

	it('infers providers by alias and auto-detects from ConfigSource', () => {
		const registry = new AdapterProviderRegistry();
		registry.register(createDummyProvider());

		assert.equal(registry.inferForAlias('http_edge')?.type, 'custom-http');
		assert.equal(registry.inferForAlias('custom-http')?.type, 'custom-http');
		assert.equal(registry.inferForAlias('unknown_alias'), undefined);

		const matchingSource = new EnvConfigSource({
			CUSTOM_HTTP_ENDPOINT: 'https://probe.example.com'
		});
		const emptySource = new EnvConfigSource({});

		assert.equal(registry.autoDetect(matchingSource)?.type, 'custom-http');
		assert.equal(registry.autoDetect(emptySource), undefined);
	});

	it('creates adapters from resolved entries and throws on unknown provider types', async () => {
		const registry = new AdapterProviderRegistry();
		registry.register(createDummyProvider());

		const adapter = await registry.createAdapter(
			{
				id: 'http_eu',
				type: toProbeType('custom-http'),
				config: {
					id: 'http_eu',
					endpoint: 'https://eu.example.com',
					pollIntervalMs: 30_000
				}
			},
			logger
		);

		assert.equal(adapter.name, 'http_eu');
		assert.equal(adapter.type, 'custom-http');
		assert.equal(adapter.initials, 'CH');
		assert.equal(adapter.getPollingInterval(), 30_000);

		await assert.rejects(
			() =>
				registry.createAdapter(
					{ id: 'bad', type: toProbeType('missing-provider'), config: {} },
					logger
				),
			/Unknown adapter provider type "missing-provider"/
		);
	});

	it('creates the default adapter when a default provider is registered', async () => {
		const emptyRegistry = new AdapterProviderRegistry();
		assert.equal(emptyRegistry.getDefault(), undefined);
		await assert.rejects(
			() => emptyRegistry.createDefaultAdapter(logger),
			/No default adapter provider/
		);

		const registry = new AdapterProviderRegistry();
		registry.register(createDummyProvider({ isDefault: true }));

		const defaultProvider = registry.getDefault();
		assert.equal(defaultProvider?.type, 'custom-http');

		const adapter = await registry.createDefaultAdapter(logger);
		assert.equal(adapter.name, 'custom-http');
		assert.equal(adapter.type, 'custom-http');
		assert.equal(adapter.getPollingInterval(), 15_000);
	});
});
