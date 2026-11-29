import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import {
	clearSessions,
	createSession,
	getActiveSessionCount,
	invalidateSession,
	isAuthEnabled,
	isSecureRequest,
	isValidSession,
	MAX_ACTIVE_SESSIONS,
	SESSION_MAX_AGE_SECONDS
} from './auth.ts';

describe('isSecureRequest', () => {
	it('returns true for https:// URL', () => {
		const url = new URL('https://kato.example.com/login');
		assert.equal(isSecureRequest(url, new Headers()), true);
	});

	it('returns false for http:// URL without proxy header', () => {
		const url = new URL('http://192.168.1.50:3000/login');
		assert.equal(isSecureRequest(url, new Headers()), false);
	});

	it('returns true for http:// URL with x-forwarded-proto: https', () => {
		const url = new URL('http://localhost:3000/login');
		const headers = new Headers({ 'x-forwarded-proto': 'https' });
		assert.equal(isSecureRequest(url, headers), true);
	});

	it('returns true for http:// URL with multi-hop x-forwarded-proto: https, http', () => {
		const url = new URL('http://localhost:3000/login');
		const headers = new Headers({ 'x-forwarded-proto': 'https, http' });
		assert.equal(isSecureRequest(url, headers), true);
	});

	it('returns true for http:// URL with case-insensitive x-forwarded-proto: HTTPS', () => {
		const url = new URL('http://localhost:3000/login');
		const headers = new Headers({ 'x-forwarded-proto': 'HTTPS' });
		assert.equal(isSecureRequest(url, headers), true);
	});

	it('returns false for http:// URL with x-forwarded-proto: http', () => {
		const url = new URL('http://192.168.1.50:3000/login');
		const headers = new Headers({ 'x-forwarded-proto': 'http' });
		assert.equal(isSecureRequest(url, headers), false);
	});
});

describe('session lifecycle and memory bounds', () => {
	beforeEach(() => {
		clearSessions();
	});

	it('expires sessions after SESSION_MAX_AGE_SECONDS and evicts them on check', () => {
		const t0 = 1_700_000_000_000;
		const ttlMs = SESSION_MAX_AGE_SECONDS * 1000;
		const token = createSession(t0);

		assert.equal(isValidSession(token, t0 + ttlMs - 1), true);
		assert.equal(getActiveSessionCount(), 1);

		assert.equal(isValidSession(token, t0 + ttlMs), false);
		assert.equal(getActiveSessionCount(), 0);
	});

	it('prunes expired sessions when creating a new session', () => {
		const t0 = 1_700_000_000_000;
		const ttlMs = SESSION_MAX_AGE_SECONDS * 1000;
		createSession(t0);
		createSession(t0 + 1000);
		assert.equal(getActiveSessionCount(), 2);

		const fresh = createSession(t0 + ttlMs + 5000);
		assert.equal(getActiveSessionCount(), 1);
		assert.equal(isValidSession(fresh, t0 + ttlMs + 5000), true);
	});

	it('caps active sessions at MAX_ACTIVE_SESSIONS by evicting the oldest', () => {
		const t0 = 1_700_000_000_000;
		const first = createSession(t0);

		for (let i = 1; i < MAX_ACTIVE_SESSIONS; i++) {
			createSession(t0 + i);
		}
		assert.equal(getActiveSessionCount(), MAX_ACTIVE_SESSIONS);
		assert.equal(isValidSession(first, t0 + MAX_ACTIVE_SESSIONS), true);

		const newest = createSession(t0 + MAX_ACTIVE_SESSIONS);
		assert.equal(getActiveSessionCount(), MAX_ACTIVE_SESSIONS);
		assert.equal(isValidSession(first, t0 + MAX_ACTIVE_SESSIONS), false);
		assert.equal(isValidSession(newest, t0 + MAX_ACTIVE_SESSIONS), true);
	});

	it('invalidates a session explicitly on logout', () => {
		const token = createSession();
		assert.equal(isValidSession(token), true);
		invalidateSession(token);
		assert.equal(isValidSession(token), false);
		assert.equal(getActiveSessionCount(), 0);
	});
});

describe('isAuthEnabled', () => {
	it('accepts true, 1, yes case-insensitively and rejects other values', () => {
		assert.equal(isAuthEnabled({ KATO_AUTH_ENABLED: 'true' }), true);
		assert.equal(isAuthEnabled({ KATO_AUTH_ENABLED: ' TRUE ' }), true);
		assert.equal(isAuthEnabled({ KATO_AUTH_ENABLED: '1' }), true);
		assert.equal(isAuthEnabled({ KATO_AUTH_ENABLED: 'yes' }), true);
		assert.equal(isAuthEnabled({ KATO_AUTH_ENABLED: 'false' }), false);
		assert.equal(isAuthEnabled({ KATO_AUTH_ENABLED: '0' }), false);
		assert.equal(isAuthEnabled({}), false);
	});
});
