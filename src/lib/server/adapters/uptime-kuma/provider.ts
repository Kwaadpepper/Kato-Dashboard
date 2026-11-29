import type { Logger } from '../../services/logger.ts';
import type { AdapterProvider } from '../provider.ts';
import { UptimeKumaAdapter } from './adapter.ts';
import {
	canAutoDetectUptimeKuma,
	parseUptimeKumaConfig,
	UPTIME_KUMA_DEFAULT_PREFIX,
	UPTIME_KUMA_TYPE,
	type UptimeKumaConfig
} from './config.ts';

export const uptimeKumaProvider: AdapterProvider<UptimeKumaConfig> = {
	type: UPTIME_KUMA_TYPE,
	defaultPrefix: UPTIME_KUMA_DEFAULT_PREFIX,
	matchesAlias: (alias: string) => alias.toLowerCase().includes('kuma'),
	canAutoDetect: canAutoDetectUptimeKuma,
	parseConfig: parseUptimeKumaConfig,
	async createAdapter(config: UptimeKumaConfig, logger: Logger) {
		const adapter = new UptimeKumaAdapter(config, logger);
		await adapter.initialize();
		return adapter;
	}
};
