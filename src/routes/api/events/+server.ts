import { toSSEEventDTO } from '#lib/server/mappers';
import { createSSEResponse } from '#lib/server/responses/sse';
import { eventStreamService } from '#lib/server/services/event-stream';
import type { RequestHandler } from './$types';

/**
 * Handles GET requests for the events API endpoint (auth enforced centrally by hooks.server.ts).
 * Subscribes to the domain event stream and returns a Server-Sent Events (SSE) response.
 */
export const GET: RequestHandler = ({ request }) => {
	return createSSEResponse(
		(send) => eventStreamService.subscribe((event) => send(toSSEEventDTO(event))),
		{ signal: request.signal }
	);
};
