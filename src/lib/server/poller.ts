import type { MonitoringAdapter } from '#lib/types';
import type { DashboardService } from './services/dashboard';
import { logger, type Logger } from './services/logger.ts';
import { Temporal } from '../shared/temporal.ts';

/**
 * Cleanup function returned by startPolling to stop polling gracefully.
 */
export type StopPolling = () => void;

/**
 * Starts the polling service for a given monitoring adapter.
 *
 * Behavior:
 * - Executes immediately upon invocation (no waiting for the first tick).
 * - Concurrency lock prevents overlapping runs if the adapter takes longer than the interval.
 * - Non-fatal error handling: logs errors and preserves last known state (no crash).
 * - Logs per-cycle stats: probed count and change count.
 *
 * @param adapter   Monitoring adapter to poll.
 * @param dashboard Dashboard service to update.
 * @param log       Logger instance.
 * @returns         A stop() function to terminate polling.
 */
export function startPolling(
	adapter: MonitoringAdapter,
	dashboard: DashboardService,
	log: Logger = logger
): StopPolling {
	const pollerLog = log.withContext('Poller');
	const intervalMs = adapter.getPollingInterval();
	let isPolling = false;
	let timer: ReturnType<typeof setInterval> | null = null;
	let stopped = false;

	/**
	 * Executes a polling cycle: fetches probes and updates store.
	 */
	async function poll(): Promise<void> {
		// Concurrency lock: skip if previous tick is still ongoing
		if (isPolling) {
			pollerLog.warn(`Cycle skipped (previous run still active) - adapter: ${adapter.name}`);
			return;
		}

		isPolling = true;
		try {
			const probes = await adapter.fetchProbes();
			const delta = dashboard.updateProbes(probes, adapter.name);
			const changes = delta
				? delta.changed.length + delta.newIncidents.length + delta.resolvedIncidentIds.length
				: 0;

			let missedCount = 0;
			if (typeof adapter.fetchMissedIncidents === 'function') {
				const missed = await adapter.fetchMissedIncidents();
				missedCount = dashboard.ingestMissedIncidents(missed)?.newIncidents.length ?? 0;
			}

			pollerLog.info(
				`Polled ${probes.length} probes, ${changes + missedCount} changes - adapter: ${adapter.name}` +
					(missedCount > 0 ? ` (${missedCount} between-poll incident(s))` : '')
			);
		} catch (err) {
			// Non-blocking: log error and preserve state
			pollerLog.error(`Error during polling - adapter: ${adapter.name}`, err);
		} finally {
			isPolling = false;
		}
	}

	// Load initial 24h domain incidents before the first poll to avoid duplicating active incidents
	void (async () => {
		try {
			const since = Temporal.Instant.fromEpochMilliseconds(Date.now() - 24 * 60 * 60 * 1000);
			const initialIncidents = await adapter.fetchIncidents(since);
			if (initialIncidents && initialIncidents.length > 0) {
				dashboard.loadInitialIncidents(initialIncidents);
				pollerLog.info(
					`Loaded ${initialIncidents.length} initial incident(s) - adapter: ${adapter.name}`
				);
			}
		} catch (err) {
			pollerLog.warn('Warning while loading initial incidents:', err);
		}

		if (!stopped) {
			await poll();
		}
	})();

	// Start recurring interval
	timer = setInterval(() => {
		if (!stopped) {
			poll();
		}
	}, intervalMs);

	pollerLog.info(`Started - adapter: ${adapter.name}, interval: ${intervalMs}ms`);

	/**
	 * Stops polling gracefully.
	 */
	function stop(): void {
		stopped = true;
		if (timer !== null) {
			clearInterval(timer);
			timer = null;
		}
		pollerLog.info(`Stopped - adapter: ${adapter.name}`);
	}

	return stop;
}

/**
 * Starts independent polling cycles for multiple monitoring adapters.
 *
 * Each adapter runs on its own schedule matching its individual quota and interval.
 * Updates are continuously fed into the shared DashboardService.
 *
 * @param adapters  List of monitoring adapters to poll.
 * @param dashboard Dashboard service to update.
 * @param log       Logger instance.
 * @returns         A unified stop() function to gracefully stop all pollers.
 */
export function startMultiPolling(
	adapters: MonitoringAdapter[],
	dashboard: DashboardService,
	log: Logger = logger
): StopPolling {
	const pollerLog = log.withContext('Poller');
	const stoppers: StopPolling[] = adapters.map((adapter) => startPolling(adapter, dashboard, log));

	return function stopAll(): void {
		for (const stop of stoppers) {
			try {
				stop();
			} catch (err) {
				pollerLog.error('Error stopping poller instance:', err);
			}
		}
	};
}

