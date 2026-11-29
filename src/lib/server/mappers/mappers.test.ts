import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { IncidentDTO, ProbeDTO } from '../../dtos/index.ts';
import type { DashboardDomainDelta, DashboardSnapshot } from '../../types/dashboard.type.ts';
import { toIncidentId } from '../../types/incident.type.ts';
import { toProbeId } from '../../types/probe.type.ts';
import { toSourceId } from '../../types/source.type.ts';
import { FALLBACK_SETTINGS } from '../config.ts';
import { Temporal } from '../utils/temporal.ts';
import {
	toApiErrorDTO,
	toDashboardDeltaDTO,
	toDashboardStateDTO,
	toHealthCheckResponseDTO,
	toHeartbeatDTO,
	toIncidentDTO,
	toLoginActionErrorDTO,
	toProbeDTO,
	toProbeHistoryResponseDTO,
	toStoredIncident,
	toStoredProbe
} from './index.ts';

describe('Server Domain <-> DTO mappers', () => {
	it('round-trips ProbeDTO through StoredProbe (Temporal.Instant + ProbeId)', () => {
		const dto: ProbeDTO = {
			id: 'uk:1',
			source: 'uptimekuma',
			name: 'DB Primary',
			url: 'db.internal:5432',
			status: 'down',
			responseTime: null,
			uptime24h: 99.95,
			uptime7d: 99.98,
			lastCheck: '2026-11-29T10:00:00Z',
			group: 'Infra',
			criticality: 'critical',
			downSince: '2026-11-29T09:58:00Z'
		};

		const stored = toStoredProbe(dto);
		assert.ok(stored.lastCheck instanceof Temporal.Instant);
		assert.ok(stored.downSince instanceof Temporal.Instant);

		assert.deepEqual(toProbeDTO(stored), dto);
	});

	it('round-trips IncidentDTO through StoredIncident (Temporal.Instant & Duration)', () => {
		const dto: IncidentDTO = {
			id: 'inc:uk:1:1',
			probeId: 'uk:1',
			probeName: 'DB Primary',
			type: 'down',
			startedAt: '2026-11-29T09:55:00Z',
			resolvedAt: '2026-11-29T09:57:05Z',
			duration: 125,
			cause: 'Connection refused'
		};

		const stored = toStoredIncident(dto);
		assert.ok(stored.startedAt instanceof Temporal.Instant);
		assert.ok(stored.resolvedAt instanceof Temporal.Instant);
		assert.ok(stored.duration instanceof Temporal.Duration);
		assert.equal(stored.duration.total({ unit: 'seconds' }), 125);

		assert.deepEqual(toIncidentDTO(stored), dto);
	});

	it('maps DashboardSnapshot, DashboardDomainDelta, and HeartbeatDTO', () => {
		const now = Temporal.Instant.from('2026-11-29T12:00:00Z');
		const probeId = toProbeId('ur', 42);
		const storedProbe = toStoredProbe(
			{
				id: probeId,
				source: 'uptimerobot',
				name: 'Gateway',
				url: 'https://gw.example.com',
				status: 'down',
				responseTime: null,
				uptime24h: 99,
				uptime7d: 99.5,
				lastCheck: now.toString(),
				group: 'Core',
				criticality: 'critical',
				downSince: now.toString()
			},
			now
		);
		const storedInc = toStoredIncident(
			{
				id: toIncidentId(probeId, now),
				probeId,
				probeName: 'Gateway',
				type: 'down',
				startedAt: now.toString(),
				resolvedAt: null,
				duration: null
			},
			now
		);

		const snapshot: DashboardSnapshot = {
			probes: [storedProbe],
			incidents: [storedInc],
			sources: [{ id: toSourceId('uptimerobot'), name: 'uptimerobot' }],
			lastUpdate: now,
			defaultSettings: FALLBACK_SETTINGS
		};

		const stateDto = toDashboardStateDTO(snapshot);
		assert.equal(stateDto.probes.length, 1);
		assert.equal(stateDto.incidents.length, 1);
		assert.equal(stateDto.source, 'uptimerobot');
		assert.equal(stateDto.lastUpdate, '2026-11-29T12:00:00Z');

		const domainDelta: DashboardDomainDelta = {
			changed: [storedProbe],
			removedProbeIds: [],
			newIncidents: [storedInc],
			resolvedIncidentIds: [],
			timestamp: now
		};

		const deltaDto = toDashboardDeltaDTO(domainDelta);
		assert.equal('removedProbeIds' in deltaDto, false);
		assert.equal(deltaDto.changed.length, 1);
		assert.equal(deltaDto.newIncidents.length, 1);
		assert.equal(deltaDto.timestamp, '2026-11-29T12:00:00Z');

		assert.deepEqual(toHeartbeatDTO(now), { timestamp: '2026-11-29T12:00:00Z' });
	});

	it('maps ProbeHistoryResponseDTO, HealthCheckResponseDTO, ApiErrorDTO, and LoginActionErrorDTO', () => {
		const now = Temporal.Instant.from('2026-11-29T12:00:00Z');
		const probeId = toProbeId('uk', 7);
		const storedInc = toStoredIncident(
			{
				id: toIncidentId(probeId, now),
				probeId,
				probeName: 'Redis',
				type: 'down',
				startedAt: now.toString(),
				resolvedAt: null,
				duration: null
			},
			now
		);

		const historyDto = toProbeHistoryResponseDTO(probeId, 'uptimekuma', [storedInc]);
		assert.equal(historyDto.probeId, 'uk:7');
		assert.equal(historyDto.source, 'uptimekuma');
		assert.equal(historyDto.incidents.length, 1);

		const emptySnapshot: DashboardSnapshot = {
			probes: [],
			incidents: [],
			sources: [],
			lastUpdate: now,
			defaultSettings: FALLBACK_SETTINGS
		};
		assert.deepEqual(toHealthCheckResponseDTO(emptySnapshot, now), {
			status: 'ok',
			probes: 0,
			source: 'unknown',
			lastUpdate: '2026-11-29T12:00:00Z',
			timestamp: '2026-11-29T12:00:00Z'
		});

		assert.deepEqual(toApiErrorDTO('Unauthorized'), { error: 'Unauthorized' });
		assert.deepEqual(toApiErrorDTO('Invalid probe ID', { id: 'Invalid input' }), {
			error: 'Invalid probe ID',
			details: { id: 'Invalid input' }
		});
		assert.deepEqual(toLoginActionErrorDTO(), { error: true });
		assert.deepEqual(toLoginActionErrorDTO({ password: 'Password is required' }), {
			error: true,
			errors: { password: 'Password is required' }
		});
	});
});
