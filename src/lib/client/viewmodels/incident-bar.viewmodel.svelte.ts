import { localeState, marqueeState } from '#lib/client';
import type { NormalizedIncident } from '#lib/types';
import {
	createIncidentQueue,
	type DisplayedIncident,
	type IncidentQueueManager,
	type IncidentQueueState
} from '#lib/client/incidents/incident-queue';

const MIN_MARQUEE_ITEMS = 8;

/** Repeats items so the marquee loops without visual gaps on wide screens. */
export function buildMarqueeItems(items: readonly DisplayedIncident[]): DisplayedIncident[] {
	if (items.length === 0) return [];
	let result = [...items];
	while (result.length < MIN_MARQUEE_ITEMS) result = [...result, ...items];
	return result;
}

export class IncidentBarViewModel {
	isExpanded = $state(false);
	isPaused = $state(false);
	drawerNow = $state(Date.now());
	queueState = $state<IncidentQueueState>();

	readonly locale = $derived(localeState.current);
	readonly marqueeDuration = $derived(marqueeState.duration);
	readonly marqueeItems = $derived(buildMarqueeItems(this.queueState?.displayed ?? []));
	readonly activeCount = $derived(this.queueState?.activeCount ?? 0);
	readonly pendingCount = $derived(this.queueState?.pendingCount ?? 0);
	readonly hasIncidents = $derived(
		(this.queueState?.displayed.length ?? 0) > 0 || this.activeCount > 0
	);

	private readonly queue: IncidentQueueManager;

	constructor(incidents: readonly NormalizedIncident[], tvMode: boolean) {
		this.queue = createIncidentQueue(incidents, tvMode, localeState.current);
		this.queueState = this.queue.getState();
	}

	t = (key: string, params?: Record<string, string | number>): string =>
		localeState.t(key, params);

	/** Pushes new incidents / TV mode into the queue (call from `$effect.pre`). */
	sync(incidents: readonly NormalizedIncident[], tvMode: boolean): void {
		this.queue.setLocale(this.locale);
		this.queue.setIncidents(incidents, tvMode);
		this.queueState = this.queue.getState();
	}

	/** Refreshes the drawer timestamp while expanded; returns cleanup. */
	startDrawerTimer(): () => void {
		this.drawerNow = Date.now();
		const timer = setInterval(() => {
			this.drawerNow = Date.now();
		}, 2000);
		return () => clearInterval(timer);
	}

	/** Cleanup on destroy. */
	destroy = (): void => {
		this.queue.reset();
	};

	handleAnimationIteration = (): void => {
		this.queue.onCycleComplete();
		this.queueState = this.queue.getState();
	};

	toggleExpand = (tvMode = false): void => {
		if (!tvMode) this.isExpanded = !this.isExpanded;
	};

	togglePause = (): void => {
		this.isPaused = !this.isPaused;
	};

	handleWindowKeydown = (event: KeyboardEvent): void => {
		if (event.ctrlKey || event.metaKey || event.altKey) return;
		const target = event.target as HTMLElement | null;
		if (
			target &&
			(target.tagName === 'INPUT' ||
				target.tagName === 'TEXTAREA' ||
				target.tagName === 'SELECT' ||
				target.isContentEditable)
		) {
			return;
		}
		if (event.key === 'p' || event.key === 'P') {
			event.preventDefault();
			this.togglePause();
		}
	};
}
