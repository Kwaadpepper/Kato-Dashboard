import { toProbeType, type ProbeType } from '../../../types/probe.type.ts';
import { isValidHttpUrl, strictIntEnv } from '../../config/schema.ts';
import type { ConfigIssue, ConfigSource } from '../../config/source.ts';
import { Err, Ok, type Result } from '../../utils/validation.ts';
import type { AdapterConfigParseContext } from '../provider.ts';

export const UPTIME_ROBOT_TYPE: ProbeType = toProbeType('uptimerobot');
export const UPTIME_ROBOT_DEFAULT_PREFIX = 'ur';
export const UPTIME_ROBOT_INITIALS = 'UR';
export const UPTIME_ROBOT_DEFAULT_POLL_INTERVAL = 30_000;
export const UPTIME_ROBOT_DEFAULT_BASE_URL = 'https://api.uptimerobot.com/v3';
export const UPTIME_ROBOT_PLACEHOLDER_API_KEY = 'your_uptimerobot_api_key_here';

export type UptimeRobotConfig = Readonly<{
	id: string;
	apiKey: string;
	baseUrl: string;
	pollInterval: number;
}>;

const pollIntervalSchema = strictIntEnv(UPTIME_ROBOT_DEFAULT_POLL_INTERVAL, { min: 1 });

/**
 * Parses and validates Uptime Robot adapter configuration from a ConfigSource.
 */
export function parseUptimeRobotConfig(
	ctx: AdapterConfigParseContext
): Result<UptimeRobotConfig, ConfigIssue[]> {
	const s = ctx.mode === 'legacy' ? ctx.source.scoped('UPTIMEROBOT_') : ctx.source;
	const issues: ConfigIssue[] = [];

	const apiKey = s.get('API_KEY');
	if (!apiKey) {
		issues.push({
			key: s.resolveKey('API_KEY'),
			message: 'API_KEY is required and must be non-empty'
		});
	}

	const rawBaseUrl = s.get('BASE_URL');
	let baseUrl = UPTIME_ROBOT_DEFAULT_BASE_URL;
	if (rawBaseUrl !== undefined) {
		if (!isValidHttpUrl(rawBaseUrl)) {
			issues.push({
				key: s.resolveKey('BASE_URL'),
				message: `Invalid HTTP/HTTPS URL "${rawBaseUrl}"`
			});
		} else {
			baseUrl = rawBaseUrl.replace(/\/+$/, '');
		}
	}

	const rawPollInterval = s.get('POLL_INTERVAL');
	const pollParsed = pollIntervalSchema.safeParse(rawPollInterval);
	let pollInterval = UPTIME_ROBOT_DEFAULT_POLL_INTERVAL;
	if (!pollParsed.success) {
		issues.push({
			key: s.resolveKey('POLL_INTERVAL'),
			message: pollParsed.error.issues[0]?.message ?? 'Invalid POLL_INTERVAL'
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
			apiKey: apiKey!,
			baseUrl,
			pollInterval
		})
	);
}

/**
 * Returns true if legacy Uptime Robot credentials are configured and not a placeholder.
 */
export function canAutoDetectUptimeRobot(source: ConfigSource): boolean {
	const val = source.get('UPTIMEROBOT_API_KEY');
	return val !== undefined && val.toLowerCase() !== UPTIME_ROBOT_PLACEHOLDER_API_KEY;
}
