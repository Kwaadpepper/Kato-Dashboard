import type { NormalizedIncident, NormalizedProbe } from '#lib/types';
import { STATUS_STYLES, getStatusLabel } from '../presentation/status-style.ts';
import {
	build24hSlots,
	buildProbeHistoryEvents,
	computeProbeHistoryStats
} from '../../domain/incidents/history.ts';
import { getSourceBadge } from '../presentation/source-badge.ts';
import { fetchProbeHistory, localeState, preferencesState } from '#lib/client';
import { formatDownDuration, mergeProbeDetailIncidents } from './probe-detail-logic.ts';

const REFRESH_INTERVAL_MS = 5000;

/**
 * ViewModel of the probe detail drawer.
 * Must be instantiated during component initialisation (it registers `$effect`s).
 */
export class ProbeDetailViewModel {
	serverIncidents = $state<NormalizedIncident[] | null>(null);
	isFetchingHistory = $state(false);
	nowTime = $state(Date.now());

	readonly #getProbe: () => NormalizedProbe | null;
	readonly #getIncidents: () => NormalizedIncident[];

	constructor(getProbe: () => NormalizedProbe | null, getIncidents: () => NormalizedIncident[]) {
		this.#getProbe = getProbe;
		this.#getIncidents = getIncidents;
		const probeId = $derived(getProbe()?.id ?? null);

		// Auto-refresh clock while a probe is open
		$effect(() => {
			if (!probeId) return;
			this.nowTime = Date.now();
			const timer = setInterval(() => {
				this.nowTime = Date.now();
			}, REFRESH_INTERVAL_MS);
			return () => clearInterval(timer);
		});

		// Background server history fetch, cancelled on probe change/close
		$effect(() => {
			const id = probeId;
			this.serverIncidents = null;
			this.isFetchingHistory = false;
			if (!id) return;

			const controller = new AbortController();
			this.isFetchingHistory = true;
			void fetchProbeHistory(id, controller.signal).then((data) => {
				if (controller.signal.aborted) return;
				if (data) this.serverIncidents = [...data.incidents];
				this.isFetchingHistory = false;
			});
			return () => controller.abort();
		});
	}

	get probe(): NormalizedProbe | null {
		return this.#getProbe();
	}

	get isAnonymized(): boolean {
		return preferencesState.anonymizeEnabled;
	}

	get locale() {
		return localeState.current;
	}

	t = (key: string, params?: Record<string, string | number>): string => localeState.t(key, params);

	mergedIncidents = $derived.by(() =>
		mergeProbeDetailIncidents(
			this.#getProbe(),
			this.#getIncidents(),
			this.serverIncidents,
			preferencesState.anonymizeEnabled
		)
	);

	slots = $derived(build24hSlots(this.mergedIncidents, this.nowTime, localeState.current));

	historyEvents = $derived.by(() => {
		const probe = this.#getProbe();
		return probe ? buildProbeHistoryEvents(probe, this.mergedIncidents, this.nowTime) : [];
	});

	historyStats = $derived.by(() => {
		const probe = this.#getProbe();
		return probe ? computeProbeHistoryStats(probe, this.mergedIncidents, this.nowTime) : null;
	});

	sourceBadge = $derived.by(() => {
		const probe = this.#getProbe();
		return probe ? getSourceBadge(probe.source, probe.sourceInitials) : null;
	});

	statusStyle = $derived.by(() => {
		const probe = this.#getProbe();
		return (probe && STATUS_STYLES[probe.status]) ?? STATUS_STYLES.up;
	});

	statusLabel = $derived.by(() => {
		const probe = this.#getProbe();
		return probe ? getStatusLabel(probe.status, localeState.current) : '';
	});

	downDuration = $derived.by(() =>
		formatDownDuration(
			this.#getProbe()?.downSince,
			this.nowTime,
			localeState.current,
			localeState.t('detailModal.recent')
		)
	);
}
