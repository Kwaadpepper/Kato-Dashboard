import {
    toIncidentId,
    type IncidentId,
    type StoredIncident
} from '../../types/incident.type.ts';
import type { MonitoringAdapter } from '../../types/index.ts';
import type { ProbeId, ProbeStatus, ProbeType, StoredProbe } from '../../types/probe.type.ts';
import type { Logger } from '../services/logger.ts';
import {
	INCIDENT_RETENTION_MS,
	MAX_RESOLVED_INCIDENTS
} from '../../domain/incidents/retention.ts';
import { Temporal } from '../../shared/temporal.ts';

export interface ActiveIncidentInfo {
	incidentId: IncidentId;
	startedAt: Temporal.Instant;
	probeName: string;
}

export class AdapterRequestError extends Error {
	readonly status?: number;
	readonly isAuthError: boolean;
	readonly isTimeout: boolean;

	constructor(
		message: string,
		options?: { status?: number; isAuthError?: boolean; isTimeout?: boolean }
	) {
		super(message);
		this.name = 'AdapterRequestError';
		this.status = options?.status;
		this.isAuthError = options?.isAuthError ?? false;
		this.isTimeout = options?.isTimeout ?? false;
	}
}

export interface HttpFetchOptions {
	headers?: Record<string, string>;
	timeoutMs?: number;
	maxRetries?: number;
	authErrorStatuses?: number[];
	authErrorMessage?: string;
	backoff429DelaysMs?: number[];
}

/**
 * Shared base class for monitoring adapters.
 *
 * Acts as the provider anti-corruption base: subclasses parse raw external payloads
 * and emit pure domain objects (`StoredProbe`, `StoredIncident`, `Temporal.Instant`).
 */
export abstract class BaseMonitoringAdapter implements MonitoringAdapter {
	readonly name: string;
	abstract readonly type: ProbeType;
	abstract readonly initials: string;

	protected cachedProbes: Map<ProbeId, StoredProbe> = new Map();
	protected readonly downMonitors: Map<ProbeId, ActiveIncidentInfo> = new Map();
	protected resolvedIncidents: StoredIncident[] = [];
	/** Incidents inferred between two polls, drained by the poller via fetchMissedIncidents(). */
	protected missedIncidents: StoredIncident[] = [];

	protected readonly logger: Logger;
	protected readonly pollIntervalMs: number;

	constructor(name: string, logger: Logger, pollIntervalMs: number) {
		this.name = name;
		this.logger = logger;
		this.pollIntervalMs = pollIntervalMs;
	}

	protected abstract get defaultPrefix(): string;
	protected abstract get defaultAdapterName(): string;

	get idPrefix(): string {
		return this.name === this.defaultAdapterName ? this.defaultPrefix : this.name;
	}

	abstract initialize(): Promise<void>;
	abstract fetchProbes(): Promise<StoredProbe[]>;

	getPollingInterval(): number {
		return this.pollIntervalMs;
	}

	/**
	 * Returns currently active (DOWN) and recently resolved domain incidents from in-memory tracking.
	 */
	async fetchIncidents(since: Temporal.Instant): Promise<StoredIncident[]> {
		const sinceMs = since.epochMilliseconds;
		const incidents: StoredIncident[] = [];

		for (const [probeId, downInfo] of this.downMonitors.entries()) {
			incidents.push({
				id: downInfo.incidentId,
				probeId,
				probeName: downInfo.probeName,
				type: 'down',
				startedAt: downInfo.startedAt,
				resolvedAt: null,
				duration: null
			});
		}

		for (const resolved of this.resolvedIncidents) {
			const startedMs = resolved.startedAt.epochMilliseconds;
			const resolvedMs = resolved.resolvedAt ? resolved.resolvedAt.epochMilliseconds : 0;
			if (startedMs >= sinceMs || resolvedMs >= sinceMs) {
				incidents.push({ ...resolved });
			}
		}

		this.purgeResolvedIncidents();

		return incidents.sort(
			(a, b) => b.startedAt.epochMilliseconds - a.startedAt.epochMilliseconds
		);
	}

	/**
	 * Drains incidents detected between two polls. Default: those queued by the adapter itself.
	 */
	async fetchMissedIncidents(): Promise<StoredIncident[]> {
		const drained = this.missedIncidents;
		this.missedIncidents = [];
		return drained;
	}

	/**
	 * Default in-memory per-probe domain incident history.
	 * Subclasses with remote log endpoints may override and combine with this.
	 */
	async fetchProbeHistory(probeId: ProbeId): Promise<StoredIncident[]> {
		return this.getMemoryProbeHistory(probeId);
	}

	// ============================================================================
	// PROTECTED SHARED HELPERS
	// ============================================================================

	/**
	 * Tracks DOWN / recovery transitions in memory using Temporal domain primitives.
	 */
	protected trackIncidentState(
		probeId: ProbeId,
		probeName: string,
		status: ProbeStatus,
		now: Temporal.Instant
	): void {
		if (status === 'down') {
			if (!this.downMonitors.has(probeId)) {
				this.downMonitors.set(probeId, {
					incidentId: toIncidentId(probeId, now),
					startedAt: now,
					probeName
				});
			}
		} else if (this.downMonitors.has(probeId)) {
			const downInfo = this.downMonitors.get(probeId)!;
			const durationSec = Math.max(
				1,
				Math.round((now.epochMilliseconds - downInfo.startedAt.epochMilliseconds) / 1000)
			);

			this.resolvedIncidents.push({
				id: downInfo.incidentId,
				probeId,
				probeName: downInfo.probeName,
				type: 'down',
				startedAt: downInfo.startedAt,
				resolvedAt: now,
				duration: Temporal.Duration.from({ seconds: durationSec })
			});
			this.downMonitors.delete(probeId);
		}
	}

	/**
	 * Removes tracked DOWN entries for monitors that no longer exist upstream.
	 */
	protected pruneRemovedDownMonitors(currentDownIds: ReadonlySet<ProbeId>): void {
		for (const downId of this.downMonitors.keys()) {
			if (!currentDownIds.has(downId)) {
				this.downMonitors.delete(downId);
			}
		}
	}

	/**
	 * Purges resolved incidents older than 24h and enforces a hard upper bound in RAM.
	 */
	protected purgeResolvedIncidents(now: Temporal.Instant = Temporal.Now.instant()): void {
		const cutoffMs = now.epochMilliseconds - INCIDENT_RETENTION_MS;
		this.resolvedIncidents = this.resolvedIncidents.filter((inc) => {
			if (!inc.resolvedAt) return true;
			return inc.resolvedAt.epochMilliseconds >= cutoffMs;
		});
		if (this.resolvedIncidents.length > MAX_RESOLVED_INCIDENTS) {
			this.resolvedIncidents = this.resolvedIncidents.slice(-MAX_RESOLVED_INCIDENTS);
		}
	}

	/**
	 * Returns in-memory active + resolved domain incidents for a single probe, newest first.
	 */
	protected getMemoryProbeHistory(probeId: ProbeId): StoredIncident[] {
		const incidents: StoredIncident[] = [];

		const active = this.downMonitors.get(probeId);
		if (active) {
			incidents.push({
				id: active.incidentId,
				probeId,
				probeName: active.probeName,
				type: 'down',
				startedAt: active.startedAt,
				resolvedAt: null,
				duration: null,
				cause: 'Confirmed ongoing outage'
			});
		}

		for (const resolved of [...this.resolvedIncidents, ...this.missedIncidents]) {
			if (resolved.probeId === probeId) {
				incidents.push({ ...resolved });
			}
		}

		return incidents.sort(
			(a, b) => b.startedAt.epochMilliseconds - a.startedAt.epochMilliseconds
		);
	}

	/**
	 * Executes an HTTP GET with timeout, retry on abort, auth error tagging, and optional 429 backoff.
	 */
	protected async fetchWithTimeout(
		url: string,
		options: HttpFetchOptions,
		attempt = 1
	): Promise<Response> {
		const timeoutMs = options.timeoutMs ?? 10_000;
		const maxRetries = options.maxRetries ?? 1;
		const authStatuses = options.authErrorStatuses ?? [401];
		const controller = new AbortController();
		const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

		try {
			const response = await fetch(url, {
				method: 'GET',
				headers: options.headers,
				signal: controller.signal
			});

			clearTimeout(timeoutId);

			if (authStatuses.includes(response.status)) {
				const msg = options.authErrorMessage ?? `Unauthorized (${response.status})`;
				this.logger.error(msg);
				throw new AdapterRequestError(msg, { status: response.status, isAuthError: true });
			}

			if (response.status === 429 && options.backoff429DelaysMs) {
				const maxAttempts = options.backoff429DelaysMs.length;
				this.logger.warn(
					`Rate limit 429 received on ${url}. Attempt ${attempt}/${maxAttempts}`
				);
				if (attempt <= maxAttempts) {
					const delay =
						options.backoff429DelaysMs[attempt - 1] ??
						options.backoff429DelaysMs[maxAttempts - 1];
					this.logger.warn(
						`Exponential backoff: waiting ${delay / 1000}s before retrying...`
					);
					await new Promise((resolve) => setTimeout(resolve, delay));
					return this.fetchWithTimeout(url, options, attempt + 1);
				}
				throw new AdapterRequestError(
					`429 Too Many Requests: Rate limit exceeded after ${maxAttempts} retries`,
					{ status: 429 }
				);
			}

			if (!response.ok) {
				throw new AdapterRequestError(`HTTP error ${response.status}: ${response.statusText}`, {
					status: response.status
				});
			}

			return response;
		} catch (err: unknown) {
			clearTimeout(timeoutId);

			if (err instanceof AdapterRequestError && err.isAuthError) {
				throw err;
			}

			if ((err instanceof Error && err.name === 'AbortError') || controller.signal.aborted) {
				if (attempt <= maxRetries) {
					this.logger.warn(
						`Timeout (>${timeoutMs / 1000}s) reached on ${url}. Retrying (${attempt}/${maxRetries})...`
					);
					return this.fetchWithTimeout(url, options, attempt + 1);
				}
				this.logger.warn(
					`Consecutive timeout (>${timeoutMs / 1000}s) on ${url}. Request skipped.`
				);
				throw new AdapterRequestError(`Timeout >${timeoutMs / 1000}s`, { isTimeout: true });
			}

			throw err;
		}
	}
}
