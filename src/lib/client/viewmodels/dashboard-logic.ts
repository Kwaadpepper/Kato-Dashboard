import type {
	DashboardDelta,
	NormalizedIncident,
	NormalizedProbe,
	ProbeStatus
} from '#lib/types';
import { mergeClientIncidents } from '../../domain/incidents/retention.ts';

export interface DashboardLogicState {
	probes: readonly NormalizedProbe[];
	previousStatuses: Readonly<Record<string, ProbeStatus>>;
	incidents: readonly NormalizedIncident[];
	selectedProbe: NormalizedProbe | null;
	lastUpdate: string;
}

export interface StatusChangedProbe {
	probe: NormalizedProbe;
	oldStatus: ProbeStatus;
}

export interface ApplyDashboardDeltaResult {
	probes: NormalizedProbe[];
	previousStatuses: Record<string, ProbeStatus>;
	incidents: NormalizedIncident[];
	lastUpdate: string;
	selectedProbe: NormalizedProbe | null;
	upToDownCount: number;
	downToUpCount: number;
	flashingProbeIds: Set<string>;
	statusChangedProbes: StatusChangedProbe[];
}

export interface DownStats {
	downCount: number;
	isCriticalDownRatio: boolean;
}

/** Builds a lookup map of `probeId -> status` for transition detection. */
export function buildInitialStatusMap(
	probes: readonly NormalizedProbe[]
): Record<string, ProbeStatus> {
	const map: Record<string, ProbeStatus> = {};
	for (const probe of probes) {
		map[probe.id] = probe.status;
	}
	return map;
}

/** Computes how many probes are DOWN and whether the >= 30% critical ratio is reached. */
export function computeDownStats(probes: readonly NormalizedProbe[]): DownStats {
	let downCount = 0;
	for (const probe of probes) {
		if (probe.status === 'down') downCount++;
	}
	return {
		downCount,
		isCriticalDownRatio: probes.length > 0 && downCount / probes.length >= 0.3
	};
}

/**
 * Pure state transition for an incoming SSE `DashboardDelta`:
 * - removes deleted probes and their associated incidents
 * - applies updated/added probes, tracking `up -> down` / `down -> up` transitions and flashes
 * - keeps `selectedProbe` synced with the latest probe snapshot (or `null` if removed)
 * - merges new/resolved incidents and purges resolved entries older than 24h
 */
export function applyDashboardDelta(
	state: DashboardLogicState,
	delta: DashboardDelta
): ApplyDashboardDeltaResult {
	let nextProbes: NormalizedProbe[] = [...state.probes];
	const nextPreviousStatuses: Record<string, ProbeStatus> = { ...state.previousStatuses };
	let nextIncidents: NormalizedIncident[] = [...state.incidents];
	let nextSelectedProbe: NormalizedProbe | null = state.selectedProbe;

	if (delta.removedProbeIds && delta.removedProbeIds.length > 0) {
		const removedSet = new Set(delta.removedProbeIds);
		nextProbes = nextProbes.filter((p) => !removedSet.has(p.id));
		for (const remId of delta.removedProbeIds) {
			delete nextPreviousStatuses[remId];
		}
		if (nextSelectedProbe && removedSet.has(nextSelectedProbe.id)) {
			nextSelectedProbe = null;
		}
		nextIncidents = nextIncidents.filter((i) => !removedSet.has(i.probeId));
	}

	let upToDownCount = 0;
	let downToUpCount = 0;
	const flashingProbeIds = new Set<string>();
	const statusChangedProbes: StatusChangedProbe[] = [];

	if (delta.changed.length > 0) {
		const probeMap = new Map(nextProbes.map((p) => [p.id, p]));
		for (const updated of delta.changed) {
			const oldStatus = nextPreviousStatuses[updated.id];
			if (oldStatus && oldStatus !== updated.status) {
				statusChangedProbes.push({ probe: updated, oldStatus });
			}
			if (oldStatus === 'up' && updated.status === 'down') {
				upToDownCount++;
				flashingProbeIds.add(updated.id);
			} else if (oldStatus === 'down' && updated.status === 'up') {
				downToUpCount++;
			}
			nextPreviousStatuses[updated.id] = updated.status;
			probeMap.set(updated.id, updated);
		}

		nextProbes = Array.from(probeMap.values());

		if (nextSelectedProbe && probeMap.has(nextSelectedProbe.id)) {
			nextSelectedProbe = probeMap.get(nextSelectedProbe.id)!;
		}
	}

	if (
		delta.newIncidents.length > 0 ||
		delta.resolvedIncidentIds.length > 0 ||
		(delta.removedIncidentIds?.length ?? 0) > 0 ||
		nextIncidents.some((i) => i.resolvedAt !== null)
	) {
		nextIncidents = mergeClientIncidents(
			nextIncidents,
			delta.newIncidents,
			delta.resolvedIncidentIds,
			delta.timestamp,
			delta.removedIncidentIds ?? []
		);
	}

	return {
		probes: nextProbes,
		previousStatuses: nextPreviousStatuses,
		incidents: nextIncidents,
		lastUpdate: delta.timestamp,
		selectedProbe: nextSelectedProbe,
		upToDownCount,
		downToUpCount,
		flashingProbeIds,
		statusChangedProbes
	};
}
