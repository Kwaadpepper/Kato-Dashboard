import type { Logger } from '../../services/logger.ts';
import type { AdapterProvider } from '../provider.ts';
import { UptimeRobotAdapter } from './adapter.ts';
import {
	UPTIME_ROBOT_DEFAULT_PREFIX,
	UPTIME_ROBOT_TYPE,
	canAutoDetectUptimeRobot,
	parseUptimeRobotConfig,
	type UptimeRobotConfig
} from './config.ts';

/**
 * Self-contained Uptime Robot provider plugin.
 */
export const uptimeRobotProvider: AdapterProvider<UptimeRobotConfig> = {
	type: UPTIME_ROBOT_TYPE,
	defaultPrefix: UPTIME_ROBOT_DEFAULT_PREFIX,
	matchesAlias: (alias) => alias.toLowerCase().includes('robot'),
	canAutoDetect: canAutoDetectUptimeRobot,
	parseConfig: parseUptimeRobotConfig,
	async createAdapter(config: Readonly<UptimeRobotConfig>, logger: Logger) {
		const adapter = new UptimeRobotAdapter(config, logger);
		await adapter.initialize();
		return adapter;
	}
};
