import type {
	ClientDefaultsConfig,
	ResolvedAdapterEntry,
	ServerAuthConfig,
	ServerConfig,
	ServerNetworkConfig
} from '../../types/config.type.ts';
import { adapterProviderRegistry, type AdapterProviderRegistry } from '../adapters/index.ts';
import {
	parseServerConfig,
	type ConfigSource,
	type EnvRecord
} from '../config/index.ts';
import { logger, type Logger } from './logger.ts';

/**
 * Server configuration service (Hoplite-style):
 * Validates and freezes the complete ServerConfig once at startup with hard fail-fast.
 * Provides typed read-only access without re-reading process.env on every request.
 */
export class ConfigService {
	private current: ServerConfig | null = null;
	private readonly logger: Logger;

	constructor(log: Logger = logger) {
		this.logger = log.withContext('Config');
	}

	/**
	 * Parses, validates, and freezes configuration from the environment or ConfigSource.
	 * Logs all validation issues and throws ConfigValidationError on failure (hard fail-fast).
	 */
	public load(
		sourceOrEnv: ConfigSource | EnvRecord = process.env,
		registry: AdapterProviderRegistry = adapterProviderRegistry
	): ServerConfig {
		const result = parseServerConfig(sourceOrEnv, registry);
		if (!result.ok) {
			this.current = null;
			this.logger.error(result.error.message);
			throw result.error;
		}

		this.current = result.value;
		this.logger.info(
			`Loaded configuration (host=${this.current.server.host}, port=${this.current.server.port}, auth=${this.current.auth.enabled ? 'enabled' : 'disabled'}, adapters=${this.current.adapters.map((a) => `${a.id}:${a.type}`).join(', ')})`
		);
		return this.current;
	}

	/** Returns the frozen ServerConfig (loading lazily once if not yet bootstrapped). */
	public get(): ServerConfig {
		if (!this.current) {
			return this.load();
		}
		return this.current;
	}

	public getNetwork(): ServerNetworkConfig {
		return this.get().server;
	}

	public getAuth(): ServerAuthConfig {
		return this.get().auth;
	}

	public getAdapters(): readonly ResolvedAdapterEntry[] {
		return this.get().adapters;
	}

	public getClientDefaults(): ClientDefaultsConfig {
		return this.get().clientDefaults;
	}

	/** Resets loaded config (for test isolation). */
	public reset(): void {
		this.current = null;
	}
}

export const configService = new ConfigService();
