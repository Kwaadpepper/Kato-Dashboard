import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Cookies } from '@sveltejs/kit';
import { generateSessionToken } from '../../types/session.type.ts';
import { getProbeHistoryRequest } from './get-probe-history.ts';
import { loginRequest } from './login.ts';
import { sessionCookieRequest } from './session-cookie.ts';

function mockCookies(map: Record<string, string>): Cookies {
	return {
		get: (name: string) => map[name]
	} as unknown as Cookies;
}

describe('server request validators', () => {
	describe('getProbeHistoryRequest', () => {
		it('accepts valid prefixed probe IDs', () => {
			const res = getProbeHistoryRequest({ id: 'ur:12345' });
			assert.equal(res.ok, true);
			if (res.ok) {
				assert.equal(res.value.id, 'ur:12345');
			}
		});

		it('rejects missing or malformed probe IDs', () => {
			assert.equal(getProbeHistoryRequest({}).ok, false);
			assert.equal(getProbeHistoryRequest({ id: 'invalid-no-colon' }).ok, false);
			assert.equal(getProbeHistoryRequest({ id: ':missing-prefix' }).ok, false);
			assert.equal(getProbeHistoryRequest({ id: 'ur:' }).ok, false);
		});
	});

	describe('loginRequest', () => {
		it('accepts non-empty password in FormData', () => {
			const formData = new FormData();
			formData.set('password', 's3cr3t');

			const res = loginRequest(formData);
			assert.equal(res.ok, true);
			if (res.ok) {
				assert.equal(res.value.password, 's3cr3t');
			}
		});

		it('rejects missing or empty password in FormData', () => {
			const emptyForm = new FormData();
			assert.equal(loginRequest(emptyForm).ok, false);

			const blankForm = new FormData();
			blankForm.set('password', '');
			const res = loginRequest(blankForm);
			assert.equal(res.ok, false);
			if (!res.ok) {
				assert.ok(typeof res.error.password === 'string');
			}
		});
	});

	describe('sessionCookieRequest', () => {
		it('accepts valid UUID session cookie', () => {
			const token = generateSessionToken();
			const res = sessionCookieRequest(mockCookies({ 'kato-session': token }), 'kato-session');
			assert.equal(res.ok, true);
			if (res.ok) {
				assert.equal(res.value.token, token);
			}
		});

		it('rejects missing or malformed session cookies', () => {
			assert.equal(sessionCookieRequest(mockCookies({}), 'kato-session').ok, false);
			assert.equal(
				sessionCookieRequest(mockCookies({ 'kato-session': 'not-a-uuid' }), 'kato-session').ok,
				false
			);
		});
	});
});
