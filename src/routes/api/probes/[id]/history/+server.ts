import { toApiErrorDTO, toProbeHistoryResponseDTO } from '#lib/server/mappers';
import { getProbeHistoryRequest } from '#lib/server/requests/get-probe-history';
import { probeHistoryService } from '#lib/server/services/probe-history';
import type { RequestHandler } from './$types';

/**
 * GET /api/probes/[id]/history — thin controller delegating to ProbeHistoryService
 * (auth enforced centrally by hooks.server.ts).
 */
export const GET: RequestHandler = async ({ params }) => {
	const validation = getProbeHistoryRequest(params);
	if (!validation.ok) {
		return Response.json(toApiErrorDTO('Invalid probe ID', validation.error), { status: 400 });
	}

	const history = await probeHistoryService.getHistory(validation.value.id);
	return Response.json(toProbeHistoryResponseDTO(history));
};
