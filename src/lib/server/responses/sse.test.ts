import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createSSEResponse, formatSSEFrame, SSE_HEADERS, type SSEFrame } from './sse.ts';

describe('SSE HTTP Response transport', () => {
	it('formats SSE frames according to the wire protocol', () => {
		assert.equal(
			formatSSEFrame({ type: 'heartbeat', data: { timestamp: '2026-11-29T12:00:00Z' } }),
			'event: heartbeat\ndata: {"timestamp":"2026-11-29T12:00:00Z"}\n\n'
		);
	});

	it('sets required SSE response headers and streams multiple frames', async () => {
		let sendFn: ((frame: SSEFrame) => void) | null = null;
		let unsubscribed = 0;

		const response = createSSEResponse((send) => {
			sendFn = send;
			send({ type: 'init', data: { ok: true } });
			return () => {
				unsubscribed += 1;
			};
		});

		for (const [key, value] of Object.entries(SSE_HEADERS)) {
			assert.equal(response.headers.get(key), value);
		}

		assert.ok(response.body);
		const reader = response.body.getReader();
		const decoder = new TextDecoder();

		const first = await reader.read();
		assert.equal(first.done, false);
		assert.equal(decoder.decode(first.value), 'event: init\ndata: {"ok":true}\n\n');

		sendFn!({ type: 'heartbeat', data: { timestamp: 't1' } });
		const second = await reader.read();
		assert.equal(second.done, false);
		assert.equal(decoder.decode(second.value), 'event: heartbeat\ndata: {"timestamp":"t1"}\n\n');

		await reader.cancel();
		assert.equal(unsubscribed, 1);
	});

	it('performs idempotent cleanup when AbortSignal fires', async () => {
		const controller = new AbortController();
		let unsubscribed = 0;
		let sendFn: ((frame: SSEFrame) => void) | null = null;

		const response = createSSEResponse(
			(send) => {
				sendFn = send;
				send({ type: 'init', data: { count: 1 } });
				return () => {
					unsubscribed += 1;
				};
			},
			{ signal: controller.signal }
		);

		const reader = response.body!.getReader();
		await reader.read();

		controller.abort();
		assert.equal(unsubscribed, 1);

		// Calling send or cancelling after abort must be safe and idempotent
		assert.doesNotThrow(() => sendFn!({ type: 'heartbeat', data: {} }));
		await reader.cancel();
		assert.equal(unsubscribed, 1);
	});

	it('closes immediately without subscribing when signal is already aborted', async () => {
		const controller = new AbortController();
		controller.abort();

		let subscribeCalled = false;
		const response = createSSEResponse(
			() => {
				subscribeCalled = true;
				return () => {};
			},
			{ signal: controller.signal }
		);

		assert.equal(subscribeCalled, false);
		const reader = response.body!.getReader();
		const chunk = await reader.read();
		assert.equal(chunk.done, true);
	});

	it('cleans up when enqueue throws after stream cancellation', async () => {
		let unsubscribed = 0;
		let sendFn: ((frame: SSEFrame) => void) | null = null;

		const response = createSSEResponse((send) => {
			sendFn = send;
			return () => {
				unsubscribed += 1;
			};
		});

		const reader = response.body!.getReader();
		await reader.cancel();
		assert.equal(unsubscribed, 1);

		assert.doesNotThrow(() => sendFn!({ type: 'update', data: { changed: [] } }));
		assert.equal(unsubscribed, 1);
	});

	it('cleans up when subscribe throws', async () => {
		const controller = new AbortController();
		const response = createSSEResponse(
			() => {
				throw new Error('subscribe failed');
			},
			{ signal: controller.signal }
		);

		const reader = response.body!.getReader();
		const chunk = await reader.read();
		assert.equal(chunk.done, true);
	});
});
