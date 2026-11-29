import type { Temporal } from 'temporal-polyfill';
import * as z from 'zod';
import type { Brand } from './brand.type.ts';

/**
 * Operational criticality levels for a probe.
 * Drives smart sort ordering and alert dispatch priority.
 */
export type Criticality = 'critical' | 'high' | 'medium' | 'low';

/** Provider or instance identifier (e.g. "kuma_prod", "primary") */
export type ProbeSource = Brand<string, 'ProbeSource'>;

export const probeSourceSchema = z
	.string()
	.trim()
	.min(1)
	.refine((_): _ is ProbeSource => true);

/** Provider type identifier supplied by an AdapterProvider. */
export type ProbeType = Brand<string, 'ProbeType'>;

export const probeTypeSchema = z
	.string()
	.trim()
	.min(1)
	.refine((_): _ is ProbeType => true);

/**
 * The 6 possible operational statuses of a monitored probe.
 */
export type ProbeStatus = 'up' | 'down' | 'degraded' | 'paused' | 'pending' | 'maintenance';

/** Latest response time in milliseconds (>= 0) */
export type ProbeResponseTime = Brand<number, 'ProbeResponseTime'>;

export const probeResponseTimeSchema = z
	.number()
	.finite()
	.min(0)
	.refine((_): _ is ProbeResponseTime => true);

/** Unique probe identifier prefixed with source/provider (e.g. "primary:12345", "kuma_prod:1") */
export type ProbeId = Brand<string, 'ProbeId'>;

export const probeIdSchema = z.string().regex(/^[^:]+:.+$/).refine((_): _ is ProbeId => true);

/** Unique probe status event identifier */
export type ProbeEventId = Brand<string, 'ProbeEventId'>;

export const probeEventIdSchema = z
	.string()
	.regex(/^evt:[^:]+:.+$/)
	.refine((_): _ is ProbeEventId => true);

/** Calculated uptime percentage (0-100, may include decimals such as 99.95) */
export type UptimePercentage = Brand<number, 'UptimePercentage'>;

export const uptimePercentageSchema = z
	.number()
	.finite()
	.min(0)
	.max(100)
	.refine((_): _ is UptimePercentage => true);

/**
 * Domain probe model stored in ProbeStore using branded Value Objects and Temporal.Instant.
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

/** Validates and brands a provider/instance source name as ProbeSource. */
export function toProbeSource(value: string): ProbeSource {
	return probeSourceSchema.parse(value);
}

/** Validates and brands a provider type identifier as ProbeType. */
export function toProbeType(value: string): ProbeType {
	return probeTypeSchema.parse(value);
}

/** Validates and brands a non-negative response time in ms as ProbeResponseTime. */
export function toProbeResponseTime(value: number): ProbeResponseTime {
	return probeResponseTimeSchema.parse(value);
}

/** Validates and brands a 0..100 uptime percentage as UptimePercentage. */
export function toUptimePercentage(value: number): UptimePercentage {
	return uptimePercentageSchema.parse(value);
}

/** Generates and validates a namespaced ProbeId from a source prefix and provider monitor ID. */
export function toProbeId(prefix: string, rawId: string | number): ProbeId {
	return probeIdSchema.parse(`${prefix}:${rawId}`);
}

/** Generates and validates a canonical ProbeEventId for a probe at a given Temporal.Instant. */
export function toProbeEventId(probeId: ProbeId, timestamp: Temporal.Instant): ProbeEventId {
	return probeEventIdSchema.parse(`evt:${probeId}:${timestamp.epochMilliseconds}`);
}
