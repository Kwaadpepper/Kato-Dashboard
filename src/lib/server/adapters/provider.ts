import type { MonitoringAdapter } from '../../types/index.ts';
import type { ProbeType } from '../../types/probe.type.ts';
import type { ConfigIssue, ConfigSource } from '../config/source.ts';
import type { Logger } from '../services/logger.ts';
import type { Result } from '../../shared/result.ts';

/**
 * Configuration resolution mode:
 * - `named`: explicit multi-instance prefix (`KATO_ADAPTER_<ID>_*`)
 * - `legacy`: single-instance fallback env keys
 */
export type AdapterConfigMode = 'named' | 'legacy';

/**
 * Context passed to an AdapterProvider when parsing its configuration.
 */
export type AdapterConfigParseContext = Readonly<{
	id: string;
	source: ConfigSource;
	mode: AdapterConfigMode;
}>;

/**
 * Service Provider Interface (SPI) implemented by each monitoring provider plugin.
 */
export interface AdapterProvider<TConfig = unknown> {
	readonly type: ProbeType;
	readonly defaultPrefix?: string;
	readonly isDefault?: boolean;
	matchesAlias?(alias: string): boolean;
	canAutoDetect?(source: ConfigSource): boolean;
	parseConfig(ctx: AdapterConfigParseContext): Result<Readonly<TConfig>, ConfigIssue[]>;
	createAdapter(config: Readonly<TConfig>, logger: Logger): Promise<MonitoringAdapter>;
}
