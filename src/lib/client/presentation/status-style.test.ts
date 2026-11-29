import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { getStatusLabel, STATUS_STYLES } from './status-style.ts';

describe('status-style presentation module', () => {
	const statuses = ['up', 'down', 'degraded', 'paused', 'pending', 'maintenance'] as const;

	it('should define dotBgClass and textClass for all 6 probe statuses', () => {
		for (const status of statuses) {
			const style = STATUS_STYLES[status];
			assert.ok(style, `Status ${status} is missing in STATUS_STYLES`);
			assert.ok(style.dotBgClass.startsWith('bg-'), `dotBgClass for ${status} must start with bg-`);
			assert.ok(style.textClass.startsWith('text-'), `textClass for ${status} must start with text-`);
		}
	});

	it('should return English status labels when locale is en', () => {
		assert.equal(getStatusLabel('up', 'en'), 'Operational');
		assert.equal(getStatusLabel('down', 'en'), 'Down');
		assert.equal(getStatusLabel('degraded', 'en'), 'Degraded');
		assert.equal(getStatusLabel('paused', 'en'), 'Paused');
		assert.equal(getStatusLabel('pending', 'en'), 'Pending');
		assert.equal(getStatusLabel('maintenance', 'en'), 'Maintenance');
	});

	it('should return French status labels when locale is fr', () => {
		assert.equal(getStatusLabel('up', 'fr'), 'Opérationnel');
		assert.equal(getStatusLabel('down', 'fr'), 'En panne');
		assert.equal(getStatusLabel('degraded', 'fr'), 'Dégradé');
		assert.equal(getStatusLabel('paused', 'fr'), 'En pause');
		assert.equal(getStatusLabel('pending', 'fr'), 'En attente');
		assert.equal(getStatusLabel('maintenance', 'fr'), 'Maintenance');
	});
});
