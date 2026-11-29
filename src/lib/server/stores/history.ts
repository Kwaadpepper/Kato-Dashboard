import type { StoredIncident } from '#lib/types/incident.type';
import type { ProbeId } from '#lib/types/probe.type';
import { Temporal } from '../../shared/temporal.ts';

/** Memory cache TTL (2 minutes in ms) to preserve provider API call quotas */
export const HISTORY_CACHE_TTL_MS = 2 * 60 * 1000;

/** Upper bound on cached probe histories to prevent unbounded RAM growth */
export const MAX_HISTORY_CACHE_ENTRIES = 500;

export interface CachedHistoryEntry {
	cachedAt: Temporal.Instant;
	incidents: StoredIncident[];
}

/**
 * Bounded, TTL-pruned in-memory store for per-probe incident histories.
 */
export class HistoryStore {
	private readonly entries: Map<ProbeId, CachedHistoryEntry> = new Map();

	get(probeId: ProbeId, now: Temporal.Instant = Temporal.Now.instant()): StoredIncident[] | null {
		const cached = this.entries.get(probeId);
		if (!cached) return null;

		const ageMs = now.epochMilliseconds - cached.cachedAt.epochMilliseconds;
		if (ageMs >= HISTORY_CACHE_TTL_MS) {
			this.entries.delete(probeId);
			return null;
		}

		return cached.incidents;
	}

	set(
		probeId: ProbeId,
		incidents: StoredIncident[],
		now: Temporal.Instant = Temporal.Now.instant()
	): void {
		this.pruneExpired(now);

		if (this.entries.has(probeId)) {
			this.entries.delete(probeId);
		}

		while (this.entries.size >= MAX_HISTORY_CACHE_ENTRIES) {
			const oldestKey = this.entries.keys().next().value;
			if (oldestKey === undefined) break;
			this.entries.delete(oldestKey);
		}

		this.entries.set(probeId, {
			cachedAt: now,
			incidents
		});
	}

	delete(probeId: ProbeId): boolean {
		return this.entries.delete(probeId);
	}

	clear(): void {
		this.entries.clear();
	}

	get size(): number {
		return this.entries.size;
	}

	private pruneExpired(now: Temporal.Instant): void {
		const cutoffMs = now.epochMilliseconds - HISTORY_CACHE_TTL_MS;
		for (const [key, entry] of this.entries) {
			if (entry.cachedAt.epochMilliseconds <= cutoffMs) {
				this.entries.delete(key);
			}
		}
	}
}

export const historyStore = new HistoryStore();
