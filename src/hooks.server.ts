import { adapterProviderRegistry } from '#lib/server/adapters';
import { toApiErrorDTO } from '#lib/server/mappers';
import { startMultiPolling, type StopPolling } from '#lib/server/poller';
import { adapterService } from '#lib/server/services/adapter';
import { authService } from '#lib/server/services/auth';
import { configService } from '#lib/server/services/config';
import { dashboardService } from '#lib/server/services/dashboard';
import { logger } from '#lib/server/services/logger';
import { sessionService } from '#lib/server/services/session';
import type { MonitoringAdapter } from '#lib/types';
import { redirect } from '@sveltejs/kit';
import type { Handle } from '@sveltejs/kit/hooks';

// ============================================================================
// SERVER STARTUP INITIALIZATION
// ============================================================================

const katoGlobal = globalThis as typeof globalThis & {
	__katoStopPolling?: StopPolling;
};

/**
 * Instantiates, initializes and starts background polling for all configured adapters.
 */
async function bootstrap(): Promise<void> {
	// Stop any previous pollers if hooks.server.ts is reloaded (e.g. Vite HMR)
	if (katoGlobal.__katoStopPolling) {
		katoGlobal.__katoStopPolling();
		katoGlobal.__katoStopPolling = undefined;
	}
	adapterService.clear();

	const katoLog = logger.withContext('Kato');

	// Hard fail-fast: validate and freeze complete server configuration at startup
	const config = configService.load(process.env);
	await authService.configure(config.auth);

	const adapterConfigs = config.adapters;
	katoLog.info(`Loading ${adapterConfigs.length} configured adapter instance(s)...`);

	const initializedAdapters: MonitoringAdapter[] = [];

	for (const entry of adapterConfigs) {
		try {
			const adapter = await adapterProviderRegistry.createAdapter(entry, logger);
			adapterService.register(adapter);
			initializedAdapters.push(adapter);
			katoLog.info(`Adapter initialized: "${adapter.name}" (type: ${entry.type})`);
		} catch (err) {
			katoLog.error(`Failed to initialize adapter "${entry.id}" (${entry.type}):`, err);
		}
	}

	if (initializedAdapters.length === 0) {
		katoLog.warn('No adapters could be initialized. Falling back to default adapter.');
		const fallback = await adapterProviderRegistry.createDefaultAdapter(logger);
		adapterService.register(fallback);
		initializedAdapters.push(fallback);
	}

	// Set primary adapter for legacy endpoints
	adapterService.setActive(initializedAdapters[0]);

	// Start independent background pollers and retain stopper to avoid duplicate intervals on reload
	katoGlobal.__katoStopPolling = startMultiPolling(initializedAdapters, dashboardService, logger);
	katoLog.info(`Multi-polling active for ${initializedAdapters.length} adapter(s).`);
}

// Await at module level so every request is served after adapters are ready
await bootstrap();

// ============================================================================
// SVELTEKIT HOOK
// ============================================================================

/**
 * SvelteKit server handle hook.
 * Manages access control when KATO_AUTH_ENABLED is active.
 */
export const handle: Handle = async ({ event, resolve }) => {
	if (!authService.isEnabled()) return resolve(event);

	const { pathname } = event.url;
	if (
		pathname.startsWith('/_app/') ||
		pathname === '/favicon.svg' ||
		pathname === '/favicon.ico' ||
		pathname === '/robots.txt' ||
		pathname === '/manifest.webmanifest' ||
		pathname === '/service-worker.js' ||
		pathname === '/apple-touch-icon.png' ||
		pathname === '/api/health' ||
		pathname.startsWith('/icon-')
	) return resolve(event);

	const authenticated = sessionService.hasActiveSession(event.cookies);

	if (pathname === '/login') {
		if (authenticated) throw redirect(303, '/');
		return resolve(event);
	}

	if (!authenticated) {
		if (pathname.startsWith('/api/')) {
			return Response.json(toApiErrorDTO('Unauthorized'), { status: 401 });
		}
		throw redirect(303, '/login');
	}

	return resolve(event);
};
