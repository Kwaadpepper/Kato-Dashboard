import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { toProbeType } from '../../types/probe.type.ts';
import { AdapterProviderRegistry, type AdapterProvider } from '../adapters/index.ts';
import {
	ConfigValidationError,
	DEFAULT_CLIENT_SETTINGS,
	loadServerConfig,
	parseServerConfig
} from './index.ts';

describe('Server Config Loader (Hoplite-style Fail-Fast)', () => {
	it('builds a deeply frozen ServerConfig with defaults when env is empty', () => {
		const config = loadServerConfig({});

		assert.deepEqual(config.server, { host: '0.0.0.0', port: 3000 });
		assert.deepEqual(config.auth, { enabled: false, password: null });
		assert.deepEqual(config.clientDefaults, DEFAULT_CLIENT_SETTINGS);
		assert.equal(config.adapters.length, 1);
		assert.deepEqual(config.adapters[0], {
			id: 'mock',
			type: 'mock',
			config: { id: 'mock', count: 50, pollInterval: 5000 }
		});

		// Runtime immutability guarantees
		assert.equal(Object.isFrozen(config), true);
		assert.equal(Object.isFrozen(config.server), true);
		assert.equal(Object.isFrozen(config.auth), true);
		assert.equal(Object.isFrozen(config.clientDefaults), true);
		assert.equal(Object.isFrozen(config.adapters), true);
		assert.equal(Object.isFrozen(config.adapters[0]), true);
	});

	it('parses valid, trimmed, and case-insensitive client defaults and network/auth settings', () => {
		const config = loadServerConfig({
			HOST: ' 127.0.0.1 ',
			PORT: ' 8080 ',
			KATO_AUTH_ENABLED: ' YES ',
			KATO_AUTH_PASSWORD: '  supersecretpassword  ',
			KATO_DEFAULT_LOCALE: '  FR  ',
			KATO_DEFAULT_THEME: '  AMOLED  ',
			KATO_DEFAULT_TIME_FORMAT: ' 12H ',
			KATO_DEFAULT_TIME_ZONE: ' Europe/Paris ',
			KATO_DEFAULT_SHOW_SECONDS: '0',
			KATO_DEFAULT_SOUND_ENABLED: '1',
			KATO_DEFAULT_NOTIFICATIONS_ENABLED: 'true',
			KATO_DEFAULT_MARQUEE_SPEED: 'FAST',
			KATO_DEFAULT_SORT_MODE: 'GROUP'
		});

		assert.deepEqual(config.server, { host: '127.0.0.1', port: 8080 });
		assert.deepEqual(config.auth, { enabled: true, password: 'supersecretpassword' });
		assert.deepEqual(config.clientDefaults, {
			locale: 'fr',
			theme: 'amoled',
			timeFormat: '12h',
			timeZone: 'Europe/Paris',
			showSeconds: false,
			soundEnabled: true,
			notificationsEnabled: true,
			marqueeSpeed: 'fast',
			sortMode: 'group'
		});
	});

	it('hard-fails and aggregates ALL invalid env variables in a single ConfigValidationError', () => {
		const result = parseServerConfig({
			PORT: 'not-a-port',
			KATO_AUTH_ENABLED: 'true',
			// missing KATO_AUTH_PASSWORD
			KATO_DEFAULT_LOCALE: 'es',
			KATO_DEFAULT_THEME: 'neon-pink',
			KATO_DEFAULT_TIME_FORMAT: '48h',
			KATO_DEFAULT_TIME_ZONE: 'Mars/Olympus',
			KATO_DEFAULT_SHOW_SECONDS: 'maybe',
			KATO_DEFAULT_SOUND_ENABLED: 'oui',
			KATO_DEFAULT_NOTIFICATIONS_ENABLED: 'nope',
			KATO_DEFAULT_MARQUEE_SPEED: 'hyperspeed',
			KATO_DEFAULT_SORT_MODE: 'random'
		});

		assert.equal(result.ok, false);
		assert.ok(result.error instanceof ConfigValidationError);

		const keys = new Set(result.error.issues.map((i) => i.key));
		assert.ok(keys.has('PORT'));
		assert.ok(keys.has('KATO_AUTH_PASSWORD'));
		assert.ok(keys.has('KATO_DEFAULT_LOCALE'));
		assert.ok(keys.has('KATO_DEFAULT_THEME'));
		assert.ok(keys.has('KATO_DEFAULT_TIME_FORMAT'));
		assert.ok(keys.has('KATO_DEFAULT_TIME_ZONE'));
		assert.ok(keys.has('KATO_DEFAULT_SHOW_SECONDS'));
		assert.ok(keys.has('KATO_DEFAULT_SOUND_ENABLED'));
		assert.ok(keys.has('KATO_DEFAULT_NOTIFICATIONS_ENABLED'));
		assert.ok(keys.has('KATO_DEFAULT_MARQUEE_SPEED'));
		assert.ok(keys.has('KATO_DEFAULT_SORT_MODE'));

		assert.throws(() => loadServerConfig({ KATO_DEFAULT_LOCALE: 'es' }), ConfigValidationError);
	});

	it('rejects out-of-range PORT values', () => {
		assert.throws(() => loadServerConfig({ PORT: '0' }), ConfigValidationError);
		assert.throws(() => loadServerConfig({ PORT: '70000' }), ConfigValidationError);
	});

	it('supports named multi-instance adapters via KATO_ADAPTERS', () => {
		const config = loadServerConfig({
			KATO_ADAPTERS: 'kuma_prod, kuma_lan, robot_main',
			ADAPTER_KUMA_PROD_TYPE: 'uptimekuma',
			ADAPTER_KUMA_PROD_URL: 'https://kuma-prod.acme.com/',
			ADAPTER_KUMA_PROD_STATUS_PAGE: 'prod',
			ADAPTER_KUMA_PROD_POLL_INTERVAL: '30000',

			ADAPTER_KUMA_LAN_TYPE: 'uptimekuma',
			ADAPTER_KUMA_LAN_URL: 'http://192.168.1.100:3001',
			ADAPTER_KUMA_LAN_STATUS_PAGE: 'lan',
			ADAPTER_KUMA_LAN_POLL_INTERVAL: '10000',

			ADAPTER_ROBOT_MAIN_TYPE: 'uptimerobot',
			ADAPTER_ROBOT_MAIN_API_KEY: 'u-robot-key',
			ADAPTER_ROBOT_MAIN_POLL_INTERVAL: '45000'
		});

		assert.equal(config.adapters.length, 3);
		assert.deepEqual(config.adapters[0], {
			id: 'kuma_prod',
			type: 'uptimekuma',
			config: {
				id: 'kuma_prod',
				baseUrl: 'https://kuma-prod.acme.com',
				statusPageSlug: 'prod',
				pollInterval: 30000
			}
		});
		assert.deepEqual(config.adapters[1], {
			id: 'kuma_lan',
			type: 'uptimekuma',
			config: {
				id: 'kuma_lan',
				baseUrl: 'http://192.168.1.100:3001',
				statusPageSlug: 'lan',
				pollInterval: 10000
			}
		});
		assert.deepEqual(config.adapters[2], {
			id: 'robot_main',
			type: 'uptimerobot',
			config: {
				id: 'robot_main',
				apiKey: 'u-robot-key',
				baseUrl: 'https://api.uptimerobot.com/v3',
				pollInterval: 45000
			}
		});
	});

	it('infers provider type from alias when ADAPTER_<ID>_TYPE is omitted', () => {
		const config = loadServerConfig({
			KATO_ADAPTERS: 'kuma_office, robot_secondary, demo_mock',
			ADAPTER_KUMA_OFFICE_URL: 'https://office-kuma.lan',
			ADAPTER_KUMA_OFFICE_STATUS_PAGE: 'office',
			ADAPTER_ROBOT_SECONDARY_API_KEY: 'key-sec',
			ADAPTER_DEMO_MOCK_COUNT: '25'
		});

		assert.equal(config.adapters.length, 3);
		assert.equal(config.adapters[0].type, 'uptimekuma');
		assert.equal(config.adapters[1].type, 'uptimerobot');
		assert.equal(config.adapters[2].type, 'mock');
		if (config.adapters[2].type === 'mock') {
			assert.equal((config.adapters[2].config as { count: number }).count, 25);
		}
	});

	it('supports simple/legacy KATO_ADAPTER mode and auto-detection while ignoring placeholders', () => {
		const multi = loadServerConfig({
			KATO_ADAPTER: 'uptimerobot,uptimekuma',
			UPTIMEROBOT_API_KEY: 'ur-key',
			UPTIMEROBOT_POLL_INTERVAL: '15000',
			UPTIME_KUMA_URL: 'https://kuma.internal.lan',
			UPTIME_KUMA_STATUS_PAGE: 'global'
		});
		assert.equal(multi.adapters.length, 2);
		assert.equal(multi.adapters[0].type, 'uptimerobot');
		assert.equal(multi.adapters[1].type, 'uptimekuma');

		const autoDetected = loadServerConfig({
			UPTIMEROBOT_API_KEY: 'u99999-secret',
			UPTIME_KUMA_URL: 'https://kuma.mycorp.io',
			UPTIME_KUMA_STATUS_PAGE: 'public'
		});
		assert.equal(autoDetected.adapters.length, 2);

		const placeholderIgnored = loadServerConfig({
			KATO_ADAPTER: 'mock',
			UPTIME_KUMA_URL: 'https://kuma.example.com'
		});
		assert.equal(placeholderIgnored.adapters.length, 1);
		assert.equal(placeholderIgnored.adapters[0].type, 'mock');
	});

	it('hard-fails on invalid adapter types, missing credentials, invalid URLs, or bad numbers', () => {
		const r1 = parseServerConfig({ KATO_ADAPTER: 'datadog' });
		assert.equal(r1.ok, false);
		assert.equal(r1.error.issues[0].key, 'KATO_ADAPTER');

		const r2 = parseServerConfig({ KATO_ADAPTER: 'uptimerobot' });
		assert.equal(r2.ok, false);
		assert.equal(r2.error.issues[0].key, 'UPTIMEROBOT_API_KEY');

		const r3 = parseServerConfig({ KATO_ADAPTER: 'uptimekuma', UPTIME_KUMA_URL: 'ftp://bad' });
		assert.equal(r3.ok, false);
		assert.equal(r3.error.issues[0].key, 'UPTIME_KUMA_URL');

		const r4 = parseServerConfig({
			KATO_ADAPTERS: 'kuma_prod',
			ADAPTER_KUMA_PROD_TYPE: 'prometheus',
			ADAPTER_KUMA_PROD_POLL_INTERVAL: '-10'
		});
		assert.equal(r4.ok, false);
		assert.ok(r4.error.issues.some((i) => i.key === 'ADAPTER_KUMA_PROD_TYPE'));

		const r5 = parseServerConfig({ KATO_ADAPTER: 'mock', KATO_MOCK_COUNT: '0' });
		assert.equal(r5.ok, false);
		assert.equal(r5.error.issues[0].key, 'KATO_MOCK_COUNT');
	});

	it('parses configuration using a custom third-party AdapterProviderRegistry without modifying Kato core', () => {
		interface CustomPingConfig {
			id: string;
			endpoint: string;
		}

		const customProvider: AdapterProvider<CustomPingConfig> = {
			type: toProbeType('custom-ping'),
			isDefault: true,
			matchesAlias: (alias) => alias.startsWith('ping'),
			parseConfig: ({ id, source }) => {
				const endpoint = source.get('ENDPOINT');
				if (!endpoint) {
					return {
						ok: false,
						error: [{ key: source.resolveKey('ENDPOINT'), message: 'ENDPOINT is required' }]
					};
				}
				return { ok: true, value: { id, endpoint } };
			},
			createAdapter: async (cfg) => ({
				name: cfg.id,
				type: toProbeType('custom-ping'),
				idPrefix: 'ping',
				initials: 'PNG',
				initialize: async () => {},
				fetchProbes: async () => [],
				fetchIncidents: async () => [],
				getPollingInterval: () => 15_000
			})
		};

		const customRegistry = new AdapterProviderRegistry().register(customProvider);

		const okResult = parseServerConfig(
			{
				KATO_ADAPTERS: 'ping_edge',
				ADAPTER_PING_EDGE_ENDPOINT: 'https://ping.internal'
			},
			customRegistry
		);
		assert.equal(okResult.ok, true);
		if (okResult.ok) {
			assert.equal(okResult.value.adapters.length, 1);
			assert.deepEqual(okResult.value.adapters[0], {
				id: 'ping_edge',
				type: 'custom-ping',
				config: { id: 'ping_edge', endpoint: 'https://ping.internal' }
			});
		}

		const errResult = parseServerConfig(
			{ KATO_ADAPTERS: 'ping_edge' },
			customRegistry
		);
		assert.equal(errResult.ok, false);
		if (!errResult.ok) {
			assert.equal(errResult.error.issues[0].key, 'ADAPTER_PING_EDGE_ENDPOINT');
		}
	});
});
