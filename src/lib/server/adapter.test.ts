import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import type { MonitoringAdapter } from '#lib/types';
import { toProbeId } from '../types/probe.type.ts';
import {
    clearAdapters,
    getAdapterByName,
    getAdapterForProbe,
    getAllAdapters,
    registerAdapter
} from './adapter.ts';
import { toStoredProbe } from './mappers/probe.mapper.ts';

function createDummyAdapter(name: string, type?: string): MonitoringAdapter {
	return {
		name,
		type,
		initialize: async () => {},
		fetchProbes: async () => [],
		fetchIncidents: async () => [],
		getPollingInterval: () => 30000
	};
}

describe('Adapter Registry', () => {
	beforeEach(() => {
		clearAdapters();
	});

	it('should register and retrieve multiple adapters by name', () => {
		const kuma1 = createDummyAdapter('kuma_prod', 'uptimekuma');
		const kuma2 = createDummyAdapter('kuma_lan', 'uptimekuma');
		const robot = createDummyAdapter('robot_main', 'uptimerobot');

		registerAdapter(kuma1);
		registerAdapter(kuma2);
		registerAdapter(robot);

		assert.equal(getAllAdapters().length, 3);
		assert.equal(getAdapterByName('kuma_prod'), kuma1);
		assert.equal(getAdapterByName('kuma_lan'), kuma2);
		assert.equal(getAdapterByName('robot_main'), robot);
		assert.equal(getAdapterByName('nonexistent'), undefined);
	});

	it('should set first registered adapter as active adapter fallback', () => {
		const mock = createDummyAdapter('mock');
		const kuma = createDummyAdapter('kuma_prod');

		registerAdapter(mock);
		registerAdapter(kuma);

		assert.equal(getAdapterForProbe(toProbeId('unknown', 999)), mock);
	});

	it('should resolve adapter for probe via probe.source in store', () => {
		const kuma1 = createDummyAdapter('kuma_prod', 'uptimekuma');
		const robot = createDummyAdapter('robot_main', 'uptimerobot');

		registerAdapter(kuma1);
		registerAdapter(robot);

		const fakeProbe = toStoredProbe({
			id: 'custom:probe-1',
			source: 'kuma_prod',
			name: 'Test Probe',
			url: 'https://test.lan',
			status: 'up',
			responseTime: 50,
			uptime24h: 100,
			uptime7d: 100,
			lastCheck: new Date().toISOString(),
			group: null,
			criticality: 'medium'
		});

		const mockStore = {
			getProbe: (id: string) => (id === 'custom:probe-1' ? fakeProbe : undefined)
		};

		const resolved = getAdapterForProbe(toProbeId('custom', 'probe-1'), mockStore);
		assert.equal(resolved, kuma1);
	});

	it('should resolve adapter for probe via prefix matching when not in store', () => {
		const kumaLan = createDummyAdapter('kuma_lan', 'uptimekuma');
		const robotMain = createDummyAdapter('robot_main', 'uptimerobot');

		registerAdapter(kumaLan);
		registerAdapter(robotMain);

		assert.equal(getAdapterForProbe(toProbeId('kuma_lan', 42)), kumaLan);
		assert.equal(getAdapterForProbe(toProbeId('robot_main', 108)), robotMain);
	});

	it('should resolve legacy prefixes (ur, uk, mock)', () => {
		const kuma = createDummyAdapter('uptimekuma', 'uptimekuma');
		const robot = createDummyAdapter('uptimerobot', 'uptimerobot');
		const mock = createDummyAdapter('mock', 'mock');

		registerAdapter(kuma);
		registerAdapter(robot);
		registerAdapter(mock);

		assert.equal(getAdapterForProbe(toProbeId('ur', 12345)), robot);
		assert.equal(getAdapterForProbe(toProbeId('uk', 'service_status')), kuma);
		assert.equal(getAdapterForProbe(toProbeId('mock', 1)), mock);
	});

	it('should resolve mock:3 to mock adapter even when probe.source is uptimerobot in multi-source demo mode', () => {
		const mock = createDummyAdapter('mock', 'mock');
		const robot = createDummyAdapter('uptimerobot', 'uptimerobot');

		registerAdapter(mock);
		registerAdapter(robot);

		const demoProbe = toStoredProbe({
			id: 'mock:3',
			source: 'uptimerobot',
			name: 'Billing & Subscriptions',
			url: 'https://billing.kato.internal',
			status: 'degraded',
			responseTime: 390,
			uptime24h: 97.9,
			uptime7d: 98.4,
			lastCheck: new Date().toISOString(),
			group: 'APIs',
			criticality: 'critical'
		});

		const mockStore = {
			getProbe: (id: string) => (id === 'mock:3' ? demoProbe : undefined)
		};

		assert.equal(getAdapterForProbe(toProbeId('mock', 3), mockStore), mock);
	});
});
