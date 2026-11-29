import type { Temporal } from 'temporal-polyfill';
import * as z from 'zod';

/**
 * Operational criticality levels for a probe.
 * Drives smart sort ordering and alert dispatch priority.
 */
export type Criticality = 'critical' | 'high' | 'medium' | 'low';

/** Provider or instance identifier (e.g. "kuma_prod", "primary") */
export type ProbeSource = string;

/** Provider type identifier supplied by an AdapterProvider. */
export type ProbeType = string;

/**
 * The 6 possible operational statuses of a monitored probe.
 */
export type ProbeStatus = 'up' | 'down' | 'degraded' | 'paused' | 'pending' | 'maintenance';

/** Latest response time in milliseconds */
export type ProbeResponseTime = number;

/** Unique probe identifier prefixed with source/provider (e.g. "primary:12345", "kuma_prod:1") */
export type ProbeId = string & { readonly __brand: unique symbol };

export const probeIdSchema = z.string().regex(/^[^:]+:.+$/).refine((_): _ is ProbeId => true);

/** Unique probe status event identifier */
export type ProbeEventId = string & { readonly __brand: unique symbol };

export const probeEventIdSchema = z
	.string()
	.regex(/^evt:[^:]+:.+$/)
	.refine((_): _ is ProbeEventId => true);

/** Calculated uptime percentage (0-100, may include decimals such as 99.95) */
export type UptimePercentage = number;

/**
 * Domain probe model stored in ProbeStore using branded ProbeId and Temporal.Instant.
 */
export interface StoredProbe {
	id: ProbeId;
	type: ProbeType;
	source: ProbeSource;
	sourceInitials?: string;
	name: string;
	url: string;
	status: ProbeStatus;
	responseTime: ProbeResponseTime | null;
	uptime24h: UptimePercentage | null;
	uptime7d: UptimePercentage | null;
	lastCheck: Temporal.Instant;
	group: string | null;
	criticality: Criticality;
	downSince?: Temporal.Instant;
}

/**
 * Chronological probe status transition event (UP, DOWN, DEGRADED) used in UI timeline.
 */
export interface ProbeStatusEvent {
	id: string;
	status: ProbeStatus;
	timestamp: string;
	resolvedAt?: string | null;
	duration?: number | null;
	cause?: string;
}

/** Generates a namespaced ProbeId from a source prefix and provider monitor ID. */
export function toProbeId(prefix: string, rawId: string | number): ProbeId {
	const id = `${prefix}:${rawId}`;
	return id as ProbeId;
}

/** Generates a canonical ProbeEventId for a probe at a given Temporal.Instant. */
export function toProbeEventId(probeId: ProbeId, timestamp: Temporal.Instant): ProbeEventId {
	const id = `evt:${probeId}:${timestamp.epochMilliseconds}`;
	return id as ProbeEventId;
}
