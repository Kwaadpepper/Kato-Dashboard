import type { ProbeId, StoredProbe } from '#lib/types/probe.type';

export class ProbeStore implements Iterable<[ProbeId, StoredProbe]> {
	private readonly probes: Map<ProbeId, StoredProbe> = new Map();

	get(id: ProbeId): StoredProbe | undefined {
		return this.probes.get(id);
	}

	set(probeId: ProbeId, probe: StoredProbe): void {
		this.probes.set(probeId, probe);
	}

	delete(probeId: ProbeId): boolean {
		return this.probes.delete(probeId);
	}

	clear(): void {
		this.probes.clear();
	}

	has(probeId: ProbeId): boolean {
		return this.probes.has(probeId);
	}

	values(): IterableIterator<StoredProbe> {
		return this.probes.values();
	}

	get size(): number {
		return this.probes.size;
	}

	[Symbol.iterator](): Iterator<[ProbeId, StoredProbe]> {
		return this.probes[Symbol.iterator]();
	}
}

export const probeStore = new ProbeStore();
