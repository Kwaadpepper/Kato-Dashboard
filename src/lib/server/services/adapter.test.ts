import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import type { MonitoringAdapter } from '../../types/index.ts';
import {
	toProbeId,
	toProbeResponseTime,
	toProbeSource,
	toProbeType,
	toUptimePercentage,
	type StoredProbe
} from '../../types/probe.type.ts';
import { AdapterStore } from '../stores/adapter.ts';
import { Temporal } from '../../shared/temporal.ts';
import { AdapterService } from './adapter.ts';

function createDummyAdapter(name: string, type: string, idPrefix?: string): MonitoringAdapter {
	return {
		name,
		type: toProbeType(type),
		idPrefix,
		initialize: async () => {},
		fetchProbes: async () => [],
		fetchIncidents: async () => [],
		getPollingInterval: () => 30000
	};
}

describe('AdapterService & AdapterStore', () => {
	let store: AdapterStore;
	let service: AdapterService;

	beforeEach(() => {
		store = new AdapterStore();
		service = new AdapterService(store, { getProbe: () => undefined });
	});

	it('should register and retrieve multiple adapters by name', () => {
		const kuma1 = createDummyAdapter('kuma_prod', 'uptimekuma');
		const kuma2 = createDummyAdapter('kuma_lan', 'uptimekuma');
		const robot = createDummyAdapter('robot_main', 'uptimerobot');

		service.register(kuma1);
		service.register(kuma2);
		service.register(robot);

		assert.equal(service.getAll().length, 3);
		assert.equal(service.getByName('kuma_prod'), kuma1);
		assert.equal(service.getByName('kuma_lan'), kuma2);
		assert.equal(service.getByName('robot_main'), robot);
		assert.equal(service.getByName('nonexistent'), undefined);
	});

	it('should set first registered adapter as active adapter fallback and support setActive', () => {
		const mock = createDummyAdapter('mock', 'mock');
		const kuma = createDummyAdapter('kuma_prod', 'uptimekuma');

		service.register(mock);
		service.register(kuma);

		assert.equal(service.getActive(), mock);
		assert.equal(service.getForProbe(toProbeId('unknown', 999)), mock);

		service.setActive(kuma);
		assert.equal(service.getActive(), kuma);
		assert.equal(service.getForProbe(toProbeId('unknown', 999)), kuma);
	});

	it('should resolve adapter for probe via probe.source in dashboard', () => {
		const kuma1 = createDummyAdapter('kuma_prod', 'uptimekuma');
		const robot = createDummyAdapter('robot_main', 'uptimerobot');

		service.register(kuma1);
		service.register(robot);

		const probeId = toProbeId('custom', 'probe-1');
		const fakeProbe: StoredProbe = {
			id: probeId,
			type: toProbeType('uptimekuma'),
			source: toProbeSource('kuma_prod'),
			name: 'Test Probe',
			url: 'https://test.lan',
			status: 'up',
			responseTime: toProbeResponseTime(50),
			uptime24h: toUptimePercentage(100),
			uptime7d: toUptimePercentage(100),
			lastCheck: Temporal.Now.instant(),
			group: null,
			criticality: 'medium'
		};

		const mockDashboard = {
			getProbe: (id: string) => (id === probeId ? fakeProbe : undefined)
		};

		assert.equal(service.getForProbe(probeId, mockDashboard), kuma1);
	});

	it('should fall back to probe.type when probe.source does not match a registered adapter name', () => {
		const kuma = createDummyAdapter('kuma_prod', 'uptimekuma');
		const robot = createDummyAdapter('robot_main', 'uptimerobot');

		service.register(kuma);
		service.register(robot);

		const probeId = toProbeId('custom', 'probe-2');
		const fakeProbe: StoredProbe = {
			id: probeId,
			type: toProbeType('uptimerobot'),
			source: toProbeSource('unregistered_alias'),
			name: 'Aliased Probe',
			url: 'https://aliased.example.com',
			status: 'up',
			responseTime: toProbeResponseTime(25),
			uptime24h: toUptimePercentage(100),
			uptime7d: toUptimePercentage(100),
			lastCheck: Temporal.Now.instant(),
			group: null,
			criticality: 'medium'
		};

		const mockDashboard = {
			getProbe: (id: string) => (id === probeId ? fakeProbe : undefined)
		};

		assert.equal(service.getForProbe(probeId, mockDashboard), robot);
	});

	it('should resolve adapter for probe via prefix matching when not in dashboard', () => {
		const kumaLan = createDummyAdapter('kuma_lan', 'uptimekuma');
		const robotMain = createDummyAdapter('robot_main', 'uptimerobot');

		service.register(kumaLan);
		service.register(robotMain);

		assert.equal(service.getForProbe(toProbeId('kuma_lan', 42)), kumaLan);
		assert.equal(service.getForProbe(toProbeId('robot_main', 108)), robotMain);
	});

	it('should resolve legacy prefixes (ur, uk, mock)', () => {
		const kuma = createDummyAdapter('uptimekuma', 'uptimekuma', 'uk');
		const robot = createDummyAdapter('uptimerobot', 'uptimerobot', 'ur');
		const mock = createDummyAdapter('mock', 'mock', 'mock');

		service.register(kuma);
		service.register(robot);
		service.register(mock);

		assert.equal(service.getForProbe(toProbeId('ur', 12345)), robot);
		assert.equal(service.getForProbe(toProbeId('uk', 'service_status')), kuma);
		assert.equal(service.getForProbe(toProbeId('mock', 1)), mock);
	});

	it('should resolve mock:3 to mock adapter even when probe.source is uptimerobot in multi-source demo mode', () => {
		const mock = createDummyAdapter('mock', 'mock');
		const robot = createDummyAdapter('uptimerobot', 'uptimerobot');

		service.register(mock);
		service.register(robot);

		const probeId = toProbeId('mock', 3);
		const demoProbe: StoredProbe = {
			id: probeId,
			type: toProbeType('mock'),
			source: toProbeSource('uptimerobot'),
			name: 'Billing & Subscriptions',
			url: 'https://billing.kato.internal',
			status: 'degraded',
			responseTime: toProbeResponseTime(390),
			uptime24h: toUptimePercentage(97.9),
			uptime7d: toUptimePercentage(98.4),
			lastCheck: Temporal.Now.instant(),
			group: 'APIs',
			criticality: 'critical'
		};

		const mockDashboard = {
			getProbe: (id: string) => (id === probeId ? demoProbe : undefined)
		};

		assert.equal(service.getForProbe(probeId, mockDashboard), mock);
	});

	it('should clear store and reset active adapter', () => {
		const mock = createDummyAdapter('mock', 'mock');
		service.register(mock);
		assert.equal(store.size, 1);

		service.clear();
		assert.equal(store.size, 0);
		assert.equal(service.getActive(), null);
		assert.equal(service.getAll().length, 0);
	});
});
