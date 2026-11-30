import { toIncidentId, type StoredIncident } from '../../../types/incident.type.ts';
import type { ProbeId } from '../../../types/probe.type.ts';
import { Temporal } from '../../../shared/temporal.ts';

/** Uptime Kuma heartbeat status codes: 0=DOWN, 1=UP, 2=PENDING, 3=MAINTENANCE. */
export const KUMA_STATUS_DOWN = 0;
export const KUMA_STATUS_UP = 1;
export const KUMA_STATUS_PENDING = 2;
export const KUMA_STATUS_MAINTENANCE = 3;

export type KumaHeartbeat = Readonly<{
	status: number;
	time: string;
	msg?: string | null;
	ping?: number | null;
}>;

export interface ParsedHeartbeat {
	readonly status: number;
	readonly at: Temporal.Instant;
	readonly msg: string | undefined;
	readonly ping: number | null;
}

export interface ParsedHeartbeatIncident {
	readonly incident: StoredIncident;
	/** True when no UP/MAINTENANCE beat preceded the opening DOWN beat (window-truncated start). */
	readonly startTruncated: boolean;
}

/**
 * Parses a Kuma heartbeat timestamp. The public status-page API returns UTC times without a
 * zone designator (`YYYY-MM-DD HH:mm:ss.SSS`); ISO strings with a zone are accepted too.
 * Returns null when the value cannot be parsed.
 */
export function parseKumaTime(raw: string): Temporal.Instant | null {
	const value = raw.trim();
	if (!value) return null;
	const hasZone = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(value);
	const iso = value.replace(' ', 'T');
	try {
		return Temporal.Instant.from(hasZone ? iso : `${iso}Z`);
	} catch {
		return null;
	}
}

/** Parses and sorts Kuma heartbeats chronologically (oldest first), dropping unparseable entries. */
export function parseHeartbeats(beats: readonly KumaHeartbeat[]): ParsedHeartbeat[] {
	const parsed: ParsedHeartbeat[] = [];
	for (const b of beats) {
		const at = parseKumaTime(b.time);
		if (at === null) continue;
		const msg = b.msg?.trim() || undefined;
		const ping = typeof b.ping === 'number' && Number.isFinite(b.ping) ? b.ping : null;
		parsed.push({ status: b.status, at, msg, ping });
	}
	return parsed.sort((a, b) => a.at.epochMilliseconds - b.at.epochMilliseconds);
}

/** Returns the most recent valid heartbeat in chronological order, or null if none. */
export function latestHeartbeat(beats: readonly KumaHeartbeat[]): ParsedHeartbeat | null {
	const parsed = parseHeartbeats(beats);
	return parsed.length > 0 ? parsed[parsed.length - 1] : null;
}

/**
 * Derives exact downtime incidents from a monitor's heartbeat history.
 *
 * - a DOWN beat (0) opens an incident at that beat's timestamp;
 * - the first following UP (1) or MAINTENANCE (3) beat closes it;
 * - PENDING (2) and unknown statuses are neutral;
 * - an outage still open at the end of the history is returned with `resolvedAt: null`;
 * - `startTruncated` is true when no UP/MAINTENANCE beat preceded the opening DOWN beat.
 *
 * Incident ids derive from the start instant, so re-processing the same beats is idempotent.
 */
export function heartbeatsToIncidents(
	probeId: ProbeId,
	probeName: string,
	beats: readonly KumaHeartbeat[]
): ParsedHeartbeatIncident[] {
	const parsed = parseHeartbeats(beats);
	const results: ParsedHeartbeatIncident[] = [];

	let sawHealthy = false;
	let open: { startedAt: Temporal.Instant; startTruncated: boolean; cause?: string } | null = null;

	const close = (resolvedAt: Temporal.Instant | null): void => {
		if (!open) return;
		const durationSec =
			resolvedAt === null
				? null
				: Math.max(
						1,
						Math.round((resolvedAt.epochMilliseconds - open.startedAt.epochMilliseconds) / 1000)
					);
		results.push({
			incident: {
				id: toIncidentId(probeId, open.startedAt),
				probeId,
				probeName,
				type: 'down',
				startedAt: open.startedAt,
				resolvedAt,
				duration: durationSec === null ? null : Temporal.Duration.from({ seconds: durationSec }),
				...(open.cause ? { cause: open.cause } : {})
			},
			startTruncated: open.startTruncated
		});
		open = null;
	};

	for (const beat of parsed) {
		if (beat.status === KUMA_STATUS_DOWN) {
			if (!open) {
				open = {
					startedAt: beat.at,
					startTruncated: !sawHealthy,
					...(beat.msg ? { cause: beat.msg } : {})
				};
			}
		} else if (beat.status === KUMA_STATUS_UP || beat.status === KUMA_STATUS_MAINTENANCE) {
			sawHealthy = true;
			close(beat.at);
		}
	}
	close(null);

	return results;
}
