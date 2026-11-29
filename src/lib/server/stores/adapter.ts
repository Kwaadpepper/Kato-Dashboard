import type { MonitoringAdapter } from '../../types/index.ts';

/**
 * In-memory store for registered MonitoringAdapter instances and the primary active adapter.
 */
export class AdapterStore implements Iterable<[string, MonitoringAdapter]> {
	private readonly adapters: Map<string, MonitoringAdapter> = new Map();
	private activeAdapter: MonitoringAdapter | null = null;

	get(name: string): MonitoringAdapter | undefined {
		return this.adapters.get(name);
	}

	set(adapter: MonitoringAdapter): void {
		this.adapters.set(adapter.name, adapter);
	}

	delete(name: string): boolean {
		const removed = this.adapters.delete(name);
		if (removed && this.activeAdapter?.name === name) {
			this.activeAdapter = this.adapters.values().next().value ?? null;
		}
		return removed;
	}

	has(name: string): boolean {
		return this.adapters.has(name);
	}

	values(): IterableIterator<MonitoringAdapter> {
		return this.adapters.values();
	}

	get size(): number {
		return this.adapters.size;
	}

	getActive(): MonitoringAdapter | null {
		return this.activeAdapter;
	}

	setActive(adapter: MonitoringAdapter | null): void {
		this.activeAdapter = adapter;
	}

	clear(): void {
		this.adapters.clear();
		this.activeAdapter = null;
	}

	[Symbol.iterator](): Iterator<[string, MonitoringAdapter]> {
		return this.adapters[Symbol.iterator]();
	}
}

export const adapterStore = new AdapterStore();
