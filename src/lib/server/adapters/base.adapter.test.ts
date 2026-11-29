import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
	toProbeId,
	toProbeType,
	type ProbeId,
	type ProbeStatus,
	type ProbeType,
	type StoredProbe
} from '../../types/probe.type.ts';
import type { Logger } from '../services/logger.ts';
import { Temporal } from '../../shared/temporal.ts';
import { BaseMonitoringAdapter } from './base.adapter.ts';

const noopLogger: Logger = {
	withContext: () => noopLogger,
	log: () => {},
	debug: () => {},
	info: () => {},
	warn: () => {},
	error: () => {}
};

class TestAdapter extends BaseMonitoringAdapter {
	readonly type: ProbeType = toProbeType('mock');
	readonly initials = 'TST';

	constructor(name: string, log: Logger, pollIntervalMs = 45_000) {
		super(name, log, pollIntervalMs);
	}

	protected get defaultPrefix(): string {
		return 'tst';
	}

	protected get defaultAdapterName(): string {
		return 'test';
	}

	async initialize(): Promise<void> {}

	async fetchProbes(): Promise<StoredProbe[]> {
		return Array.from(this.cachedProbes.values());
	}

	public simulateTransition(
		probeId: ProbeId,
		probeName: string,
		status: ProbeStatus,
		now: Temporal.Instant
	): void {
		this.trackIncidentState(probeId, probeName, status, now);
	}

	public runPurge(now: Temporal.Instant): void {
		this.purgeResolvedIncidents(now);
	}

	public runPrune(currentDownIds: ReadonlySet<ProbeId>): void {
		this.pruneRemovedDownMonitors(currentDownIds);
	}
}

describe('BaseMonitoringAdapter', () => {
	it('tracks DOWN to UP transitions and serves per-probe domain history', async () => {
		const adapter = new TestAdapter('test', noopLogger);
		const probeId = toProbeId('tst', 1);
		const start = Temporal.Instant.from('2026-11-29T10:00:00Z');
		const end = Temporal.Instant.from('2026-11-29T10:02:00Z');

		adapter.simulateTransition(probeId, 'Gateway', 'down', start);
		const duringOutage = await adapter.fetchProbeHistory(probeId);
		assert.equal(duringOutage.length, 1);
		assert.equal(duringOutage[0].resolvedAt, null);
		assert.equal(duringOutage[0].startedAt.toString(), '2026-11-29T10:00:00Z');

		adapter.simulateTransition(probeId, 'Gateway', 'up', end);
		const afterRecovery = await adapter.fetchProbeHistory(probeId);
		assert.equal(afterRecovery.length, 1);
		assert.equal(afterRecovery[0].resolvedAt?.toString(), '2026-11-29T10:02:00Z');
		assert.equal(afterRecovery[0].duration?.total({ unit: 'seconds' }), 120);
	});

	it('purges resolved incidents older than 24h and prunes removed down monitors', async () => {
		const adapter = new TestAdapter('test', noopLogger);
		const oldProbeId = toProbeId('tst', 'old');
		const removedProbeId = toProbeId('tst', 'removed');
		const oldStart = Temporal.Instant.from('2026-11-27T10:00:00Z');
		const oldEnd = Temporal.Instant.from('2026-11-27T10:01:00Z');

		adapter.simulateTransition(oldProbeId, 'Old Service', 'down', oldStart);
		adapter.simulateTransition(oldProbeId, 'Old Service', 'up', oldEnd);
		adapter.simulateTransition(removedProbeId, 'Deleted Service', 'down', oldStart);

		adapter.runPrune(new Set());
		adapter.runPurge(Temporal.Instant.from('2026-11-29T12:00:00Z'));

		assert.equal((await adapter.fetchProbeHistory(oldProbeId)).length, 0);
		assert.equal((await adapter.fetchProbeHistory(removedProbeId)).length, 0);
	});

	it('uses configured pollInterval and falls back to adapter default', async () => {
		const a = new TestAdapter('custom', noopLogger, 7000);
		await a.initialize();
		assert.equal(a.getPollingInterval(), 7000);

		const b = new TestAdapter('custom', noopLogger);
		await b.initialize();
		assert.equal(b.getPollingInterval(), 45000);
	});
});
