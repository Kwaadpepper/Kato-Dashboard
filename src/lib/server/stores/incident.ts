import type { IncidentId, StoredIncident } from '#lib/types/incident.type';

export class IncidentStore implements Iterable<[IncidentId, StoredIncident]> {
	private readonly incidents: Map<IncidentId, StoredIncident> = new Map();

	get(id: IncidentId): StoredIncident | undefined {
		return this.incidents.get(id);
	}

	set(incidentId: IncidentId, incident: StoredIncident): void {
		this.incidents.set(incidentId, incident);
	}

	delete(incidentId: IncidentId): boolean {
		return this.incidents.delete(incidentId);
	}

	clear(): void {
		this.incidents.clear();
	}

	has(incidentId: IncidentId): boolean {
		return this.incidents.has(incidentId);
	}

	values(): IterableIterator<StoredIncident> {
		return this.incidents.values();
	}

	get size(): number {
		return this.incidents.size;
	}

	[Symbol.iterator](): Iterator<[IncidentId, StoredIncident]> {
		return this.incidents[Symbol.iterator]();
	}
}

export const incidentStore = new IncidentStore();
