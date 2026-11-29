import {
	connectSSE,
	emitMultipleStatusChangesNotification,
	emitProbeStatusNotification,
	enterTvMode,
	exitTvMode,
	localeState,
	onTvModeChange,
	playAlertCritical,
	playAlertDown,
	playAlertRecovery,
	preferencesState,
	startInactivityDetection,
	themeState,
	toggleFullscreen,
	unlockAudio
} from '#lib/client';
import type { ConnectionStatus, Theme, TranslationKey } from '#lib/client';
import { anonymizeStore } from '#lib/client/stores/preferences.store';
import type {
	DashboardDelta,
	DashboardState,
	GridLayout,
	NormalizedIncident,
	NormalizedProbe,
	ProbeStatus
} from '#lib/types';
import { anonymizeIncidents, anonymizeProbe, anonymizeProbes } from '#lib/domain/probes/anonymize';
import { calculateGrid } from '#lib/client/layout/grid-calculator';
import { sortProbesSmart } from '#lib/domain/probes/sort';
import {
	applyDashboardDelta,
	buildInitialStatusMap,
	computeDownStats
} from './dashboard-logic.ts';

export interface DashboardMountOptions {
	getGridContainer: () => HTMLElement | null;
	cleanTvParamFromUrl: () => void;
	initialTvParam: boolean;
	initialAnonymizeParam: boolean;
}

const THEME_CYCLE: readonly Theme[] = ['dark', 'light', 'amoled'];

export class DashboardViewModel {
	// --- Reactive state ---
	probes = $state<NormalizedProbe[]>([]);
	incidents = $state<NormalizedIncident[]>([]);
	lastUpdate = $state('');
	connectionStatus = $state<ConnectionStatus>('connected');
	previousStatuses = $state<Record<string, ProbeStatus>>({});
	flashingProbeIds = $state<Set<string>>(new Set());
	containerFlashing = $state(false);
	selectedProbe = $state<NormalizedProbe | null>(null);
	isHelpOpen = $state(false);
	isTvMode = $state(false);
	forceZeroScroll = $state(true);
	containerWidth = $state(1920);
	containerHeight = $state(992);
	innerWidth = $state(1920);
	pullDistance = $state(0);
	isRefreshing = $state(false);

	// --- Timers & subscriptions ---
	private disconnectSSE: (() => void) | null = null;
	private flashTimer: ReturnType<typeof setTimeout> | null = null;
	private probeFlashTimer: ReturnType<typeof setTimeout> | null = null;
	private cleanTvParamFn: () => void = () => {};
	#urlAnonymizeOverride = $state<boolean | null>(null);

	constructor(
		initialState?: DashboardState | null,
		initialTvParam = false,
		initialAnonymizeParam = false
	) {
		const initialProbes = initialState?.probes ? [...initialState.probes] : [];
		this.probes = initialProbes;
		this.incidents = initialState?.incidents ? [...initialState.incidents] : [];
		this.lastUpdate = initialState?.lastUpdate ?? '';
		this.previousStatuses = buildInitialStatusMap(initialProbes);
		this.isTvMode = initialTvParam;
		this.#urlAnonymizeOverride = initialAnonymizeParam ? true : null;
	}

	// --- Localization ---
	readonly locale = $derived(localeState.current);
	readonly t = (
		key: TranslationKey | string,
		params?: Record<string, string | number>
	): string => localeState.t(key, params);

	// --- Derived state ---
	readonly isAnonymized = $derived(
		this.#urlAnonymizeOverride ?? preferencesState.anonymizeEnabled
	);
	readonly isMobile = $derived(this.innerWidth < 768);
	readonly isCompactHeader = $derived(this.isTvMode || this.probes.length > 100);
	readonly isPulling = $derived(this.pullDistance > 0);

	private readonly downStats = $derived(computeDownStats(this.probes));
	readonly downCount = $derived(this.downStats.downCount);
	readonly isCriticalDownRatio = $derived(this.downStats.isCriticalDownRatio);

	readonly displayedProbes = $derived(anonymizeProbes(this.probes, this.isAnonymized));
	readonly displayedIncidents = $derived(
		anonymizeIncidents(this.incidents, this.probes, this.isAnonymized)
	);
	readonly displayedSelectedProbe = $derived.by(() => {
		if (!this.selectedProbe) return null;
		const idx = this.probes.findIndex((p) => p.id === this.selectedProbe!.id);
		const rawProbe = idx >= 0 ? this.probes[idx] : this.selectedProbe;
		if (!this.isAnonymized) return rawProbe;
		return anonymizeProbe(rawProbe, idx >= 0 ? idx : undefined);
	});

	readonly sortedProbes = $derived(sortProbesSmart(this.displayedProbes));
	readonly activeIncidentCount = $derived(
		this.displayedIncidents.filter((i) => i.resolvedAt === null).length
	);

	readonly layout: GridLayout = $derived(
		calculateGrid({
			viewportWidth: this.containerWidth,
			viewportHeight: this.containerHeight,
			probeCount: this.sortedProbes.length,
			headerHeight: 0,
			incidentBarHeight: 0,
			isMobile: this.isMobile,
			forceZeroScroll: this.isMobile && this.forceZeroScroll
		})
	);

	// --- Lifecycle ---
	mount(options: DashboardMountOptions): () => void {
		this.cleanTvParamFn = options.cleanTvParamFromUrl;
		this.isTvMode = options.initialTvParam;
		this.#urlAnonymizeOverride = options.initialAnonymizeParam ? true : null;

		const unsubAnonymize = anonymizeStore.subscribe(
			() => {
				this.#urlAnonymizeOverride = null;
			},
			{ immediate: false }
		);

		this.setupSSE();

		if (options.initialTvParam) {
			void enterTvMode(options.getGridContainer());
		}

		const unsubTv = onTvModeChange((active) => {
			this.isTvMode = active;
			if (!active) {
				this.cleanTvParamFn();
			}
		});

		let cleanupInactivity = () => {};
		if (options.initialTvParam) {
			cleanupInactivity = startInactivityDetection(30_000, () => {
				void enterTvMode(options.getGridContainer());
			});
		}

		const unlockHandler = () => {
			unlockAudio();
		};
		window.addEventListener('pointerdown', unlockHandler, { once: true });
		window.addEventListener('keydown', unlockHandler, { once: true });

		return () => {
			if (this.disconnectSSE) {
				this.disconnectSSE();
				this.disconnectSSE = null;
			}
			if (this.flashTimer) {
				clearTimeout(this.flashTimer);
				this.flashTimer = null;
			}
			if (this.probeFlashTimer) {
				clearTimeout(this.probeFlashTimer);
				this.probeFlashTimer = null;
			}
			unsubTv();
			unsubAnonymize();
			cleanupInactivity();
			window.removeEventListener('pointerdown', unlockHandler);
			window.removeEventListener('keydown', unlockHandler);
			void exitTvMode();
		};
	}

	handleNavigate(url: URL | null | undefined, getGridContainer: () => HTMLElement | null): void {
		if (!url) return;
		const shouldEnterTv = url.searchParams.get('tv') === '1';
		if (shouldEnterTv && !this.isTvMode) {
			void enterTvMode(getGridContainer());
		}
		if (url.searchParams.has('anonymize')) {
			const flag = url.searchParams.get('anonymize');
			this.#urlAnonymizeOverride = flag === '1' || flag === 'true';
		}
	}

	// --- Commands ---
	selectProbe = (probe: NormalizedProbe): void => {
		if (!this.isTvMode) {
			this.selectedProbe = probe;
		}
	};

	closeDetail = (): void => {
		this.selectedProbe = null;
	};

	openHelp = (): void => {
		this.isHelpOpen = true;
	};

	closeHelp = (): void => {
		this.isHelpOpen = false;
	};

	toggleZeroScroll = (): void => {
		this.forceZeroScroll = !this.forceZeroScroll;
	};

	setPullDistance = (distance: number): void => {
		this.pullDistance = distance;
	};

	handleResize = (size: { width: number; height: number }): void => {
		if (size.width !== this.containerWidth || size.height !== this.containerHeight) {
			this.containerWidth = size.width;
			this.containerHeight = size.height;
		}
	};

	refresh = async (): Promise<void> => {
		this.isRefreshing = true;
		try {
			this.setupSSE();
			await new Promise((resolve) => setTimeout(resolve, 600));
		} finally {
			this.isRefreshing = false;
		}
	};

	handleKeydown(event: KeyboardEvent, getDashboardContainer?: () => HTMLElement | null): void {
		const target = event.target as HTMLElement | null;
		const isInput =
			target &&
			(target.tagName === 'INPUT' ||
				target.tagName === 'TEXTAREA' ||
				target.tagName === 'SELECT' ||
				target.isContentEditable);

		if (isInput || event.ctrlKey || event.metaKey || event.altKey) return;

		if (event.key === '?' || (event.key === '/' && event.shiftKey)) {
			event.preventDefault();
			this.isHelpOpen = !this.isHelpOpen;
		} else if (event.key === 'f' || event.key === 'F') {
			event.preventDefault();
			void toggleFullscreen(getDashboardContainer?.() ?? undefined);
		} else if (event.key === 'm' || event.key === 'M') {
			event.preventDefault();
			preferencesState.toggleSound();
		} else if (event.key === 'n' || event.key === 'N') {
			event.preventDefault();
			void preferencesState.toggleNotifications();
		} else if (event.key === 't' || event.key === 'T') {
			event.preventDefault();
			const current = themeState.resolved;
			const nextIndex = (THEME_CYCLE.indexOf(current) + 1) % THEME_CYCLE.length;
			themeState.apply(THEME_CYCLE[nextIndex]);
		} else if (event.key === 'Escape') {
			if (this.isHelpOpen) {
				this.isHelpOpen = false;
			} else if (this.selectedProbe) {
				this.selectedProbe = null;
			} else if (this.isTvMode) {
				void exitTvMode();
				this.cleanTvParamFn();
			}
		}
	}

	handleClickCapture = (event: MouseEvent): void => {
		if (!this.isTvMode) return;
		const target = event.target as HTMLElement | null;
		if (target?.closest('header')) return;
		event.preventDefault();
		event.stopPropagation();
		event.stopImmediatePropagation();
	};

	handleContextMenuCapture = (event: MouseEvent): void => {
		if (!this.isTvMode) return;
		event.preventDefault();
		event.stopPropagation();
	};

	// --- Private helpers ---
	private triggerContainerFlash(): void {
		this.containerFlashing = true;
		if (this.flashTimer) clearTimeout(this.flashTimer);
		this.flashTimer = setTimeout(() => {
			this.containerFlashing = false;
			this.flashTimer = null;
		}, 2000);
	}

	private setupSSE(): void {
		if (this.disconnectSSE) {
			this.disconnectSSE();
			this.disconnectSSE = null;
		}

		this.disconnectSSE = connectSSE(
			(initialState) => {
				const initProbes = [...initialState.probes];
				this.probes = initProbes;
				this.incidents = [...initialState.incidents];
				this.lastUpdate = initialState.lastUpdate;
				this.previousStatuses = buildInitialStatusMap(initProbes);
			},
			(delta: DashboardDelta) => this.handleDelta(delta),
			(heartbeat) => {
				this.lastUpdate = heartbeat.timestamp;
			},
			(status) => {
				this.connectionStatus = status;
			}
		);
	}

	private handleDelta(delta: DashboardDelta): void {
		const result = applyDashboardDelta(
			{
				probes: this.probes,
				previousStatuses: this.previousStatuses,
				incidents: this.incidents,
				selectedProbe: this.selectedProbe,
				lastUpdate: this.lastUpdate
			},
			delta
		);

		this.probes = result.probes;
		this.previousStatuses = result.previousStatuses;
		this.incidents = result.incidents;
		this.selectedProbe = result.selectedProbe;
		this.lastUpdate = result.lastUpdate;

		if (result.flashingProbeIds.size > 0) {
			this.flashingProbeIds = result.flashingProbeIds;
			if (this.probeFlashTimer) clearTimeout(this.probeFlashTimer);
			this.probeFlashTimer = setTimeout(() => {
				this.flashingProbeIds = new Set();
				this.probeFlashTimer = null;
			}, 2000);
		}

		if (result.upToDownCount > 0) {
			this.triggerContainerFlash();
		}

		if (result.upToDownCount >= 3) {
			playAlertCritical();
		} else if (result.upToDownCount > 0) {
			playAlertDown();
		} else if (result.downToUpCount > 0) {
			playAlertRecovery();
		}

		if (result.statusChangedProbes.length > 0) {
			if (result.statusChangedProbes.length <= 3) {
				for (const { probe, oldStatus } of result.statusChangedProbes) {
					const idx = this.probes.findIndex((p) => p.id === probe.id);
					const notifiedProbe = this.isAnonymized
						? anonymizeProbe(probe, idx >= 0 ? idx : undefined)
						: probe;
					emitProbeStatusNotification(notifiedProbe, oldStatus, probe.status, {
						locale: this.locale,
						onClick: () => {
							if (!this.isTvMode) {
								this.selectedProbe = probe;
							}
						}
					});
				}
			} else {
				emitMultipleStatusChangesNotification(result.statusChangedProbes.length, {
					locale: this.locale
				});
			}
		}
	}
}
