import type { SSEEventDTO } from '#lib/dtos';
import {
	toApiErrorDTO,
	toDashboardDeltaDTO,
	toDashboardStateDTO,
	toHeartbeatDTO
} from '#lib/server/mappers';
import { authService } from '#lib/server/services/auth';
import { dashboardService } from '#lib/server/services/dashboard';
import { sessionService } from '#lib/server/services/session';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = ({ cookies, request }) => {
	if (authService.isEnabled() && !sessionService.hasActiveSession(cookies)) {
		return Response.json(toApiErrorDTO('Unauthorized'), { status: 401 });
	}

	let unsubscribe: (() => void) | null = null;
	let heartbeatInterval: ReturnType<typeof setInterval> | null = null;
	let streamController: ReadableStreamDefaultController<Uint8Array> | null = null;
	let isCleanedUp = false;

	const cleanup = () => {
		if (isCleanedUp) return;
		isCleanedUp = true;

		try {
			request.signal.removeEventListener('abort', cleanup);
		} catch {
			// Ignore if already removed
		}

		if (unsubscribe) {
			try {
				unsubscribe();
			} catch (err) {
				console.error('[SSE] Error during unsubscription:', err);
			}
			unsubscribe = null;
		}

		if (heartbeatInterval) {
			clearInterval(heartbeatInterval);
			heartbeatInterval = null;
		}

		if (streamController) {
			try {
				streamController.close();
			} catch {
				// Controller already closed or cancelled
			}
			streamController = null;
		}

		console.log('[SSE] Client disconnected, cleanup completed.');
	};

	// Listen for client abort (e.g. closed tab or dropped TCP connection)
	if (request.signal.aborted) {
		cleanup();
	} else {
		request.signal.addEventListener('abort', cleanup, { once: true });
	}

	const stream = new ReadableStream<Uint8Array>({
		start(controller) {
			streamController = controller;

			if (isCleanedUp || request.signal.aborted) {
				cleanup();
				return;
			}

			const encoder = new TextEncoder();

			const sendEvent = <T extends SSEEventDTO['type']>(
				event: T,
				data: Extract<SSEEventDTO, { type: T }>['data']
			) => {
				if (isCleanedUp) return;
				try {
					const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
					controller.enqueue(encoder.encode(payload));
				} catch (err) {
					console.error('[SSE] Error sending data, closing connection:', err);
					cleanup();
				}
			};

			// 1. Immediate initial snapshot delivery (Domain -> DashboardStateDTO)
			sendEvent('init', toDashboardStateDTO(dashboardService.getState()));

			// 2. Subscribe to dashboardService for domain delta updates (Domain -> DashboardDeltaDTO)
			unsubscribe = dashboardService.subscribe((delta) => {
				sendEvent('update', toDashboardDeltaDTO(delta));
			});

			// 3. Periodic heartbeat to keep TCP connection alive (HeartbeatDTO)
			heartbeatInterval = setInterval(() => {
				sendEvent('heartbeat', toHeartbeatDTO());
			}, 15_000);
		},
		cancel() {
			// Mandatory cleanup on client disconnect to prevent memory leaks
			cleanup();
		}
	});

	return new Response(stream, {
		headers: {
			'Content-Type': 'text/event-stream',
			'Cache-Control': 'no-cache',
			'Connection': 'keep-alive',
			// Prevent proxy buffering (e.g. Nginx, Traefik)
			'X-Accel-Buffering': 'no'
		}
	});
};
