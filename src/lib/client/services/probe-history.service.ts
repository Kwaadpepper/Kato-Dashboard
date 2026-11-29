import type { ProbeHistoryResponseDTO } from '#lib/dtos';

/**
 * Fetches the server-side incident history of a probe.
 *
 * Never throws: returns `null` on HTTP error, network failure, abort or
 * malformed payload so callers can silently fall back to in-memory incidents.
 */
export async function fetchProbeHistory(
	probeId: string,
	signal?: AbortSignal
): Promise<ProbeHistoryResponseDTO | null> {
	try {
		const res = await fetch(`/api/probes/${encodeURIComponent(probeId)}/history`, { signal });
		if (!res.ok) return null;
		const data: unknown = await res.json();
		if (
			typeof data !== 'object' ||
			data === null ||
			!('incidents' in data) ||
			!Array.isArray(data.incidents)
		) {
			return null;
		}
		return data as ProbeHistoryResponseDTO;
	} catch {
		return null;
	}
}
