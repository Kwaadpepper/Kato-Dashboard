import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { AuthService, authService } from './auth.ts';

describe('AuthService.isSecureRequest', () => {
	it('returns true for https:// URL', () => {
		const url = new URL('https://kato.example.com/login');
		assert.equal(authService.isSecureRequest(url, new Headers()), true);
	});

	it('returns false for http:// URL without proxy header', () => {
		const url = new URL('http://192.168.1.50:3000/login');
		assert.equal(authService.isSecureRequest(url, new Headers()), false);
	});

	it('returns true for http:// URL with x-forwarded-proto: https', () => {
		const url = new URL('http://localhost:3000/login');
		const headers = new Headers({ 'x-forwarded-proto': 'https' });
		assert.equal(authService.isSecureRequest(url, headers), true);
	});

	it('returns true for http:// URL with multi-hop x-forwarded-proto: https, http', () => {
		const url = new URL('http://localhost:3000/login');
		const headers = new Headers({ 'x-forwarded-proto': 'https, http' });
		assert.equal(authService.isSecureRequest(url, headers), true);
	});

	it('returns true for http:// URL with case-insensitive x-forwarded-proto: HTTPS', () => {
		const url = new URL('http://localhost:3000/login');
		const headers = new Headers({ 'x-forwarded-proto': 'HTTPS' });
		assert.equal(authService.isSecureRequest(url, headers), true);
	});

	it('returns false for http:// URL with x-forwarded-proto: http', () => {
		const url = new URL('http://192.168.1.50:3000/login');
		const headers = new Headers({ 'x-forwarded-proto': 'http' });
		assert.equal(authService.isSecureRequest(url, headers), false);
	});
});

describe('AuthService.isEnabled', () => {
	it('reflects ServerAuthConfig loaded via configure() or injected ConfigService', async () => {
		const enabledService = new AuthService({
			getAuth: () => ({ enabled: true, password: 'master-password' })
		});
		assert.equal(enabledService.isEnabled(), true);

		const disabledService = new AuthService({
			getAuth: () => ({ enabled: false, password: null })
		});
		assert.equal(disabledService.isEnabled(), false);

		await disabledService.configure({ enabled: true, password: 'updated-password' });
		assert.equal(disabledService.isEnabled(), true);
	});
});

describe('AuthService async password hashing and verification', () => {
	it('hashes and verifies matching passwords while rejecting wrong or malformed hashes', async () => {
		const service = new AuthService({
			getAuth: () => ({ enabled: false, password: null })
		});
		const hash = await service.hashPassword('s3cr3t-wallboard');

		assert.ok(hash.includes(':'));
		assert.equal(await service.verifyPassword('s3cr3t-wallboard', hash), true);
		assert.equal(await service.verifyPassword('wrong-password', hash), false);
		assert.equal(await service.verifyPassword('s3cr3t-wallboard', 'malformed'), false);
	});

	it('verifies configured password from ServerAuthConfig', async () => {
		const service = new AuthService({
			getAuth: () => ({ enabled: true, password: 'master-password' })
		});

		assert.equal(await service.verifyConfiguredPassword('master-password'), true);
		assert.equal(await service.verifyConfiguredPassword('nope'), false);
	});
});
