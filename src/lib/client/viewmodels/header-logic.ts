import type { NormalizedProbe } from '#lib/types';

export type HeaderConnectionStatus = 'connected' | 'disconnected' | 'reconnecting';

export interface ProbeCounts {
	total: number;
	up: number;
	down: number;
	degraded: number;
	paused: number;
	pending: number;
	maintenance: number;
	/** Percentage 0-100 of UP probes (100 when there are no probes). */
	upRatio: number;
}

export type FreshnessLevel = 'green' | 'amber' | 'red';

export interface Freshness {
	seconds: number;
	isRed: boolean;
	level: FreshnessLevel;
	cssClass: string;
}

/** Single-pass O(n) status counting. */
export function computeProbeCounts(probes: readonly NormalizedProbe[]): ProbeCounts {
	let up = 0;
	let down = 0;
	let degraded = 0;
	let paused = 0;
	let pending = 0;
	let maintenance = 0;
	for (const probe of probes) {
		switch (probe.status) {
			case 'up':
				up++;
				break;
			case 'down':
				down++;
				break;
			case 'degraded':
				degraded++;
				break;
			case 'paused':
				paused++;
				break;
			case 'pending':
				pending++;
				break;
			case 'maintenance':
				maintenance++;
				break;
		}
	}
	const total = probes.length;
	return {
		total,
		up,
		down,
		degraded,
		paused,
		pending,
		maintenance,
		upRatio: total > 0 ? (up / total) * 100 : 100
	};
}

export function getScoreColor(upRatio: number): string {
	if (upRatio > 95) return 'var(--status-up-text)';
	if (upRatio > 80) return 'var(--status-degraded-text)';
	return 'var(--status-down-text)';
}

export function computeFreshness(
	lastUpdate: string,
	nowMs: number,
	connectionStatus: HeaderConnectionStatus
): Freshness {
	let seconds = 0;
	if (lastUpdate) {
		const updateMs = new Date(lastUpdate).getTime();
		seconds = Number.isNaN(updateMs) ? 0 : Math.max(0, Math.floor((nowMs - updateMs) / 1000));
	}
	const isRed = connectionStatus !== 'connected' || seconds >= 60;
	const level: FreshnessLevel = isRed ? 'red' : seconds < 30 ? 'green' : 'amber';
	const cssClass =
		level === 'red'
			? 'freshness-indicator-red font-bold animate-pulse'
			: level === 'green'
				? 'freshness-indicator-green'
				: 'freshness-indicator-amber';
	return { seconds, isRed, level, cssClass };
}
