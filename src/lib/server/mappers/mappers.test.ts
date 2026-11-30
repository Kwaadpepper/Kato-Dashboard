import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type {
	DashboardDomainDelta,
	DashboardSnapshot,
	DashboardStreamEvent
} from '../../types/dashboard.type.ts';
import { toIncidentId, type StoredIncident } from '../../types/incident.type.ts';
import {
	toProbeId,
	toProbeSource,
	toProbeType,
	toUptimePercentage,
	type StoredProbe
} from '../../types/probe.type.ts';
import { toSourceId } from '../../types/source.type.ts';
import { DEFAULT_CLIENT_SETTINGS } from '../config/index.ts';
import { Temporal } from '../../shared/temporal.ts';
import {
	toApiErrorDTO,
	toClientSettingsDTO,
	toDashboardDeltaDTO,
	toDashboardStateDTO,
	toHealthCheckResponseDTO,
	toHeartbeatDTO,
	toIncidentDTO,
	toLoginActionErrorDTO,
	toProbeDTO,
	toProbeHistoryResponseDTO,
	toSSEEventDTO
} from './index.ts';

describe('Server Domain -> DTO mappers', () => {
	it('maps StoredProbe into a JSON-safe ProbeDTO', () => {
		const lastCheck = Temporal.Instant.from('2026-11-29T10:00:00Z');
		const downSince = Temporal.Instant.from('2026-11-29T09:58:00Z');
		const stored: StoredProbe = {
			id: toProbeId('uk', 1),
			type: toProbeType('uptimekuma'),
			source: toProbeSource('uptimekuma'),
			name: 'DB Primary',
			url: 'db.internal:5432',
			status: 'down',
			responseTime: null,
			uptime24h: toUptimePercentage(99.95),
			uptime7d: toUptimePercentage(99.98),
			lastCheck,
			group: 'Infra',
			criticality: 'critical',
			downSince
		};

		assert.deepEqual(toProbeDTO(stored), {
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
		});

		const withInitials: StoredProbe = {
			...stored,
			sourceInitials: 'UK'
		};
		assert.equal(toProbeDTO(withInitials).sourceInitials, 'UK');
		assert.equal('sourceInitials' in toProbeDTO(stored), false);
	});

	it('maps StoredIncident into a JSON-safe IncidentDTO', () => {
		const probeId = toProbeId('uk', 1);
		const startedAt = Temporal.Instant.from('2026-11-29T09:55:00Z');
		const resolvedAt = Temporal.Instant.from('2026-11-29T09:57:05Z');
		const stored: StoredIncident = {
			id: toIncidentId(probeId, startedAt),
			probeId,
			probeName: 'DB Primary',
			type: 'down',
			startedAt,
			resolvedAt,
			duration: Temporal.Duration.from({ seconds: 125 }),
			cause: 'Connection refused'
		};

		assert.deepEqual(toIncidentDTO(stored), {
			id: toIncidentId(probeId, startedAt),
			probeId: 'uk:1',
			probeName: 'DB Primary',
			type: 'down',
			startedAt: '2026-11-29T09:55:00Z',
			resolvedAt: '2026-11-29T09:57:05Z',
			duration: 125,
			cause: 'Connection refused'
		});
	});

	it('maps DashboardSnapshot, DashboardDomainDelta, and HeartbeatDTO', () => {
		const now = Temporal.Instant.from('2026-11-29T12:00:00Z');
		const probeId = toProbeId('ur', 42);
		const storedProbe: StoredProbe = {
			id: probeId,
			type: toProbeType('uptimerobot'),
			source: toProbeSource('uptimerobot'),
			name: 'Gateway',
			url: 'https://gw.example.com',
			status: 'down',
			responseTime: null,
			uptime24h: toUptimePercentage(99),
			uptime7d: toUptimePercentage(99.5),
			lastCheck: now,
			group: 'Core',
			criticality: 'critical',
			downSince: now
		};
		const storedInc: StoredIncident = {
			id: toIncidentId(probeId, now),
			probeId,
			probeName: 'Gateway',
			type: 'down',
			startedAt: now,
			resolvedAt: null,
			duration: null
		};

		const snapshot: DashboardSnapshot = {
			probes: [storedProbe],
			incidents: [storedInc],
			sources: [{ id: toSourceId('uptimerobot'), name: 'uptimerobot' }],
			lastUpdate: now,
			defaultSettings: DEFAULT_CLIENT_SETTINGS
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
			removedIncidentIds: [],
			timestamp: now
		};

		const deltaDto = toDashboardDeltaDTO(domainDelta);
		assert.equal('removedProbeIds' in deltaDto, false);
		assert.equal('removedIncidentIds' in deltaDto, false);
		assert.equal(deltaDto.changed.length, 1);
		assert.equal(deltaDto.newIncidents.length, 1);
		assert.equal(deltaDto.timestamp, '2026-11-29T12:00:00Z');

		const deltaWithRemovedInc = toDashboardDeltaDTO({
			...domainDelta,
			removedIncidentIds: [storedInc.id]
		});
		assert.deepEqual(deltaWithRemovedInc.removedIncidentIds, [storedInc.id]);

		assert.deepEqual(toHeartbeatDTO(now), { timestamp: '2026-11-29T12:00:00Z' });
	});

	it('maps ProbeHistoryResponseDTO, HealthCheckResponseDTO, ApiErrorDTO, and LoginActionErrorDTO', () => {
		const now = Temporal.Instant.from('2026-11-29T12:00:00Z');
		const probeId = toProbeId('uk', 7);
		const storedInc: StoredIncident = {
			id: toIncidentId(probeId, now),
			probeId,
			probeName: 'Redis',
			type: 'down',
			startedAt: now,
			resolvedAt: null,
			duration: null
		};

		const historyDto = toProbeHistoryResponseDTO({
			probeId,
			source: 'uptimekuma',
			incidents: [storedInc]
		});
		assert.equal(historyDto.probeId, 'uk:7');
		assert.equal(historyDto.source, 'uptimekuma');
		assert.equal(historyDto.incidents.length, 1);

		const emptySnapshot: DashboardSnapshot = {
			probes: [],
			incidents: [],
			sources: [],
			lastUpdate: now,
			defaultSettings: DEFAULT_CLIENT_SETTINGS
		};
		assert.deepEqual(toHealthCheckResponseDTO(emptySnapshot, now), {
			status: 'ok',
			probes: 0,
			source: 'unknown',
			lastUpdate: '2026-11-29T12:00:00Z',
			timestamp: '2026-11-29T12:00:00Z'
		});

		assert.deepEqual(toClientSettingsDTO(DEFAULT_CLIENT_SETTINGS), DEFAULT_CLIENT_SETTINGS);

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

	it('maps DashboardStreamEvent into SSEEventDTO for init, update, and heartbeat', () => {
		const now = Temporal.Instant.from('2026-11-29T12:00:00Z');
		const snapshot: DashboardSnapshot = {
			probes: [],
			incidents: [],
			sources: [{ id: toSourceId('mock'), name: 'mock' }],
			lastUpdate: now,
			defaultSettings: DEFAULT_CLIENT_SETTINGS
		};
		const delta: DashboardDomainDelta = {
			changed: [],
			removedProbeIds: [toProbeId('mock', 1)],
			newIncidents: [],
			resolvedIncidentIds: [],
			removedIncidentIds: [],
			timestamp: now
		};

		const initEvent: DashboardStreamEvent = { type: 'init', data: snapshot };
		const updateEvent: DashboardStreamEvent = { type: 'update', data: delta };
		const heartbeatEvent: DashboardStreamEvent = { type: 'heartbeat', data: now };

		assert.deepEqual(toSSEEventDTO(initEvent), {
			type: 'init',
			data: toDashboardStateDTO(snapshot)
		});
		assert.deepEqual(toSSEEventDTO(updateEvent), {
			type: 'update',
			data: toDashboardDeltaDTO(delta)
		});
		assert.deepEqual(toSSEEventDTO(heartbeatEvent), {
			type: 'heartbeat',
			data: toHeartbeatDTO(now)
		});
	});
});
