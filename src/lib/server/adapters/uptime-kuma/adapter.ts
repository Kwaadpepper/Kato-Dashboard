import { toIncidentId } from '../../../types/incident.type.ts';
import {
	toProbeId,
	toProbeResponseTime,
	toProbeSource,
	type ProbeId,
	type ProbeResponseTime,
	type ProbeStatus,
	type ProbeType,
	type StoredProbe
} from '../../../types/probe.type.ts';
import type { Logger } from '../../services/logger.ts';
import { Temporal } from '../../../shared/temporal.ts';
import { AdapterRequestError, BaseMonitoringAdapter } from '../base.adapter.ts';
import {
	UPTIME_KUMA_DEFAULT_PREFIX,
	UPTIME_KUMA_INITIALS,
	UPTIME_KUMA_TYPE,
	type UptimeKumaConfig
} from './config.ts';

/** Parsed line from the Prometheus /metrics endpoint */
interface ParsedMetric {
	name: string;
	type: string;
	url: string;
	value: number;
}

/** Kuma 1d uptime ratio drops smaller than this are float noise, not an outage. */
const RATIO_DROP_EPSILON = 1e-6;
const SECONDS_PER_DAY = 86_400;

/**
 * UptimeKuma adapter for Kato Dashboard — parses Prometheus /metrics directly into domain models.
 */
export class UptimeKumaAdapter extends BaseMonitoringAdapter {
	readonly type: ProbeType = UPTIME_KUMA_TYPE;
	readonly initials = UPTIME_KUMA_INITIALS;

	private readonly apiKey: string;
	private readonly baseUrl: string;
	/** Previous 1d uptime ratio per probe, used to detect outages shorter than the poll interval. */
	private readonly previousRatios = new Map<ProbeId, number>();

	protected get defaultPrefix(): string {
		return UPTIME_KUMA_DEFAULT_PREFIX;
	}

	protected get defaultAdapterName(): string {
		return UPTIME_KUMA_TYPE;
	}

	constructor(config: UptimeKumaConfig, logger: Logger) {
		super(config.id, logger.withContext('UptimeKuma'), config.pollInterval);
		this.baseUrl = config.baseUrl.replace(/\/+$/, '');
		this.apiKey = (config.apiKey ?? '').trim();
	}

	async initialize(): Promise<void> {
		try {
			const text = await this.fetchMetricsText();
			const statuses = this.parseMetricLines(text, 'monitor_status');
			this.logger.info(
				`Connected to ${this.baseUrl}. Monitors found: ${Object.keys(statuses).length}`
			);
		} catch (err: unknown) {
			if (err instanceof AdapterRequestError && err.isAuthError) return;
			this.logger.warn(
				'Warning during initial validation:',
				err instanceof Error ? err.message : String(err)
			);
		}
	}

	async fetchProbes(): Promise<StoredProbe[]> {
		try {
			const text = await this.fetchMetricsText();
			const statuses = this.parseMetricLines(text, 'monitor_status');
			const responseTimes = this.parseMetricLines(text, 'monitor_response_time');
			const ratios1d = this.parseMetricLines(text, 'monitor_uptime_ratio', { window: '1d' });

			const now = Temporal.Now.instant();
			const newProbesMap = new Map<ProbeId, StoredProbe>();
			const currentDownIds = new Set<ProbeId>();
			const useDefaultInitials = this.name === this.defaultAdapterName;

			for (const [key, metric] of Object.entries(statuses)) {
				const probeId = toProbeId(this.idPrefix, key);
				const status = this.mapStatus(metric.value);
				const rawRt = responseTimes[key]?.value;
				const responseTime: ProbeResponseTime | null =
					rawRt !== undefined && rawRt !== null && rawRt >= 0
						? toProbeResponseTime(rawRt)
						: null;

				const hadDownTracked = this.downMonitors.has(probeId);
				const resolvedBefore = this.resolvedIncidents.length;
				this.trackIncidentState(probeId, metric.name, status, now);
				if (status === 'down') currentDownIds.add(probeId);

				this.inferMissedOutage(probeId, metric.name, status, ratios1d[key]?.value, now, {
					observedDown:
						hadDownTracked ||
						status === 'down' ||
						this.resolvedIncidents.length > resolvedBefore
				});

				const downSince = this.downMonitors.get(probeId)?.startedAt;

				newProbesMap.set(probeId, {
					id: probeId,
					type: this.type,
					source: toProbeSource(this.name),
					...(useDefaultInitials ? { sourceInitials: this.initials } : {}),
					name: metric.name,
					url: metric.url,
					status,
					responseTime,
					uptime24h: null,
					uptime7d: null,
					lastCheck: now,
					group: null,
					criticality: 'medium',
					...(downSince ? { downSince } : {})
				});
			}

			this.pruneRemovedDownMonitors(currentDownIds);
			this.purgeResolvedIncidents(now);
			this.cachedProbes = newProbesMap;

			return Array.from(this.cachedProbes.values());
		} catch (err: unknown) {
			if (err instanceof AdapterRequestError && err.isTimeout) {
				this.logger.warn('Timeout reached during polling, preserving last known state.');
			} else {
				this.logger.warn(
					'Network down or API error, preserving last known state:',
					err instanceof Error ? err.message : String(err)
				);
			}
			return Array.from(this.cachedProbes.values());
		}
	}

	// ============================================================================
	// PROVIDER-SPECIFIC HELPERS
	// ============================================================================

	/**
	 * Maps Uptime Kuma Prometheus monitor_status numeric values to Kato ProbeStatus:
	 * 0 -> down, 1 -> up, 2 -> pending, 3 -> maintenance
	 */
	private mapStatus(value: number): ProbeStatus {
		switch (value) {
			case 1:
				return 'up';
			case 2:
				return 'pending';
			case 3:
				return 'maintenance';
			case 0:
			default:
				return 'down';
		}
	}

	/**
	 * Uptime Kuma exposes no incident history through its Prometheus endpoint, so an outage that
	 * starts and ends between two polls leaves monitor_status untouched. Its 1d uptime ratio,
	 * however, drops (1 down minute ≈ 1/1440). When the ratio drops while the probe was never
	 * observed down, record a micro-outage whose duration is estimated from the drop.
	 */
	private inferMissedOutage(
		probeId: ProbeId,
		probeName: string,
		status: ProbeStatus,
		ratio: number | undefined,
		now: Temporal.Instant,
		ctx: { observedDown: boolean }
	): void {
		if (ratio === undefined) return;
		const previous = this.previousRatios.get(probeId);
		this.previousRatios.set(probeId, ratio);

		if (previous === undefined || ctx.observedDown || status === 'paused') return;
		const drop = previous - ratio;
		if (drop <= RATIO_DROP_EPSILON) return;

		const durationSec = Math.max(1, Math.round(drop * SECONDS_PER_DAY));
		const startedAt = Temporal.Instant.fromEpochMilliseconds(
			now.epochMilliseconds - durationSec * 1000
		);
		this.missedIncidents.push({
			id: toIncidentId(probeId, startedAt),
			probeId,
			probeName,
			type: 'down',
			startedAt,
			resolvedAt: now,
			duration: Temporal.Duration.from({ seconds: durationSec }),
			cause: 'Micro-outage between two polls (estimated from the 24h uptime ratio)'
		});
	}

	private async fetchMetricsText(): Promise<string> {
		const headers: Record<string, string> = { Accept: 'text/plain' };
		if (this.apiKey) {
			const encoded = Buffer.from(`:${this.apiKey}`).toString('base64');
			headers['Authorization'] = `Basic ${encoded}`;
		}

		const response = await this.fetchWithTimeout(`${this.baseUrl}/metrics`, {
			headers,
			authErrorStatuses: [401, 403],
			authErrorMessage: 'Unauthorized - check UPTIME_KUMA_API_KEY.'
		});
		return response.text();
	}

	private parseMetricLines(
		text: string,
		metricName: string,
		requiredLabels: Record<string, string> = {}
	): Record<string, ParsedMetric> {
		const result: Record<string, ParsedMetric> = {};
		const prefix = `${metricName}{`;

		for (const line of text.split('\n')) {
			if (!line.startsWith(prefix)) continue;

			const closeBrace = line.lastIndexOf('}');
			if (closeBrace === -1 || closeBrace < prefix.length) continue;

			const labelStr = line.slice(prefix.length, closeBrace);
			const afterBrace = line.slice(closeBrace + 1).trimStart();
			const spaceIdx = afterBrace.indexOf(' ');
			const valueStr = spaceIdx === -1 ? afterBrace : afterBrace.slice(0, spaceIdx);
			const value = Number.parseFloat(valueStr);
			if (Number.isNaN(value)) continue;

			const labels = this.parseLabels(labelStr);
			if (Object.entries(requiredLabels).some(([k, v]) => labels[k] !== v)) continue;
			const name = labels['monitor_name'] || '';
			if (!name) continue;

			const portSuffix = labels['monitor_port'] ? `:${labels['monitor_port']}` : '';
			const url =
				labels['monitor_url'] ||
				(labels['monitor_hostname'] ? `${labels['monitor_hostname']}${portSuffix}` : '');

			result[encodeURIComponent(name)] = {
				name,
				type: labels['monitor_type'] || '',
				url,
				value
			};
		}

		return result;
	}

	private parseLabels(labelStr: string): Record<string, string> {
		const labels: Record<string, string> = {};
		let remaining = labelStr;

		while (remaining.length > 0) {
			const eqIdx = remaining.indexOf('="');
			if (eqIdx === -1) break;

			const key = remaining.slice(0, eqIdx).trim();
			remaining = remaining.slice(eqIdx + 2);

			const closeQuote = remaining.indexOf('"');
			if (closeQuote === -1) break;

			labels[key] = remaining.slice(0, closeQuote);
			remaining = remaining.slice(closeQuote + 1);
			if (remaining.startsWith(',')) remaining = remaining.slice(1);
		}

		return labels;
	}
}
