import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import type {
	DashboardDomainDelta,
	DashboardSnapshot,
	DashboardStreamEvent
} from '../../types/dashboard.type.ts';
import { toProbeId } from '../../types/probe.type.ts';
import { toSourceId } from '../../types/source.type.ts';
import { DEFAULT_CLIENT_SETTINGS } from '../config/index.ts';
import { StreamSubscriberStore } from '../stores/stream-subscriber.ts';
import { Temporal } from '../../shared/temporal.ts';
import type { DeltaCallback } from './dashboard.ts';
import { EventStreamService } from './event-stream.ts';

function createStubDashboard() {
	const now = Temporal.Instant.from('2026-11-29T12:00:00Z');
	const snapshot: DashboardSnapshot = {
		probes: [],
		incidents: [],
		sources: [{ id: toSourceId('mock'), name: 'mock' }],
		lastUpdate: now,
		defaultSettings: DEFAULT_CLIENT_SETTINGS
	};

	const listeners = new Set<DeltaCallback>();
	let subscribeCalls = 0;
	let unsubscribeCalls = 0;

	return {
		snapshot,
		getSubscribeCalls: () => subscribeCalls,
		getUnsubscribeCalls: () => unsubscribeCalls,
		emitDelta: (delta: DashboardDomainDelta) => {
			for (const cb of listeners) {
				cb(delta);
			}
		},
		service: {
			getState: () => snapshot,
			subscribe: (cb: DeltaCallback) => {
				subscribeCalls += 1;
				listeners.add(cb);
				return () => {
					unsubscribeCalls += 1;
					listeners.delete(cb);
				};
			}
		}
	};
}

describe('EventStreamService', () => {
	const activeServices: EventStreamService[] = [];

	afterEach(() => {
		while (activeServices.length > 0) {
			activeServices.pop()?.reset();
		}
	});

	it('delivers an immediate init snapshot on subscribe', () => {
		const stub = createStubDashboard();
		const store = new StreamSubscriberStore();
		const stream = new EventStreamService(stub.service, store, 50);
		activeServices.push(stream);

		const received: DashboardStreamEvent[] = [];
		const unsub = stream.subscribe((event) => {
			received.push(event);
		});

		assert.equal(received.length, 1);
		assert.equal(received[0].type, 'init');
		assert.deepEqual(received[0].data, stub.snapshot);
		assert.equal(stream.getClientCount(), 1);
		assert.equal(stub.getSubscribeCalls(), 1);

		unsub();
		assert.equal(stream.getClientCount(), 0);
		assert.equal(stub.getUnsubscribeCalls(), 1);
	});

	it('does not leak subscription or register listener if initial delivery throws', () => {
		const stub = createStubDashboard();
		const store = new StreamSubscriberStore();
		const stream = new EventStreamService(stub.service, store, 50);
		activeServices.push(stream);

		const unsub = stream.subscribe(() => {
			throw new Error('init write failed');
		});

		assert.equal(stream.getClientCount(), 0);
		assert.equal(stub.getSubscribeCalls(), 0);
		assert.doesNotThrow(() => unsub());
	});

	it('forwards dashboard deltas as update events and shares a single dashboard subscription', () => {
		const stub = createStubDashboard();
		const store = new StreamSubscriberStore();
		const stream = new EventStreamService(stub.service, store, 50);
		activeServices.push(stream);

		const eventsA: DashboardStreamEvent[] = [];
		const eventsB: DashboardStreamEvent[] = [];

		const unsubA = stream.subscribe((event) => eventsA.push(event));
		const unsubB = stream.subscribe((event) => eventsB.push(event));

		assert.equal(stream.getClientCount(), 2);
		assert.equal(stub.getSubscribeCalls(), 1);

		const delta: DashboardDomainDelta = {
			changed: [],
			removedProbeIds: [toProbeId('mock', 1)],
			newIncidents: [],
			resolvedIncidentIds: [],
			removedIncidentIds: [],
			timestamp: Temporal.Instant.from('2026-11-29T12:01:00Z')
		};
		stub.emitDelta(delta);

		assert.equal(eventsA.length, 2);
		assert.equal(eventsA[1].type, 'update');
		assert.deepEqual(eventsA[1].data, delta);

		assert.equal(eventsB.length, 2);
		assert.equal(eventsB[1].type, 'update');
		assert.deepEqual(eventsB[1].data, delta);

		unsubA();
		assert.equal(stream.getClientCount(), 1);
		assert.equal(stub.getUnsubscribeCalls(), 0);

		unsubB();
		assert.equal(stream.getClientCount(), 0);
		assert.equal(stub.getUnsubscribeCalls(), 1);
	});

	it('starts a single shared heartbeat timer on first client and stops it when last disconnects', async () => {
		const stub = createStubDashboard();
		const store = new StreamSubscriberStore();
		const stream = new EventStreamService(stub.service, store, 20);
		activeServices.push(stream);

		const heartbeatsA: Temporal.Instant[] = [];
		const heartbeatsB: Temporal.Instant[] = [];

		const unsubA = stream.subscribe((event) => {
			if (event.type === 'heartbeat') heartbeatsA.push(event.data);
		});
		const unsubB = stream.subscribe((event) => {
			if (event.type === 'heartbeat') heartbeatsB.push(event.data);
		});

		await new Promise((resolve) => setTimeout(resolve, 55));

		assert.ok(heartbeatsA.length >= 2, `expected >= 2 heartbeats, got ${heartbeatsA.length}`);
		assert.equal(heartbeatsA.length, heartbeatsB.length);

		unsubA();
		unsubB();

		const countAtDisconnect = heartbeatsA.length;
		await new Promise((resolve) => setTimeout(resolve, 45));
		assert.equal(heartbeatsA.length, countAtDisconnect);
	});

	it('makes unsubscribe idempotent and isolates failing listeners', () => {
		const stub = createStubDashboard();
		const store = new StreamSubscriberStore();
		const stream = new EventStreamService(stub.service, store, 50);
		activeServices.push(stream);

		let callCount = 0;
		const unsubFailing = stream.subscribe((event) => {
			callCount += 1;
			if (event.type === 'update') {
				throw new Error('broken client');
			}
		});

		const healthyEvents: DashboardStreamEvent[] = [];
		const unsubHealthy = stream.subscribe((event) => {
			healthyEvents.push(event);
		});

		stub.emitDelta({
			changed: [],
			removedProbeIds: [],
			newIncidents: [],
			resolvedIncidentIds: [],
			removedIncidentIds: [],
			timestamp: Temporal.Instant.from('2026-11-29T12:02:00Z')
		});

		assert.equal(callCount, 2);
		assert.equal(healthyEvents.length, 2);

		unsubFailing();
		unsubFailing();
		assert.equal(stream.getClientCount(), 1);

		unsubHealthy();
		unsubHealthy();
		assert.equal(stream.getClientCount(), 0);
		assert.equal(stub.getUnsubscribeCalls(), 1);
	});

	it('reset() clears subscribers and stops shared resources', () => {
		const stub = createStubDashboard();
		const store = new StreamSubscriberStore();
		const stream = new EventStreamService(stub.service, store, 20);
		activeServices.push(stream);

		stream.subscribe(() => {});
		stream.subscribe(() => {});
		assert.equal(stream.getClientCount(), 2);

		stream.reset();
		assert.equal(stream.getClientCount(), 0);
		assert.equal(stub.getUnsubscribeCalls(), 1);
	});
});
