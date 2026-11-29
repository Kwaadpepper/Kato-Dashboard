import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { MAX_RATE_LIMIT_BUCKETS, RateLimitStore } from '../stores/rate-limit.ts';
import { LoginRateLimitService } from './rate-limit.ts';

describe('LoginRateLimitService & RateLimitStore', () => {
	it('allows attempts below the threshold and blocks once maxAttempts is reached', () => {
		const store = new RateLimitStore();
		const limiter = new LoginRateLimitService(store, 3, 60_000);
		const t0 = 1_700_000_000_000;

		assert.deepEqual(limiter.check('10.0.0.1', t0), { allowed: true });

		limiter.recordFailure('10.0.0.1', t0);
		limiter.recordFailure('10.0.0.1', t0 + 1000);
		assert.deepEqual(limiter.check('10.0.0.1', t0 + 2000), { allowed: true });

		limiter.recordFailure('10.0.0.1', t0 + 2000);
		const blocked = limiter.check('10.0.0.1', t0 + 10_000);
		assert.equal(blocked.allowed, false);
		if (!blocked.allowed) {
			assert.equal(blocked.retryAfterSeconds, 50);
		}

		// Independent client IP remains unaffected
		assert.deepEqual(limiter.check('10.0.0.2', t0 + 10_000), { allowed: true });
	});

	it('unblocks automatically after the window expires and clears on reset()', () => {
		const store = new RateLimitStore();
		const limiter = new LoginRateLimitService(store, 2, 10_000);
		const t0 = 1_700_000_000_000;

		limiter.recordFailure('10.0.0.1', t0);
		limiter.recordFailure('10.0.0.1', t0 + 100);
		assert.equal(limiter.check('10.0.0.1', t0 + 5000).allowed, false);

		// Window expired
		assert.deepEqual(limiter.check('10.0.0.1', t0 + 10_000), { allowed: true });
		assert.equal(store.size, 0);

		// Explicit reset after successful login
		limiter.recordFailure('10.0.0.1', t0 + 20_000);
		limiter.recordFailure('10.0.0.1', t0 + 20_100);
		assert.equal(limiter.check('10.0.0.1', t0 + 20_200).allowed, false);

		limiter.reset('10.0.0.1');
		assert.deepEqual(limiter.check('10.0.0.1', t0 + 20_300), { allowed: true });
	});

	it('bounds RateLimitStore to MAX_RATE_LIMIT_BUCKETS via FIFO eviction', () => {
		const store = new RateLimitStore();
		for (let i = 0; i < MAX_RATE_LIMIT_BUCKETS + 5; i++) {
			store.set(`ip-${i}`, { attempts: 1, windowStartMs: i });
		}
		assert.equal(store.size, MAX_RATE_LIMIT_BUCKETS);
		assert.equal(store.get('ip-0'), undefined);
		assert.notEqual(store.get(`ip-${MAX_RATE_LIMIT_BUCKETS + 4}`), undefined);
	});
});
