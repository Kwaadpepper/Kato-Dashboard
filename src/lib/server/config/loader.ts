import type { ServerConfig } from '../../types/config.type.ts';
import type { AdapterInstanceConfig, AdapterProviderType } from '../../types/index.ts';
import type { Result } from '../utils/validation.ts';
import {
	authEnvSchema,
	clientDefaultsEnvSchema,
	DEFAULT_MOCK_COUNT,
	DEFAULT_UPTIMEKUMA_POLL_INTERVAL,
	DEFAULT_UPTIMEROBOT_POLL_INTERVAL,
	isValidHttpUrl,
	networkEnvSchema,
	optionalPositiveIntEnv,
	strictIntEnv,
	SUPPORTED_ADAPTER_TYPES
} from './schema.ts';

export type EnvRecord = Readonly<Record<string, string | undefined>>;

export type ConfigIssue = Readonly<{
	key: string;
	message: string;
}>;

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

const VALID_ADAPTER_TYPE_SET: ReadonlySet<string> = new Set<AdapterProviderType>(
	SUPPORTED_ADAPTER_TYPES
);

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

function parseAdapters(env: EnvRecord, issues: ConfigIssue[]): AdapterInstanceConfig[] {
	const configs: AdapterInstanceConfig[] = [];

	// 1. Named multi-instances mode (KATO_ADAPTERS)
	const rawAdapters = env.KATO_ADAPTERS?.trim();
	if (rawAdapters) {
		const aliases = rawAdapters
			.split(',')
			.map((s) => s.trim())
			.filter(Boolean);

		if (aliases.length === 0) {
			issues.push({
				key: 'KATO_ADAPTERS',
				message: 'Must declare at least one adapter alias'
			});
			return configs;
		}

		for (const alias of aliases) {
			const aliasUpper = alias.toUpperCase().replace(/[^A-Z0-9_]/g, '_');
			const typeKey = `ADAPTER_${aliasUpper}_TYPE`;
			const rawType = env[typeKey]?.trim().toLowerCase();

			let type: AdapterProviderType;
			if (rawType) {
				if (!VALID_ADAPTER_TYPE_SET.has(rawType)) {
					issues.push({
						key: typeKey,
						message: `Invalid adapter type "${env[typeKey]?.trim()}" (expected one of: ${SUPPORTED_ADAPTER_TYPES.join(', ')})`
					});
					continue;
				}
				type = rawType as AdapterProviderType;
			} else if (alias.toLowerCase().includes('kuma')) {
				type = 'uptimekuma';
			} else if (alias.toLowerCase().includes('robot')) {
				type = 'uptimerobot';
			} else {
				type = 'mock';
			}

			const pollKey = `ADAPTER_${aliasUpper}_POLL_INTERVAL`;
			const pollResult = optionalPositiveIntEnv(1).safeParse(env[pollKey]);
			if (!pollResult.success) {
				issues.push({ key: pollKey, message: pollResult.error.issues[0]?.message ?? 'Invalid value' });
			}
			const pollInterval = pollResult.success ? pollResult.data : undefined;

			if (type === 'mock') {
				const countKey = `ADAPTER_${aliasUpper}_COUNT`;
				const countResult = strictIntEnv(DEFAULT_MOCK_COUNT, { min: 1 }).safeParse(env[countKey]);
				if (!countResult.success) {
					issues.push({
						key: countKey,
						message: countResult.error.issues[0]?.message ?? 'Invalid value'
					});
					continue;
				}
				configs.push({
					id: alias,
					type: 'mock',
					count: countResult.data,
					...(pollInterval !== undefined ? { pollInterval } : {})
				});
			} else if (type === 'uptimerobot') {
				const apiKeyKey = `ADAPTER_${aliasUpper}_API_KEY`;
				const apiKey = env[apiKeyKey]?.trim() ?? '';
				if (!apiKey) {
					issues.push({
						key: apiKeyKey,
						message: `API key is required for uptimerobot adapter "${alias}"`
					});
					continue;
				}
				const baseUrlKey = `ADAPTER_${aliasUpper}_BASE_URL`;
				const rawBaseUrl = env[baseUrlKey]?.trim();
				if (rawBaseUrl && !isValidHttpUrl(rawBaseUrl)) {
					issues.push({
						key: baseUrlKey,
						message: `Invalid HTTP(S) URL "${rawBaseUrl}"`
					});
					continue;
				}
				configs.push({
					id: alias,
					type: 'uptimerobot',
					apiKey,
					...(rawBaseUrl ? { baseUrl: rawBaseUrl.replace(/\/$/, '') } : {}),
					pollInterval: pollInterval ?? DEFAULT_UPTIMEROBOT_POLL_INTERVAL
				});
			} else if (type === 'uptimekuma') {
				const urlKey = `ADAPTER_${aliasUpper}_URL`;
				const baseUrl = env[urlKey]?.trim() ?? '';
				if (!baseUrl || !isValidHttpUrl(baseUrl)) {
					issues.push({
						key: urlKey,
						message: baseUrl
							? `Invalid HTTP(S) URL "${baseUrl}"`
							: `Base URL is required for uptimekuma adapter "${alias}"`
					});
					continue;
				}
				const apiKey = env[`ADAPTER_${aliasUpper}_API_KEY`]?.trim();
				configs.push({
					id: alias,
					type: 'uptimekuma',
					baseUrl: baseUrl.replace(/\/$/, ''),
					apiKey: apiKey || undefined,
					pollInterval: pollInterval ?? DEFAULT_UPTIMEKUMA_POLL_INTERVAL
				});
			}
		}

		return configs;
	}

	// 2. Simple / historical mode (KATO_ADAPTER, ADAPTER_TYPE, or auto-detect)
	const explicitAdapterKey = env.KATO_ADAPTER?.trim() ? 'KATO_ADAPTER' : 'ADAPTER_TYPE';
	const explicitAdapter = (env.KATO_ADAPTER || env.ADAPTER_TYPE || '').trim();
	const rawUrKey = env.UPTIMEROBOT_API_KEY?.trim() ?? '';
	const rawKumaUrl = env.UPTIME_KUMA_URL?.trim() ?? '';

	const hasValidUrKey =
		rawUrKey.length > 0 && rawUrKey.toLowerCase() !== 'your_uptimerobot_api_key_here';
	const hasValidKumaUrl =
		rawKumaUrl.length > 0 &&
		rawKumaUrl.toLowerCase().replace(/\/$/, '') !== 'https://kuma.example.com';

	let tokens: string[];
	if (
		(!explicitAdapter || explicitAdapter.toLowerCase() === 'mock') &&
		(hasValidUrKey || hasValidKumaUrl)
	) {
		tokens = [];
		if (hasValidUrKey) tokens.push('uptimerobot');
		if (hasValidKumaUrl) tokens.push('uptimekuma');
	} else {
		const legacyAdapters = explicitAdapter || 'mock';
		tokens = legacyAdapters
			.split(',')
			.map((s) => s.trim().toLowerCase())
			.filter(Boolean);
	}

	for (const token of tokens) {
		if (!VALID_ADAPTER_TYPE_SET.has(token)) {
			issues.push({
				key: explicitAdapterKey,
				message: `Unsupported adapter "${token}" (expected one of: ${SUPPORTED_ADAPTER_TYPES.join(', ')})`
			});
			continue;
		}

		if (token === 'uptimerobot') {
			const apiKey = rawUrKey;
			if (!apiKey) {
				issues.push({
					key: 'UPTIMEROBOT_API_KEY',
					message: 'UPTIMEROBOT_API_KEY is required when uptimerobot adapter is enabled'
				});
				continue;
			}
			const pollResult = strictIntEnv(DEFAULT_UPTIMEROBOT_POLL_INTERVAL, { min: 1 }).safeParse(
				env.UPTIMEROBOT_POLL_INTERVAL
			);
			if (!pollResult.success) {
				issues.push({
					key: 'UPTIMEROBOT_POLL_INTERVAL',
					message: pollResult.error.issues[0]?.message ?? 'Invalid value'
				});
				continue;
			}
			const rawBaseUrl = env.UPTIMEROBOT_BASE_URL?.trim();
			if (rawBaseUrl && !isValidHttpUrl(rawBaseUrl)) {
				issues.push({
					key: 'UPTIMEROBOT_BASE_URL',
					message: `Invalid HTTP(S) URL "${rawBaseUrl}"`
				});
				continue;
			}
			configs.push({
				id: 'uptimerobot',
				type: 'uptimerobot',
				apiKey,
				...(rawBaseUrl ? { baseUrl: rawBaseUrl.replace(/\/$/, '') } : {}),
				pollInterval: pollResult.data
			});
		} else if (token === 'uptimekuma') {
			const baseUrl = rawKumaUrl;
			if (!baseUrl || !isValidHttpUrl(baseUrl)) {
				issues.push({
					key: 'UPTIME_KUMA_URL',
					message: baseUrl
						? `Invalid HTTP(S) URL "${baseUrl}"`
						: 'UPTIME_KUMA_URL is required when uptimekuma adapter is enabled'
				});
				continue;
			}
			const pollResult = strictIntEnv(DEFAULT_UPTIMEKUMA_POLL_INTERVAL, { min: 1 }).safeParse(
				env.UPTIME_KUMA_POLL_INTERVAL
			);
			if (!pollResult.success) {
				issues.push({
					key: 'UPTIME_KUMA_POLL_INTERVAL',
					message: pollResult.error.issues[0]?.message ?? 'Invalid value'
				});
				continue;
			}
			const apiKey = env.UPTIME_KUMA_API_KEY?.trim();
			configs.push({
				id: 'uptimekuma',
				type: 'uptimekuma',
				baseUrl: baseUrl.replace(/\/$/, ''),
				apiKey: apiKey || undefined,
				pollInterval: pollResult.data
			});
		} else if (token === 'mock') {
			const countResult = strictIntEnv(DEFAULT_MOCK_COUNT, { min: 1 }).safeParse(
				env.KATO_MOCK_COUNT
			);
			if (!countResult.success) {
				issues.push({
					key: 'KATO_MOCK_COUNT',
					message: countResult.error.issues[0]?.message ?? 'Invalid value'
				});
				continue;
			}
			configs.push({
				id: 'mock',
				type: 'mock',
				count: countResult.data
			});
		}
	}

	return configs;
}

/**
 * Pure fail-fast parser that validates the full server environment in a single pass
 * and aggregates all validation issues (Hoplite-style).
 */
export function parseServerConfig(
	env: EnvRecord = process.env
): Result<ServerConfig, ConfigValidationError> {
	const issues: ConfigIssue[] = [];

	const networkResult = networkEnvSchema.safeParse({
		HOST: env.HOST,
		PORT: env.PORT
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
		KATO_AUTH_ENABLED: env.KATO_AUTH_ENABLED,
		KATO_AUTH_PASSWORD: env.KATO_AUTH_PASSWORD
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
		KATO_DEFAULT_LOCALE: env.KATO_DEFAULT_LOCALE,
		KATO_DEFAULT_THEME: env.KATO_DEFAULT_THEME,
		KATO_DEFAULT_TIME_FORMAT: env.KATO_DEFAULT_TIME_FORMAT,
		KATO_DEFAULT_TIME_ZONE: env.KATO_DEFAULT_TIME_ZONE,
		KATO_DEFAULT_SHOW_SECONDS: env.KATO_DEFAULT_SHOW_SECONDS,
		KATO_DEFAULT_SOUND_ENABLED: env.KATO_DEFAULT_SOUND_ENABLED,
		KATO_DEFAULT_NOTIFICATIONS_ENABLED: env.KATO_DEFAULT_NOTIFICATIONS_ENABLED,
		KATO_DEFAULT_MARQUEE_SPEED: env.KATO_DEFAULT_MARQUEE_SPEED,
		KATO_DEFAULT_SORT_MODE: env.KATO_DEFAULT_SORT_MODE
	});
	if (!clientResult.success) {
		for (const issue of clientResult.error.issues) {
			issues.push({
				key: issue.path.join('.') || 'clientDefaults',
				message: issue.message
			});
		}
	}

	const adapters = parseAdapters(env, issues);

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
export function loadServerConfig(env: EnvRecord = process.env): ServerConfig {
	const result = parseServerConfig(env);
	if (!result.ok) {
		throw result.error;
	}
	return result.value;
}
