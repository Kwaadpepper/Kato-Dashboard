export interface SSEFrame {
	type: string;
	data: unknown;
}

export const SSE_HEADERS = {
	'Content-Type': 'text/event-stream',
	'Cache-Control': 'no-cache',
	Connection: 'keep-alive',
	// Prevent proxy buffering (e.g. Nginx, Traefik)
	'X-Accel-Buffering': 'no'
} as const;

/** Formats an SSE frame into the standard wire protocol string. */
export function formatSSEFrame(frame: SSEFrame): string {
	return `event: ${frame.type}\ndata: ${JSON.stringify(frame.data)}\n\n`;
}

/**
 * Creates a streaming HTTP Response for Server-Sent Events with idempotent
 * cleanup on AbortSignal, stream cancellation, and enqueue failures.
 */
export function createSSEResponse<T extends SSEFrame>(
	subscribe: (send: (frame: T) => void) => () => void,
	options?: { signal?: AbortSignal }
): Response {
	const signal = options?.signal;
	const encoder = new TextEncoder();

	let unsubscribe: (() => void) | null = null;
	let streamController: ReadableStreamDefaultController<Uint8Array> | null = null;
	let isCleanedUp = false;

	const cleanup = () => {
		if (isCleanedUp) return;
		isCleanedUp = true;

		if (signal) {
			try {
				signal.removeEventListener('abort', cleanup);
			} catch {
				// Ignore if already removed
			}
		}

		if (unsubscribe) {
			try {
				unsubscribe();
			} catch {
				// Ignore errors during unsubscription
			}
			unsubscribe = null;
		}

		if (streamController) {
			try {
				streamController.close();
			} catch {
				// Controller already closed or cancelled
			}
			streamController = null;
		}
	};

	const stream = new ReadableStream<Uint8Array>({
		start(controller) {
			streamController = controller;

			if (signal?.aborted) {
				cleanup();
				return;
			}

			if (signal) {
				signal.addEventListener('abort', cleanup, { once: true });
			}

			const send = (frame: T) => {
				if (isCleanedUp) return;
				try {
					controller.enqueue(encoder.encode(formatSSEFrame(frame)));
				} catch {
					cleanup();
				}
			};

			try {
				const unsub = subscribe(send);
				if (isCleanedUp || signal?.aborted) {
					try {
						unsub();
					} catch {
						// Ignore
					}
					cleanup();
				} else {
					unsubscribe = unsub;
				}
			} catch {
				cleanup();
			}
		},
		cancel() {
			cleanup();
		}
	});

	return new Response(stream, {
		headers: SSE_HEADERS
	});
}
