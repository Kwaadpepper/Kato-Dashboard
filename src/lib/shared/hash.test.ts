import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { hashString } from './hash.ts';

describe('hashString utility', () => {
	it('returns 0 for empty string', () => {
		assert.equal(hashString(''), 0);
	});

	it('is deterministic across repeated calls', () => {
		const first = hashString('kato-probe-01');
		const second = hashString('kato-probe-01');
		assert.equal(first, second);
	});

	it('always returns a non-negative integer', () => {
		const inputs = ['a', 'kuma_prod', 'status-page-dev', 'very-long-identifier-with-symbols-!@#$%^&*()'];
		for (const input of inputs) {
			const h = hashString(input);
			assert.ok(Number.isInteger(h), `Expected integer for "${input}", got ${h}`);
			assert.ok(h >= 0, `Expected non-negative hash for "${input}", got ${h}`);
		}
	});

	it('produces distinct hashes for distinct inputs', () => {
		assert.notEqual(hashString('source-a'), hashString('source-b'));
		assert.notEqual(hashString('probe-1'), hashString('probe-2'));
	});
});
