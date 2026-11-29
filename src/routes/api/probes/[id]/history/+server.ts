import { toApiErrorDTO, toProbeHistoryResponseDTO } from '#lib/server/mappers';
import { getProbeHistoryRequest } from '#lib/server/requests/get-probe-history';
import { authService } from '#lib/server/services/auth';
import { probeHistoryService } from '#lib/server/services/probe-history';
import { sessionService } from '#lib/server/services/session';
import type { RequestHandler } from './$types';

/**
 * GET /api/probes/[id]/history — thin controller delegating to ProbeHistoryService.
 */
export const GET: RequestHandler = async ({ params, cookies }) => {
	if (authService.isEnabled() && !sessionService.hasActiveSession(cookies)) {
		return Response.json(toApiErrorDTO('Unauthorized'), { status: 401 });
	}

	const validation = getProbeHistoryRequest(params);
	if (!validation.ok) {
		return Response.json(toApiErrorDTO('Invalid probe ID', validation.error), { status: 400 });
	}

	const history = await probeHistoryService.getHistory(validation.value.id);
	return Response.json(toProbeHistoryResponseDTO(history));
};
