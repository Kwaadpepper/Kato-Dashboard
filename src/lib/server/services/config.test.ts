import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ConfigValidationError } from '../config/index.ts';
import { ConfigService } from './config.ts';
import type { Logger } from './logger.ts';

function createSpyLogger() {
	const logs: Array<{ level: string; message: string }> = [];
	const spy: Logger = {
		withContext: () => spy,
		log: (level, message) => logs.push({ level, message }),
		debug: (message) => logs.push({ level: 'debug', message }),
		info: (message) => logs.push({ level: 'info', message }),
		warn: (message) => logs.push({ level: 'warn', message }),
		error: (message) => logs.push({ level: 'error', message })
	};
	return { spy, logs };
}

describe('ConfigService', () => {
	it('loads and freezes configuration once without leaking secrets in logs', () => {
		const { spy, logs } = createSpyLogger();
		const service = new ConfigService(spy);

		const cfg = service.load({
			KATO_AUTH_ENABLED: 'true',
			KATO_AUTH_PASSWORD: 'ultra-secret-password',
			KATO_ADAPTER: 'uptimerobot',
			UPTIMEROBOT_API_KEY: 'ur-secret-api-key',
			KATO_DEFAULT_LOCALE: 'fr'
		});

		assert.equal(service.get(), cfg);
		assert.equal(service.getClientDefaults().locale, 'fr');
		assert.equal(service.getAuth().enabled, true);
		assert.equal(service.getAuth().password, 'ultra-secret-password');
		assert.equal(service.getAdapters().length, 1);

		const allLogText = logs.map((l) => l.message).join('\n');
		assert.equal(allLogText.includes('ultra-secret-password'), false);
		assert.equal(allLogText.includes('ur-secret-api-key'), false);
	});

	it('logs full error report and throws ConfigValidationError on invalid env (hard fail-fast)', () => {
		const { spy, logs } = createSpyLogger();
		const service = new ConfigService(spy);

		assert.throws(
			() => service.load({ KATO_DEFAULT_LOCALE: 'es', PORT: 'abc' }),
			ConfigValidationError
		);

		assert.equal(logs.length, 1);
		assert.equal(logs[0].level, 'error');
		assert.ok(logs[0].message.includes('KATO_DEFAULT_LOCALE'));
		assert.ok(logs[0].message.includes('PORT'));
	});
});
