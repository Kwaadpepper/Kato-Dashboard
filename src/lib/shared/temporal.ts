import { Temporal } from 'temporal-polyfill';

export { Temporal };

/**
 * Parses an ISO 8601 timestamp into a Temporal.Instant, falling back cleanly
 * when a provider supplies a non-strict date string or invalid value.
 */
export function parseInstant(
	iso: string | undefined | null,
	fallback: Temporal.Instant = Temporal.Now.instant()
): Temporal.Instant {
	if (!iso) return fallback;
	try {
		return Temporal.Instant.from(iso);
	} catch {
		const ms = Date.parse(iso);
		if (!Number.isNaN(ms)) {
			return Temporal.Instant.fromEpochMilliseconds(ms);
		}
		return fallback;
	}
}
