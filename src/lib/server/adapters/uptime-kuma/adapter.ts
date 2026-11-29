import {
	toProbeId,
	toProbeResponseTime,
	toProbeSource,
	type Criticality,
	type ProbeId,
	type ProbeResponseTime,
	type ProbeStatus,
	type ProbeType,
	type StoredProbe
} from '../../../types/probe.type.ts';
import type { Logger } from '../../services/logger.ts';
import { Temporal } from '../../utils/temporal.ts';
import { BaseMonitoringAdapter, type RequestError } from '../base.adapter.ts';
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

/**
 * UptimeKuma adapter for Kato Dashboard — parses Prometheus /metrics directly into domain models.
 */
export class UptimeKumaAdapter extends BaseMonitoringAdapter {
	readonly type: ProbeType = UPTIME_KUMA_TYPE;
	readonly initials = UPTIME_KUMA_INITIALS;

	private readonly apiKey: string;
	private readonly baseUrl: string;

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
			const reqErr = err as RequestError;
			if (reqErr?.isAuthError) return;
			this.logger.warn(
				'Warning during initial validation:',
				reqErr?.message || String(err)
			);
		}
	}

	async fetchProbes(): Promise<StoredProbe[]> {
		try {
			const text = await this.fetchMetricsText();
			const statuses = this.parseMetricLines(text, 'monitor_status');
			const responseTimes = this.parseMetricLines(text, 'monitor_response_time');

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

				this.trackIncidentState(probeId, metric.name, status, now);
				if (status === 'down') currentDownIds.add(probeId);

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
					criticality: 'medium' as Criticality,
					...(downSince ? { downSince } : {})
				});
			}

			this.pruneRemovedDownMonitors(currentDownIds);
			this.purgeResolvedIncidents(now);
			this.cachedProbes = newProbesMap;

			return Array.from(this.cachedProbes.values());
		} catch (err: unknown) {
			const reqErr = err as RequestError;
			if (reqErr?.isTimeout) {
				this.logger.warn('Timeout reached during polling, preserving last known state.');
			} else {
				this.logger.warn(
					'Network down or API error, preserving last known state:',
					reqErr?.message || String(err)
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
				return 'up' as ProbeStatus;
			case 2:
				return 'pending' as ProbeStatus;
			case 3:
				return 'maintenance' as ProbeStatus;
			case 0:
			default:
				return 'down' as ProbeStatus;
		}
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

	private parseMetricLines(text: string, metricName: string): Record<string, ParsedMetric> {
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
