import type {
	ClientDefaultsConfig,
	ServerAuthConfig,
	ServerConfig,
	ServerNetworkConfig
} from '../../types/config.type.ts';
import type { AdapterInstanceConfig } from '../../types/index.ts';
import { parseServerConfig, type EnvRecord } from '../config/loader.ts';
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
	 * Parses, validates, and freezes configuration from the environment.
	 * Logs all validation issues and throws ConfigValidationError on failure (hard fail-fast).
	 */
	public load(env: EnvRecord = process.env): ServerConfig {
		const result = parseServerConfig(env);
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

	public getAdapters(): readonly AdapterInstanceConfig[] {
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
