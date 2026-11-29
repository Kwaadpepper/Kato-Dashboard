import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import * as z from 'zod';
import {
	Err,
	Ok,
	flatMapResult,
	mapResult,
	validateSchema,
	validateWith
} from './validation.ts';

describe('validation Result utilities', () => {
	it('maps and flatMaps Ok results while preserving Err results', () => {
		const doubled = mapResult(Ok(21), (n) => n * 2);
		assert.deepEqual(doubled, Ok(42));

		const preservedErr = mapResult(Err('boom'), (n: number) => n * 2);
		assert.deepEqual(preservedErr, Err('boom'));

		const chained = flatMapResult(Ok(10), (n) => (n > 0 ? Ok(n + 5) : Err('negative')));
		assert.deepEqual(chained, Ok(15));

		const failedChain = flatMapResult(Ok(-1), (n) => (n > 0 ? Ok(n + 5) : Err('negative')));
		assert.deepEqual(failedChain, Err('negative'));
	});

	it('validates schemas and formats field-level or _root errors', () => {
		const userSchema = z.object({
			name: z.string().min(2),
			age: z.number().int().positive()
		});

		const valid = validateSchema(userSchema, { name: 'Kato', age: 3 });
		assert.deepEqual(valid, Ok({ name: 'Kato', age: 3 }));

		const invalid = validateWith(userSchema)({ name: 'A', age: -5 });
		assert.equal(invalid.ok, false);
		if (!invalid.ok) {
			assert.ok(typeof invalid.error.name === 'string');
			assert.ok(typeof invalid.error.age === 'string');
		}

		const rootInvalid = validateSchema(z.string().min(1), 123);
		assert.equal(rootInvalid.ok, false);
		if (!rootInvalid.ok) {
			assert.ok(typeof rootInvalid.error._root === 'string');
		}
	});
});
