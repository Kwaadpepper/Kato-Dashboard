import { toApiErrorDTO, toSSEEventDTO } from '#lib/server/mappers';
import { createSSEResponse } from '#lib/server/responses/sse';
import { authService } from '#lib/server/services/auth';
import { eventStreamService } from '#lib/server/services/event-stream';
import { sessionService } from '#lib/server/services/session';
import type { RequestHandler } from './$types';

/**
 * Handles GET requests for the events API endpoint.
 * Subscribes to the event stream and returns Server-Sent Events (SSE) response.
 */
export const GET: RequestHandler = ({ cookies, request }) => {
	if (authService.isEnabled() && !sessionService.hasActiveSession(cookies)) {
		return Response.json(toApiErrorDTO('Unauthorized'), { status: 401 });
	}

	return createSSEResponse(
		(send) => eventStreamService.subscribe((event) => send(toSSEEventDTO(event))),
		{ signal: request.signal }
	);
};
