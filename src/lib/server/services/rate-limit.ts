import { RateLimitStore, rateLimitStore } from '../stores/rate-limit.ts';

/** Default maximum failed login attempts allowed per client within a window */
export const DEFAULT_MAX_LOGIN_ATTEMPTS = 10;
/** Default rate-limit window duration (15 minutes in ms) */
export const DEFAULT_LOGIN_WINDOW_MS = 15 * 60 * 1000;

export type RateLimitDecision =
	| Readonly<{ allowed: true }>
	| Readonly<{ allowed: false; retryAfterSeconds: number }>;

/**
 * Fixed-window per-client rate limiter protecting `POST /login` against brute-force attempts.
 */
export class LoginRateLimitService {
	private readonly store: RateLimitStore;
	private readonly maxAttempts: number;
	private readonly windowMs: number;

	constructor(
		store: RateLimitStore = rateLimitStore,
		maxAttempts: number = DEFAULT_MAX_LOGIN_ATTEMPTS,
		windowMs: number = DEFAULT_LOGIN_WINDOW_MS
	) {
		this.store = store;
		this.maxAttempts = maxAttempts;
		this.windowMs = windowMs;
	}

	/** Checks whether a client key is currently permitted to attempt login. */
	public check(clientKey: string, nowMs: number = Date.now()): RateLimitDecision {
		const bucket = this.store.get(clientKey);
		if (!bucket) return { allowed: true };

		const elapsed = nowMs - bucket.windowStartMs;
		if (elapsed >= this.windowMs) {
			this.store.delete(clientKey);
			return { allowed: true };
		}

		if (bucket.attempts >= this.maxAttempts) {
			const retryAfterSeconds = Math.max(1, Math.ceil((this.windowMs - elapsed) / 1000));
			return { allowed: false, retryAfterSeconds };
		}

		return { allowed: true };
	}

	/** Records a failed login attempt for a client key. */
	public recordFailure(clientKey: string, nowMs: number = Date.now()): void {
		const bucket = this.store.get(clientKey);
		if (!bucket || nowMs - bucket.windowStartMs >= this.windowMs) {
			this.store.set(clientKey, { attempts: 1, windowStartMs: nowMs });
			return;
		}
		this.store.set(clientKey, {
			attempts: bucket.attempts + 1,
			windowStartMs: bucket.windowStartMs
		});
	}

	/** Clears failed attempt history after a successful login. */
	public reset(clientKey: string): void {
		this.store.delete(clientKey);
	}

	/** Clears all buckets (useful in test teardown). */
	public clear(): void {
		this.store.clear();
	}
}

export const loginRateLimitService = new LoginRateLimitService();
