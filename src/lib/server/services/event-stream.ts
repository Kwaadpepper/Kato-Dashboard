import type { DashboardStreamEvent } from '../../types/dashboard.type.ts';
import {
	StreamSubscriberStore,
	streamSubscriberStore,
	type StreamEventListener
} from '../stores/stream-subscriber.ts';
import { Temporal } from '../../shared/temporal.ts';
import { DashboardService, dashboardService } from './dashboard.ts';

export const DEFAULT_HEARTBEAT_INTERVAL_MS = 15_000;

/**
 * Pure domain service managing SSE stream subscribers, initial snapshot delivery,
 * lazy dashboard delta forwarding, and a single shared heartbeat timer.
 */
export class EventStreamService {
	private readonly dashboard: Pick<DashboardService, 'getState' | 'subscribe'>;
	private readonly subscribers: StreamSubscriberStore;
	private readonly heartbeatIntervalMs: number;
	private dashboardUnsubscribe: (() => void) | null = null;
	private heartbeatTimer: ReturnType<typeof setInterval> | null = null;

	constructor(
		dashboard: Pick<DashboardService, 'getState' | 'subscribe'> = dashboardService,
		subscribers: StreamSubscriberStore = streamSubscriberStore,
		heartbeatIntervalMs: number = DEFAULT_HEARTBEAT_INTERVAL_MS
	) {
		this.dashboard = dashboard;
		this.subscribers = subscribers;
		this.heartbeatIntervalMs = heartbeatIntervalMs;
	}

	/**
	 * Subscribes a listener to the domain event stream.
	 * Immediately delivers an `init` snapshot; if initial delivery throws,
	 * the listener is not registered and no shared resources are started.
	 */
	subscribe(listener: StreamEventListener): () => void {
		try {
			listener({ type: 'init', data: this.dashboard.getState() });
		} catch {
			return () => {};
		}

		this.subscribers.add(listener);
		this.ensureSharedResources();

		let active = true;
		return () => {
			if (!active) return;
			active = false;
			this.subscribers.delete(listener);
			if (this.subscribers.size === 0) {
				this.stopSharedResources();
			}
		};
	}

	/** Returns the number of currently connected stream subscribers. */
	getClientCount(): number {
		return this.subscribers.size;
	}

	/** Clears all subscribers and stops shared heartbeat and dashboard subscriptions. */
	reset(): void {
		this.subscribers.clear();
		this.stopSharedResources();
	}

	private ensureSharedResources(): void {
		if (!this.dashboardUnsubscribe) {
			this.dashboardUnsubscribe = this.dashboard.subscribe((delta) => {
				this.broadcast({ type: 'update', data: delta });
			});
		}

		if (!this.heartbeatTimer) {
			this.heartbeatTimer = setInterval(() => {
				this.broadcast({ type: 'heartbeat', data: Temporal.Now.instant() });
			}, this.heartbeatIntervalMs);
		}
	}

	private stopSharedResources(): void {
		if (this.heartbeatTimer !== null) {
			clearInterval(this.heartbeatTimer);
			this.heartbeatTimer = null;
		}

		if (this.dashboardUnsubscribe !== null) {
			try {
				this.dashboardUnsubscribe();
			} finally {
				this.dashboardUnsubscribe = null;
			}
		}
	}

	private broadcast(event: DashboardStreamEvent): void {
		for (const listener of this.subscribers) {
			try {
				listener(event);
			} catch {
				// Isolate failing listener so other subscribers continue receiving events
			}
		}
	}
}

export const eventStreamService = new EventStreamService();
