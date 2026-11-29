export interface RateLimitBucket {
	attempts: number;
	windowStartMs: number;
}

/** Upper bound on tracked client keys to prevent unbounded memory growth */
export const MAX_RATE_LIMIT_BUCKETS = 1000;

/**
 * Bounded in-memory store for sliding/fixed-window rate-limit buckets.
 */
export class RateLimitStore implements Iterable<[string, RateLimitBucket]> {
	private readonly buckets: Map<string, RateLimitBucket> = new Map();

	get(key: string): RateLimitBucket | undefined {
		return this.buckets.get(key);
	}

	set(key: string, bucket: RateLimitBucket): void {
		if (this.buckets.has(key)) {
			this.buckets.delete(key);
		}
		while (this.buckets.size >= MAX_RATE_LIMIT_BUCKETS) {
			const oldestKey = this.buckets.keys().next().value;
			if (oldestKey === undefined) break;
			this.buckets.delete(oldestKey);
		}
		this.buckets.set(key, bucket);
	}

	delete(key: string): boolean {
		return this.buckets.delete(key);
	}

	clear(): void {
		this.buckets.clear();
	}

	get size(): number {
		return this.buckets.size;
	}

	[Symbol.iterator](): Iterator<[string, RateLimitBucket]> {
		return this.buckets[Symbol.iterator]();
	}
}

export const rateLimitStore = new RateLimitStore();
