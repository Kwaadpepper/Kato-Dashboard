import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
	toProbeResponseTime,
	toProbeSource,
	toProbeType,
	toUptimePercentage
} from './probe.type.ts';

describe('Probe domain Value Object constructors', () => {
	it('brands valid ProbeSource and ProbeType values and rejects blank strings', () => {
		assert.equal(toProbeSource('  kuma_prod  '), 'kuma_prod');
		assert.equal(toProbeType('  uptimekuma  '), 'uptimekuma');
		assert.throws(() => toProbeSource('   '));
		assert.throws(() => toProbeType(''));
	});

	it('brands valid ProbeResponseTime (>= 0) and rejects negative or non-finite values', () => {
		assert.equal(toProbeResponseTime(0), 0);
		assert.equal(toProbeResponseTime(142), 142);
		assert.throws(() => toProbeResponseTime(-1));
		assert.throws(() => toProbeResponseTime(Number.NaN));
		assert.throws(() => toProbeResponseTime(Number.POSITIVE_INFINITY));
	});

	it('brands valid UptimePercentage (0..100) and rejects out-of-range values', () => {
		assert.equal(toUptimePercentage(0), 0);
		assert.equal(toUptimePercentage(99.95), 99.95);
		assert.equal(toUptimePercentage(100), 100);
		assert.throws(() => toUptimePercentage(-0.1));
		assert.throws(() => toUptimePercentage(100.01));
		assert.throws(() => toUptimePercentage(Number.NaN));
	});
});
