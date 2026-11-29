import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { getSourceBadge } from './source-badge.ts';

describe('source-badge presentation module', () => {
	it('should prefer customInitials when provided to getSourceBadge', () => {
		assert.equal(getSourceBadge('uptimerobot', 'UR').initials, 'UR');
		assert.equal(getSourceBadge('uptimekuma', 'UK').initials, 'UK');
		assert.equal(getSourceBadge('custom', '  ab  ').initials, 'AB');
		assert.equal(getSourceBadge('kuma_prod', '   ').initials, 'KP');
	});

	it('should return deterministic badge and 3-theme styling for the same source name', () => {
		const badge1 = getSourceBadge('UptimeKuma (Production)');
		const badge2 = getSourceBadge('UptimeKuma (Production)');

		assert.equal(badge1.initials, 'UKP');
		assert.equal(badge1.source, 'UptimeKuma (Production)');
		assert.equal(badge1.className, badge2.className);
		assert.ok(badge1.className.includes('border-'));
		assert.ok(badge1.className.includes('bg-'));
		assert.ok(badge1.className.includes('[[data-theme=light]_&]:bg-'));
		assert.ok(badge1.className.includes('[[data-theme=light]_&]:text-'));
	});

	it('should fallback gracefully when source is empty or null', () => {
		const badgeNull = getSourceBadge(null);
		assert.equal(badgeNull.source, 'Default');
		assert.equal(badgeNull.initials, 'DEF');

		const badgeEmpty = getSourceBadge('');
		assert.equal(badgeEmpty.source, 'Default');
		assert.equal(badgeEmpty.initials, 'DEF');
	});
});
