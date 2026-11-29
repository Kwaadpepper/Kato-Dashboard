import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { isSecureRequest } from './auth.ts';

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
