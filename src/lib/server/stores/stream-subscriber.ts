import type { DashboardStreamEvent } from '../../types/dashboard.type.ts';

export type StreamEventListener = (event: DashboardStreamEvent) => void;

/**
 * In-memory store for active SSE domain stream subscribers.
 */
export class StreamSubscriberStore implements Iterable<StreamEventListener> {
	private readonly listeners: Set<StreamEventListener> = new Set();

	add(listener: StreamEventListener): this {
		this.listeners.add(listener);
		return this;
	}

	delete(listener: StreamEventListener): boolean {
		return this.listeners.delete(listener);
	}

	has(listener: StreamEventListener): boolean {
		return this.listeners.has(listener);
	}

	clear(): void {
		this.listeners.clear();
	}

	values(): IterableIterator<StreamEventListener> {
		return this.listeners.values();
	}

	get size(): number {
		return this.listeners.size;
	}

	[Symbol.iterator](): Iterator<StreamEventListener> {
		return this.listeners[Symbol.iterator]();
	}
}

export const streamSubscriberStore = new StreamSubscriberStore();
