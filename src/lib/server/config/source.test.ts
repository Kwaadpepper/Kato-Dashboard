import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { EnvConfigSource } from './source.ts';

describe('EnvConfigSource', () => {
	it('returns trimmed non-empty values and undefined for missing or blank values', () => {
		const source = new EnvConfigSource({
			VALID: '  hello world  ',
			EMPTY: '',
			WHITESPACE: '   \t\n  ',
			UNDEF: undefined
		});

		assert.equal(source.get('VALID'), 'hello world');
		assert.equal(source.has('VALID'), true);

		assert.equal(source.get('EMPTY'), undefined);
		assert.equal(source.has('EMPTY'), false);

		assert.equal(source.get('WHITESPACE'), undefined);
		assert.equal(source.has('WHITESPACE'), false);

		assert.equal(source.get('UNDEF'), undefined);
		assert.equal(source.has('UNDEF'), false);

		assert.equal(source.get('MISSING'), undefined);
		assert.equal(source.has('MISSING'), false);
	});

	it('resolves keys with prefix and supports nested scoped() sources', () => {
		const root = new EnvConfigSource({
			KATO_ADAPTER_PROD_URL: ' https://status.example.com ',
			KATO_ADAPTER_PROD_TIMEOUT: '5000',
			URL: 'https://root.example.com'
		});

		assert.equal(root.resolveKey('URL'), 'URL');
		assert.equal(root.get('URL'), 'https://root.example.com');

		const adapters = root.scoped('KATO_ADAPTER_');
		assert.equal(adapters.resolveKey('PROD_URL'), 'KATO_ADAPTER_PROD_URL');
		assert.equal(adapters.get('PROD_URL'), 'https://status.example.com');
		assert.equal(adapters.has('URL'), false);

		const prod = adapters.scoped('PROD_');
		assert.equal(prod.resolveKey('URL'), 'KATO_ADAPTER_PROD_URL');
		assert.equal(prod.resolveKey('TIMEOUT'), 'KATO_ADAPTER_PROD_TIMEOUT');
		assert.equal(prod.get('URL'), 'https://status.example.com');
		assert.equal(prod.get('TIMEOUT'), '5000');
		assert.equal(prod.has('TIMEOUT'), true);
		assert.equal(prod.has('API_KEY'), false);
	});
});
