import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import type { Cookies } from '@sveltejs/kit';
import {
	MAX_ACTIVE_SESSIONS,
	SESSION_COOKIE_NAME,
	SESSION_MAX_AGE_SECONDS,
	sessionService
} from './session.ts';

interface SetCall {
	name: string;
	value: string;
	opts: Record<string, unknown>;
}

function createMockCookies(): {
	cookies: Cookies;
	setCalls: SetCall[];
	deletedNames: string[];
} {
	const jar = new Map<string, string>();
	const setCalls: SetCall[] = [];
	const deletedNames: string[] = [];

	const cookies = {
		get(name: string) {
			return jar.get(name);
		},
		set(name: string, value: string, opts: Record<string, unknown>) {
			jar.set(name, value);
			setCalls.push({ name, value, opts });
		},
		delete(name: string) {
			jar.delete(name);
			deletedNames.push(name);
		}
	} as unknown as Cookies;

	return { cookies, setCalls, deletedNames };
}

describe('SessionService', () => {
	const httpsUrl = new URL('https://kato.example.com/login');
	const httpUrl = new URL('http://192.168.1.50:3000/login');

	beforeEach(() => {
		sessionService.clearSessions();
	});

	it('creates a session and writes an HTTP-Only cookie with secure derived from request', () => {
		const { cookies, setCalls } = createMockCookies();
		const session = sessionService.createSession(cookies, httpsUrl, new Headers());

		assert.equal(setCalls.length, 1);
		assert.equal(setCalls[0].name, SESSION_COOKIE_NAME);
		assert.equal(setCalls[0].value, session.token);
		assert.deepEqual(setCalls[0].opts, {
			path: '/',
			httpOnly: true,
			sameSite: 'strict',
			secure: true,
			maxAge: SESSION_MAX_AGE_SECONDS
		});
		assert.equal(sessionService.hasActiveSession(cookies), true);
		assert.equal(sessionService.getSessionFrom(cookies)?.token, session.token);
	});

	it('sets secure=false for plain HTTP LAN requests without TLS proxy header', () => {
		const { cookies, setCalls } = createMockCookies();
		sessionService.createSession(cookies, httpUrl, new Headers());

		assert.equal(setCalls[0].opts.secure, false);
	});

	it('expires sessions after SESSION_MAX_AGE_SECONDS and evicts them on check', () => {
		const t0 = 1_700_000_000_000;
		const ttlMs = SESSION_MAX_AGE_SECONDS * 1000;
		const { cookies } = createMockCookies();

		sessionService.createSession(cookies, httpsUrl, new Headers(), t0);

		assert.equal(sessionService.hasActiveSession(cookies, t0 + ttlMs - 1), true);
		assert.equal(sessionService.getActiveSessionCount(), 1);

		assert.equal(sessionService.hasActiveSession(cookies, t0 + ttlMs), false);
		assert.equal(sessionService.getActiveSessionCount(), 0);
	});

	it('prunes expired sessions when creating a new session', () => {
		const t0 = 1_700_000_000_000;
		const ttlMs = SESSION_MAX_AGE_SECONDS * 1000;

		sessionService.createSession(createMockCookies().cookies, httpsUrl, new Headers(), t0);
		sessionService.createSession(createMockCookies().cookies, httpsUrl, new Headers(), t0 + 1000);
		assert.equal(sessionService.getActiveSessionCount(), 2);

		const { cookies: freshCookies } = createMockCookies();
		sessionService.createSession(freshCookies, httpsUrl, new Headers(), t0 + ttlMs + 5000);
		assert.equal(sessionService.getActiveSessionCount(), 1);
		assert.equal(sessionService.hasActiveSession(freshCookies, t0 + ttlMs + 5000), true);
	});

	it('caps active sessions at MAX_ACTIVE_SESSIONS by evicting the oldest', () => {
		const t0 = 1_700_000_000_000;
		const { cookies: firstCookies } = createMockCookies();
		sessionService.createSession(firstCookies, httpsUrl, new Headers(), t0);

		for (let i = 1; i < MAX_ACTIVE_SESSIONS; i++) {
			sessionService.createSession(createMockCookies().cookies, httpsUrl, new Headers(), t0 + i);
		}
		assert.equal(sessionService.getActiveSessionCount(), MAX_ACTIVE_SESSIONS);
		assert.equal(sessionService.hasActiveSession(firstCookies, t0 + MAX_ACTIVE_SESSIONS), true);

		const { cookies: newestCookies } = createMockCookies();
		sessionService.createSession(
			newestCookies,
			httpsUrl,
			new Headers(),
			t0 + MAX_ACTIVE_SESSIONS
		);
		assert.equal(sessionService.getActiveSessionCount(), MAX_ACTIVE_SESSIONS);
		assert.equal(sessionService.hasActiveSession(firstCookies, t0 + MAX_ACTIVE_SESSIONS), false);
		assert.equal(sessionService.hasActiveSession(newestCookies, t0 + MAX_ACTIVE_SESSIONS), true);
	});

	it('invalidates the session in store and deletes the cookie on logout', () => {
		const { cookies, deletedNames } = createMockCookies();
		sessionService.createSession(cookies, httpsUrl, new Headers());
		assert.equal(sessionService.hasActiveSession(cookies), true);

		sessionService.invalidateSession(cookies);
		assert.equal(sessionService.hasActiveSession(cookies), false);
		assert.equal(sessionService.getActiveSessionCount(), 0);
		assert.deepEqual(deletedNames, [SESSION_COOKIE_NAME]);
	});
});
