import { toProbeType, type ProbeType } from '../../../types/probe.type.ts';
import { isValidHttpUrl, strictIntEnv } from '../../config/schema.ts';
import type { ConfigIssue, ConfigSource } from '../../config/source.ts';
import { Err, Ok, type Result } from '../../utils/validation.ts';
import type { AdapterConfigParseContext } from '../provider.ts';

export const UPTIME_KUMA_TYPE: ProbeType = toProbeType('uptimekuma');
export const UPTIME_KUMA_DEFAULT_PREFIX = 'uk';
export const UPTIME_KUMA_INITIALS = 'UK';
export const UPTIME_KUMA_DEFAULT_POLL_INTERVAL = 60_000;
export const UPTIME_KUMA_PLACEHOLDER_URL = 'https://kuma.example.com';

export type UptimeKumaConfig = Readonly<{
	id: string;
	baseUrl: string;
	apiKey?: string;
	pollInterval: number;
}>;

const pollIntervalSchema = strictIntEnv(UPTIME_KUMA_DEFAULT_POLL_INTERVAL, { min: 1 });

/**
 * Parses and validates Uptime Kuma adapter configuration from a ConfigSource.
 */
export function parseUptimeKumaConfig(
	ctx: AdapterConfigParseContext
): Result<UptimeKumaConfig, ConfigIssue[]> {
	const s = ctx.mode === 'legacy' ? ctx.source.scoped('UPTIME_KUMA_') : ctx.source;
	const issues: ConfigIssue[] = [];

	const rawUrl = s.get('URL');
	let baseUrl = '';
	if (!rawUrl) {
		issues.push({
			key: s.resolveKey('URL'),
			message: `${s.resolveKey('URL')} is required`
		});
	} else if (!isValidHttpUrl(rawUrl)) {
		issues.push({
			key: s.resolveKey('URL'),
			message: `${s.resolveKey('URL')} must be a valid HTTP or HTTPS URL`
		});
	} else {
		baseUrl = rawUrl.replace(/\/+$/, '');
	}

	const apiKey = s.get('API_KEY');
	const rawPollInterval = s.get('POLL_INTERVAL');
	const pollParsed = pollIntervalSchema.safeParse(rawPollInterval);

	let pollInterval = UPTIME_KUMA_DEFAULT_POLL_INTERVAL;
	if (!pollParsed.success) {
		const message = pollParsed.error.issues[0]?.message ?? 'Invalid poll interval';
		issues.push({
			key: s.resolveKey('POLL_INTERVAL'),
			message
		});
	} else {
		pollInterval = pollParsed.data;
	}

	if (issues.length > 0) {
		return Err(issues);
	}

	return Ok(
		Object.freeze({
			id: ctx.id,
			baseUrl,
			...(apiKey !== undefined ? { apiKey } : {}),
			pollInterval
		})
	);
}

/**
 * Auto-detects legacy Uptime Kuma configuration when UPTIME_KUMA_URL is set to a non-placeholder URL.
 */
export function canAutoDetectUptimeKuma(source: ConfigSource): boolean {
	const val = source.get('UPTIME_KUMA_URL');
	if (!val) return false;
	return val.toLowerCase().replace(/\/+$/, '') !== UPTIME_KUMA_PLACEHOLDER_URL;
}
