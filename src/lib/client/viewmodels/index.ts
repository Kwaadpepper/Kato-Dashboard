export { DashboardViewModel } from './dashboard.viewmodel.svelte.ts';
export type { DashboardMountOptions } from './dashboard.viewmodel.svelte.ts';
export {
	applyDashboardDelta,
	buildInitialStatusMap,
	computeDownStats
} from './dashboard-logic.ts';
export type {
	ApplyDashboardDeltaResult,
	DashboardLogicState,
	DownStats,
	StatusChangedProbe
} from './dashboard-logic.ts';

export { HeaderViewModel } from './header.viewmodel.svelte.ts';
export type { ThemeOption } from './header.viewmodel.svelte.ts';
export {
	computeFreshness,
	computeProbeCounts,
	getScoreColor
} from './header-logic.ts';
export type {
	Freshness,
	FreshnessLevel,
	HeaderConnectionStatus,
	ProbeCounts
} from './header-logic.ts';

export { ProbeDetailViewModel } from './probe-detail.viewmodel.svelte.ts';
export {
	formatDownDuration,
	getSlotBgClass,
	mergeProbeDetailIncidents
} from './probe-detail-logic.ts';

export { IncidentBarViewModel, buildMarqueeItems } from './incident-bar.viewmodel.svelte.ts';
