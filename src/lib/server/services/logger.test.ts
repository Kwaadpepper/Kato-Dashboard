import assert from 'node:assert/strict';
import { describe, it, mock } from 'node:test';
import { ConsoleLogger } from './logger.ts';

describe('ConsoleLogger', () => {
	it('dispatches debug, info, warn, and error to matching console methods', () => {
		const debugMock = mock.method(console, 'debug', () => {});
		const infoMock = mock.method(console, 'info', () => {});
		const warnMock = mock.method(console, 'warn', () => {});
		const errorMock = mock.method(console, 'error', () => {});

		try {
			const log = new ConsoleLogger();

			log.debug('debug message', 1);
			log.info('info message', { ok: true });
			log.warn('warn message');
			log.error('error message', new Error('boom'));

			assert.equal(debugMock.mock.callCount(), 1);
			assert.deepEqual(debugMock.mock.calls[0].arguments, ['debug message', 1]);

			assert.equal(infoMock.mock.callCount(), 1);
			assert.deepEqual(infoMock.mock.calls[0].arguments, ['info message', { ok: true }]);

			assert.equal(warnMock.mock.callCount(), 1);
			assert.deepEqual(warnMock.mock.calls[0].arguments, ['warn message']);

			assert.equal(errorMock.mock.callCount(), 1);
			assert.equal(errorMock.mock.calls[0].arguments[0], 'error message');
			assert.ok(errorMock.mock.calls[0].arguments[1] instanceof Error);
		} finally {
			debugMock.mock.restore();
			infoMock.mock.restore();
			warnMock.mock.restore();
			errorMock.mock.restore();
		}
	});

	it('prefixes messages with [context] when created via withContext()', () => {
		const infoMock = mock.method(console, 'info', () => {});
		const warnMock = mock.method(console, 'warn', () => {});

		try {
			const root = new ConsoleLogger();
			const pollerLog = root.withContext('Poller');
			const katoLog = pollerLog.withContext('Kato');

			assert.equal(root.context, undefined);
			assert.equal(pollerLog.context, 'Poller');
			assert.equal(katoLog.context, 'Kato');

			pollerLog.info('Started', 5000);
			katoLog.warn('Fallback active');

			assert.deepEqual(infoMock.mock.calls[0].arguments, ['[Poller] Started', 5000]);
			assert.deepEqual(warnMock.mock.calls[0].arguments, ['[Kato] Fallback active']);
		} finally {
			infoMock.mock.restore();
			warnMock.mock.restore();
		}
	});
});
