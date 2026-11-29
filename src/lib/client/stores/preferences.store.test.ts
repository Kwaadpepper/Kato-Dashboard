import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
	isAnonymizeEnabled,
	setAnonymizeEnabled,
	toggleAnonymize
} from './preferences.store.ts';

describe('preferences store (anonymize state)', () => {
	it('should toggle state even when started with ?anonymize=1 in window.location.search', () => {
		const prevWindow = (globalThis as Record<string, unknown>).window;
		try {
			(globalThis as Record<string, unknown>).window = {
				location: { search: '?anonymize=1&tv=1' }
			};
			assert.equal(isAnonymizeEnabled(), true);

			// User clicks toggle in Settings -> should turn OFF despite ?anonymize=1 in URL
			const afterOff = toggleAnonymize();
			assert.equal(afterOff, false);
			assert.equal(isAnonymizeEnabled(), false);

			// User clicks toggle again -> should turn back ON
			const afterOn = toggleAnonymize();
			assert.equal(afterOn, true);
			assert.equal(isAnonymizeEnabled(), true);
		} finally {
			(globalThis as Record<string, unknown>).window = prevWindow;
			setAnonymizeEnabled(false);
		}
	});
});
