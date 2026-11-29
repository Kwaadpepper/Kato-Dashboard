import type { NormalizedSource, SourceId } from '#lib/types/source.type';

export class SourceStore implements Iterable<[SourceId, NormalizedSource]> {
	private readonly sources: Map<SourceId, NormalizedSource> = new Map();

	get(id: SourceId): NormalizedSource | undefined {
		return this.sources.get(id);
	}

	set(source: NormalizedSource): void {
		this.sources.set(source.id, source);
	}

	add(id: SourceId, name: string = id): void {
		if (!this.sources.has(id)) {
			this.sources.set(id, { id, name });
		}
	}

	delete(id: SourceId): boolean {
		return this.sources.delete(id);
	}

	clear(): void {
		this.sources.clear();
	}

	has(id: SourceId): boolean {
		return this.sources.has(id);
	}

	values(): IterableIterator<NormalizedSource> {
		return this.sources.values();
	}

	get size(): number {
		return this.sources.size;
	}

	[Symbol.iterator](): Iterator<[SourceId, NormalizedSource]> {
		return this.sources[Symbol.iterator]();
	}
}

export const sourceStore = new SourceStore();
