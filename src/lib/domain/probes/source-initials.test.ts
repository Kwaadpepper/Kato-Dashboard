import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { getSourceInitials } from './source-initials.ts';

describe('domain/probes/source-initials', () => {
	it('should compute appropriate 2-4 letter initials for various source names', () => {
		assert.equal(getSourceInitials('Uptime Kuma'), 'UK');
		assert.equal(getSourceInitials('UptimeRobot'), 'UR');
		assert.equal(getSourceInitials('Uptime-Robot'), 'UR');
		assert.equal(getSourceInitials('kuma_prod'), 'KP');
		assert.equal(getSourceInitials('kuma-prod'), 'KP');
		assert.equal(getSourceInitials('kuma-lan'), 'KL');
		assert.equal(getSourceInitials('UptimeKuma (prod)'), 'UKP');
		assert.equal(getSourceInitials('UptimeKuma (paris-1)'), 'UKP1');
		assert.equal(getSourceInitials('mock'), 'MOCK');
		assert.equal(getSourceInitials('prometheus'), 'PRO');
		assert.equal(getSourceInitials(''), 'SRC');
	});
});
