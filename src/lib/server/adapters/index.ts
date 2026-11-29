import { mockProvider } from './mock/provider.ts';
import type { AdapterConfigMode, AdapterConfigParseContext, AdapterProvider } from './provider.ts';
import { AdapterProviderRegistry } from './registry.ts';
import { uptimeKumaProvider } from './uptime-kuma/provider.ts';
import { uptimeRobotProvider } from './uptime-robot/provider.ts';

/**
 * Composition root: the single place in Kato that wires concrete built-in
 * monitoring adapter providers into the global AdapterProviderRegistry.
 */
export const adapterProviderRegistry = new AdapterProviderRegistry()
	.register(mockProvider)
	.register(uptimeRobotProvider)
	.register(uptimeKumaProvider);

export { AdapterProviderRegistry };
export type { AdapterConfigMode, AdapterConfigParseContext, AdapterProvider };
