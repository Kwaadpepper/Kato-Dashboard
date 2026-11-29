import type { MonitoringAdapter, ResolvedAdapterEntry } from '../../types/index.ts';
import { probeTypeSchema, type ProbeType } from '../../types/probe.type.ts';
import { EnvConfigSource, type ConfigSource } from '../config/source.ts';
import type { Logger } from '../services/logger.ts';
import type { AdapterProvider } from './provider.ts';

/**
 * Registry of monitoring AdapterProvider plugins.
 * Decouples core config loading and adapter instantiation from concrete providers.
 */
export class AdapterProviderRegistry {
	private readonly providers: Map<ProbeType, AdapterProvider> = new Map();

	/**
	 * Registers an AdapterProvider under its `type`.
	 * Throws if a provider with the same `type` is already registered.
	 */
	register(provider: AdapterProvider): this {
		if (this.providers.has(provider.type)) {
			throw new Error(`Adapter provider "${provider.type}" is already registered`);
		}
		this.providers.set(provider.type, provider);
		return this;
	}

	/** Returns the provider registered for `type`, or `undefined`. */
	get(type: ProbeType): AdapterProvider | undefined {
		return this.providers.get(type);
	}

	/** Returns all registered providers in registration order. */
	getAll(): readonly AdapterProvider[] {
		return Array.from(this.providers.values());
	}

	/** Returns all registered provider type identifiers. */
	getSupportedTypes(): readonly ProbeType[] {
		return Array.from(this.providers.keys());
	}

	/** Returns the first registered provider marked with `isDefault: true`, or `undefined`. */
	getDefault(): AdapterProvider | undefined {
		for (const provider of this.providers.values()) {
			if (provider.isDefault) {
				return provider;
			}
		}
		return undefined;
	}

	/**
	 * Infers a provider for an adapter alias using `matchesAlias(alias)` or exact type match.
	 */
	inferForAlias(alias: string): AdapterProvider | undefined {
		for (const provider of this.providers.values()) {
			if (provider.matchesAlias?.(alias)) {
				return provider;
			}
		}
		const parsed = probeTypeSchema.safeParse(alias);
		return parsed.success ? this.providers.get(parsed.data) : undefined;
	}

	/**
	 * Returns the first registered provider whose `canAutoDetect(source)` returns `true`.
	 */
	autoDetect(source: ConfigSource): AdapterProvider | undefined {
		for (const provider of this.providers.values()) {
			if (provider.canAutoDetect?.(source)) {
				return provider;
			}
		}
		return undefined;
	}

	/**
	 * Instantiates a MonitoringAdapter from a resolved config entry.
	 */
	async createAdapter(entry: ResolvedAdapterEntry, logger: Logger): Promise<MonitoringAdapter> {
		const provider = this.get(entry.type);
		if (!provider) {
			const supported = this.getSupportedTypes().join(', ') || 'none';
			throw new Error(
				`Unknown adapter provider type "${entry.type}" for adapter "${entry.id}" (supported: ${supported})`
			);
		}
		return provider.createAdapter(entry.config, logger);
	}

	/**
	 * Instantiates the default MonitoringAdapter using an empty ConfigSource.
	 */
	async createDefaultAdapter(logger: Logger): Promise<MonitoringAdapter> {
		const provider = this.getDefault();
		if (!provider) {
			throw new Error('No default adapter provider is registered');
		}
		const emptySource = new EnvConfigSource({});
		const parsed = provider.parseConfig({
			id: provider.type,
			source: emptySource,
			mode: 'legacy'
		});
		if (!parsed.ok) {
			const details = parsed.error.map((issue) => `${issue.key}: ${issue.message}`).join('; ');
			throw new Error(`Failed to parse default configuration for "${provider.type}": ${details}`);
		}
		return provider.createAdapter(parsed.value, logger);
	}
}
