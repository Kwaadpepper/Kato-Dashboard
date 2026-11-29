import { toProbeType, type ProbeType } from '../../../types/probe.type.ts';
import { strictIntEnv } from '../../config/schema.ts';
import type { ConfigIssue } from '../../config/source.ts';
import { Err, Ok, type Result } from '../../../shared/result.ts';
import type { AdapterConfigParseContext } from '../provider.ts';

export const MOCK_TYPE: ProbeType = toProbeType('mock');
export const MOCK_DEFAULT_PREFIX = 'mock';
export const MOCK_INITIALS = 'MOCK';
export const MOCK_DEFAULT_COUNT = 50;
export const MOCK_DEFAULT_POLL_INTERVAL = 5_000;

export type MockConfig = Readonly<{
	id: string;
	count: number;
	pollInterval: number;
}>;

/**
 * Parses and validates MockAdapter configuration from a ConfigSource.
 */
export function parseMockConfig(
	ctx: AdapterConfigParseContext
): Result<MockConfig, ConfigIssue[]> {
	const s = ctx.mode === 'legacy' ? ctx.source.scoped('KATO_MOCK_') : ctx.source;
	const issues: ConfigIssue[] = [];

	const countResult = strictIntEnv(MOCK_DEFAULT_COUNT, { min: 1 }).safeParse(s.get('COUNT'));
	if (!countResult.success) {
		issues.push({
			key: s.resolveKey('COUNT'),
			message: countResult.error.issues[0]?.message ?? 'Invalid mock probe count'
		});
	}

	const pollResult = strictIntEnv(MOCK_DEFAULT_POLL_INTERVAL, { min: 1 }).safeParse(
		s.get('POLL_INTERVAL')
	);
	if (!pollResult.success) {
		issues.push({
			key: s.resolveKey('POLL_INTERVAL'),
			message: pollResult.error.issues[0]?.message ?? 'Invalid mock poll interval'
		});
	}

	if (!countResult.success || !pollResult.success || issues.length > 0) {
		return Err(issues);
	}

	return Ok(
		Object.freeze({
			id: ctx.id,
			count: countResult.data,
			pollInterval: pollResult.data
		})
	);
}
