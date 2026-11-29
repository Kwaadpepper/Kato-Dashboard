import type { ResolvedAdapterEntry, ServerConfig } from '../../types/config.type.ts';
import { toProbeType } from '../../types/probe.type.ts';
import {
	adapterProviderRegistry,
	type AdapterProvider,
	type AdapterProviderRegistry
} from '../adapters/index.ts';
import type { Result } from '../../shared/result.ts';
import {
	authEnvSchema,
	clientDefaultsEnvSchema,
	networkEnvSchema
} from './schema.ts';
import {
	EnvConfigSource,
	type ConfigIssue,
	type ConfigSource,
	type EnvRecord
} from './source.ts';

/**
 * Aggregated fail-fast configuration error (Hoplite-style report of all invalid env vars).
 */
export class ConfigValidationError extends Error {
	readonly issues: readonly ConfigIssue[];

	constructor(issues: readonly ConfigIssue[]) {
		const lines = issues.map((issue) => `  - ${issue.key}: ${issue.message}`).join('\n');
		super(
			`Invalid server configuration (${issues.length} ${issues.length === 1 ? 'error' : 'errors'}):\n${lines}`
		);
		this.name = 'ConfigValidationError';
		this.issues = Object.freeze([...issues]);
	}
}

function isConfigSource(value: ConfigSource | EnvRecord): value is ConfigSource {
	return (
		value !== null &&
		typeof value === 'object' &&
		'get' in value &&
		typeof (value as ConfigSource).get === 'function' &&
		'scoped' in value &&
		typeof (value as ConfigSource).scoped === 'function'
	);
}

function deepFreeze<T>(value: T): T {
	if (value === null || typeof value !== 'object') {
		return value;
	}
	Object.freeze(value);
	for (const key of Object.keys(value as Record<string, unknown>)) {
		deepFreeze((value as Record<string, unknown>)[key]);
	}
	return value;
}

function parseAdapters(
	source: ConfigSource,
	registry: AdapterProviderRegistry,
	issues: ConfigIssue[]
): ResolvedAdapterEntry[] {
	const entries: ResolvedAdapterEntry[] = [];

	// 1. Named multi-instance mode (KATO_ADAPTERS)
	const rawAdapters = source.get('KATO_ADAPTERS');
	if (rawAdapters) {
		const aliases = rawAdapters
			.split(',')
			.map((s) => s.trim())
			.filter(Boolean);

		if (aliases.length === 0) {
			issues.push({
				key: source.resolveKey('KATO_ADAPTERS'),
				message: 'Must declare at least one adapter alias'
			});
			return entries;
		}

		for (const alias of aliases) {
			const aliasUpper = alias.toUpperCase().replace(/[^A-Z0-9_]/g, '_');
			const scoped = source.scoped(`ADAPTER_${aliasUpper}_`);
			const rawTypeValue = scoped.get('TYPE');
			const rawType = rawTypeValue?.toLowerCase();

			let provider: AdapterProvider | undefined;
			if (rawType) {
				provider = registry.get(toProbeType(rawType));
				if (!provider) {
					issues.push({
						key: scoped.resolveKey('TYPE'),
						message: `Invalid adapter type "${rawTypeValue}" (expected one of: ${registry.getSupportedTypes().join(', ')})`
					});
					continue;
				}
			} else {
				provider = registry.inferForAlias(alias) ?? registry.getDefault();
				if (!provider) {
					issues.push({
						key: scoped.resolveKey('TYPE'),
						message: `Could not infer adapter type for "${alias}" (expected one of: ${registry.getSupportedTypes().join(', ')})`
					});
					continue;
				}
			}

			const res = provider.parseConfig({
				id: alias,
				source: scoped,
				mode: 'named'
			});
			if (!res.ok) {
				issues.push(...res.error);
			} else {
				entries.push({
					id: alias,
					type: provider.type,
					config: res.value
				});
			}
		}

		return entries;
	}

	// 2. Simple / legacy mode (KATO_ADAPTER, ADAPTER_TYPE, or auto-detect)
	const explicitKey = source.has('KATO_ADAPTER') ? 'KATO_ADAPTER' : 'ADAPTER_TYPE';
	const explicit = source.get('KATO_ADAPTER') ?? source.get('ADAPTER_TYPE');
	const defaultProvider = registry.getDefault();
	const autoDetected = registry.getAll().filter((provider) => provider.canAutoDetect?.(source));

	let providers: AdapterProvider[] = [];
	if (
		(!explicit || (defaultProvider && explicit.toLowerCase() === defaultProvider.type)) &&
		autoDetected.length > 0
	) {
		providers = autoDetected;
	} else {
		const rawList = explicit ?? defaultProvider?.type;
		if (!rawList) {
			issues.push({
				key: source.resolveKey(explicitKey),
				message: 'No adapter configured and no default adapter provider is registered'
			});
			return entries;
		}

		const tokens = rawList
			.split(',')
			.map((s) => s.trim())
			.filter(Boolean);

		for (const token of tokens) {
			const provider = registry.get(toProbeType(token.toLowerCase()));
			if (!provider) {
				issues.push({
					key: source.resolveKey(explicitKey),
					message: `Unsupported adapter "${token}" (expected one of: ${registry.getSupportedTypes().join(', ')})`
				});
				continue;
			}
			providers.push(provider);
		}
	}

	for (const provider of providers) {
		const res = provider.parseConfig({
			id: provider.type,
			source,
			mode: 'legacy'
		});
		if (!res.ok) {
			issues.push(...res.error);
		} else {
			entries.push({
				id: provider.type,
				type: provider.type,
				config: res.value
			});
		}
	}

	return entries;
}

/**
 * Pure fail-fast parser that validates the full server environment in a single pass
 * and aggregates all validation issues (Hoplite-style).
 */
export function parseServerConfig(
	sourceOrEnv: ConfigSource | EnvRecord = process.env,
	registry: AdapterProviderRegistry = adapterProviderRegistry
): Result<ServerConfig, ConfigValidationError> {
	const source = isConfigSource(sourceOrEnv) ? sourceOrEnv : new EnvConfigSource(sourceOrEnv);
	const issues: ConfigIssue[] = [];

	const networkResult = networkEnvSchema.safeParse({
		HOST: source.get('HOST'),
		PORT: source.get('PORT')
	});
	if (!networkResult.success) {
		for (const issue of networkResult.error.issues) {
			issues.push({
				key: issue.path.join('.') || 'network',
				message: issue.message
			});
		}
	}

	const authResult = authEnvSchema.safeParse({
		KATO_AUTH_ENABLED: source.get('KATO_AUTH_ENABLED'),
		KATO_AUTH_PASSWORD: source.get('KATO_AUTH_PASSWORD')
	});
	if (!authResult.success) {
		for (const issue of authResult.error.issues) {
			issues.push({
				key: issue.path.join('.') || 'auth',
				message: issue.message
			});
		}
	}

	const clientResult = clientDefaultsEnvSchema.safeParse({
		KATO_DEFAULT_LOCALE: source.get('KATO_DEFAULT_LOCALE'),
		KATO_DEFAULT_THEME: source.get('KATO_DEFAULT_THEME'),
		KATO_DEFAULT_TIME_FORMAT: source.get('KATO_DEFAULT_TIME_FORMAT'),
		KATO_DEFAULT_TIME_ZONE: source.get('KATO_DEFAULT_TIME_ZONE'),
		KATO_DEFAULT_SHOW_SECONDS: source.get('KATO_DEFAULT_SHOW_SECONDS'),
		KATO_DEFAULT_SOUND_ENABLED: source.get('KATO_DEFAULT_SOUND_ENABLED'),
		KATO_DEFAULT_NOTIFICATIONS_ENABLED: source.get('KATO_DEFAULT_NOTIFICATIONS_ENABLED'),
		KATO_DEFAULT_MARQUEE_SPEED: source.get('KATO_DEFAULT_MARQUEE_SPEED'),
		KATO_DEFAULT_SORT_MODE: source.get('KATO_DEFAULT_SORT_MODE')
	});
	if (!clientResult.success) {
		for (const issue of clientResult.error.issues) {
			issues.push({
				key: issue.path.join('.') || 'clientDefaults',
				message: issue.message
			});
		}
	}

	const adapters = parseAdapters(source, registry, issues);

	if (
		issues.length > 0 ||
		!networkResult.success ||
		!authResult.success ||
		!clientResult.success
	) {
		return { ok: false, error: new ConfigValidationError(issues) };
	}

	const config: ServerConfig = deepFreeze({
		server: {
			host: networkResult.data.HOST,
			port: networkResult.data.PORT
		},
		auth: {
			enabled: authResult.data.KATO_AUTH_ENABLED,
			password: authResult.data.KATO_AUTH_PASSWORD
		},
		adapters,
		clientDefaults: {
			locale: clientResult.data.KATO_DEFAULT_LOCALE,
			theme: clientResult.data.KATO_DEFAULT_THEME,
			timeFormat: clientResult.data.KATO_DEFAULT_TIME_FORMAT,
			timeZone: clientResult.data.KATO_DEFAULT_TIME_ZONE,
			showSeconds: clientResult.data.KATO_DEFAULT_SHOW_SECONDS,
			soundEnabled: clientResult.data.KATO_DEFAULT_SOUND_ENABLED,
			notificationsEnabled: clientResult.data.KATO_DEFAULT_NOTIFICATIONS_ENABLED,
			marqueeSpeed: clientResult.data.KATO_DEFAULT_MARQUEE_SPEED,
			sortMode: clientResult.data.KATO_DEFAULT_SORT_MODE
		}
	});

	return { ok: true, value: config };
}

/**
 * Loads and validates the immutable server configuration.
 * Throws ConfigValidationError immediately on any invalid environment variable (hard fail-fast).
 */
export function loadServerConfig(
	sourceOrEnv: ConfigSource | EnvRecord = process.env,
	registry: AdapterProviderRegistry = adapterProviderRegistry
): ServerConfig {
	const result = parseServerConfig(sourceOrEnv, registry);
	if (!result.ok) {
		throw result.error;
	}
	return result.value;
}
