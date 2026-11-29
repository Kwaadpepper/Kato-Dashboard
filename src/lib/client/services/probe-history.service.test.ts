import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { fetchProbeHistory } from './probe-history.service.ts';

const originalFetch = globalThis.fetch;

function mockFetch(impl: (url: string, init?: RequestInit) => Promise<Response>): void {
	globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) =>
		impl(String(input), init)) as typeof fetch;
}

describe('fetchProbeHistory', () => {
	afterEach(() => {
		globalThis.fetch = originalFetch;
	});

	it('requests the encoded history URL and returns the payload', async () => {
		let requested = '';
		mockFetch(async (url) => {
			requested = url;
			return Response.json({ incidents: [{ id: 'i1' }] });
		});
		const result = await fetchProbeHistory('uk:My Probe/1');
		assert.equal(requested, '/api/probes/uk%3AMy%20Probe%2F1/history');
		assert.equal(result?.incidents.length, 1);
	});

	it('returns null on HTTP error', async () => {
		mockFetch(async () => new Response('nope', { status: 500 }));
		assert.equal(await fetchProbeHistory('p1'), null);
	});

	it('returns null on network error', async () => {
		mockFetch(async () => {
			throw new TypeError('network down');
		});
		assert.equal(await fetchProbeHistory('p1'), null);
	});

	it('returns null on malformed payload', async () => {
		mockFetch(async () => Response.json({ foo: 1 }));
		assert.equal(await fetchProbeHistory('p1'), null);
	});

	it('returns null when the signal is aborted and forwards the signal', async () => {
		const controller = new AbortController();
		let received: AbortSignal | null | undefined;
		mockFetch(async (_url, init) => {
			received = init?.signal;
			if (init?.signal?.aborted) throw new DOMException('aborted', 'AbortError');
			return Response.json({ incidents: [] });
		});
		controller.abort();
		assert.equal(await fetchProbeHistory('p1', controller.signal), null);
		assert.equal(received, controller.signal);
	});
});
