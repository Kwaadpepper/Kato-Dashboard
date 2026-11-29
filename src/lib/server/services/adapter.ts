import type { MonitoringAdapter } from '../../types/index.ts';
import type { ProbeId, ProbeType } from '../../types/probe.type.ts';
import { AdapterStore, adapterStore } from '../stores/adapter.ts';
import { DashboardService, dashboardService } from './dashboard.ts';

const LEGACY_PREFIX_TO_TYPE: Readonly<Record<string, ProbeType>> = {
	ur: 'uptimerobot',
	uk: 'uptimekuma',
	mock: 'mock'
};

/**
 * Domain service managing registered monitoring adapters and resolving
 * which adapter owns a given ProbeId.
 */
export class AdapterService {
	private readonly store: AdapterStore;
	private readonly dashboard: Pick<DashboardService, 'getProbe'>;

	constructor(
		store: AdapterStore = adapterStore,
		dashboard: Pick<DashboardService, 'getProbe'> = dashboardService
	) {
		this.store = store;
		this.dashboard = dashboard;
	}

	/** Registers an adapter instance in the store (sets it as active if none is active yet). */
	public register(adapter: MonitoringAdapter): void {
		this.store.set(adapter);
		if (!this.store.getActive()) {
			this.store.setActive(adapter);
		}
	}

	/** Registers an adapter and promotes it to the active (primary) adapter. */
	public setActive(adapter: MonitoringAdapter): void {
		this.store.set(adapter);
		this.store.setActive(adapter);
	}

	/** Retrieves the active monitoring adapter (primary or first registered). */
	public getActive(): MonitoringAdapter | null {
		return this.store.getActive();
	}

	/** Retrieves a registered adapter by its unique name / alias. */
	public getByName(name: string): MonitoringAdapter | undefined {
		return this.store.get(name);
	}

	/** Retrieves all registered adapters. */
	public getAll(): MonitoringAdapter[] {
		return Array.from(this.store.values());
	}

	/** Clears all registered adapters (useful on reload or test teardown). */
	public clear(): void {
		this.store.clear();
	}

	/**
	 * Resolves the appropriate adapter instance for a given probe ID.
	 *
	 * Strategy:
	 * 1. Direct prefix match: `<prefix>:<id>` matching a registered adapter name.
	 * 2. Probe lookup in DashboardService: match `probe.source` by adapter name, then `probe.type`.
	 * 3. Known default abbreviations (`ur` -> `uptimerobot`, `uk` -> `uptimekuma`, `mock` -> `mock`).
	 * 4. Fallback: active adapter.
	 */
	public getForProbe(
		probeId: ProbeId,
		dashboard: Pick<DashboardService, 'getProbe'> = this.dashboard
	): MonitoringAdapter | null {
		const colonIndex = probeId.indexOf(':');
		const prefix = colonIndex > 0 ? probeId.substring(0, colonIndex) : null;

		// 1. Direct prefix match to a registered adapter name (e.g. "mock:3" -> "mock", "kuma_lan:42" -> "kuma_lan")
		if (prefix) {
			const byPrefix = this.store.get(prefix);
			if (byPrefix) return byPrefix;
		}

		// 2. Store lookup via probe.source (and fallback to probe.type)
		const probe = dashboard.getProbe(probeId);
		if (probe) {
			const bySource = this.store.get(probe.source);
			if (bySource) return bySource;

			const byType = this.findByType(probe.type);
			if (byType) return byType;
		}

		// 3. Known default abbreviations
		if (prefix && prefix in LEGACY_PREFIX_TO_TYPE) {
			const type = LEGACY_PREFIX_TO_TYPE[prefix];
			const byLegacy = this.store.get(type) ?? this.findByType(type);
			if (byLegacy) return byLegacy;
		}

		// 4. Fallback
		return this.store.getActive();
	}

	private findByType(type: ProbeType): MonitoringAdapter | undefined {
		for (const adapter of this.store.values()) {
			if (adapter.type === type) {
				return adapter;
			}
		}
		return undefined;
	}
}

export const adapterService = new AdapterService(adapterStore, dashboardService);
