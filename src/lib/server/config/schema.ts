import * as z from 'zod';
import type { ClientDefaultsConfig } from '../../types/config.type.ts';
import type {
	AdapterProviderType,
	MarqueeSpeed,
	SortMode,
	SupportedLocale,
	Theme,
	TimeFormat
} from '../../types/index.ts';

/**
 * Strict immutable defaults applied when optional environment variables are absent or empty.
 */
export const DEFAULT_CLIENT_SETTINGS: ClientDefaultsConfig = Object.freeze({
	locale: 'en',
	theme: 'dark',
	timeFormat: '24h',
	timeZone: 'local',
	showSeconds: true,
	soundEnabled: false,
	notificationsEnabled: false,
	marqueeSpeed: 'slow',
	sortMode: 'smart'
});

export const DEFAULT_SERVER_HOST = '0.0.0.0';
export const DEFAULT_SERVER_PORT = 3000;
export const DEFAULT_MOCK_COUNT = 50;
export const DEFAULT_UPTIMEROBOT_POLL_INTERVAL = 30_000;
export const DEFAULT_UPTIMEKUMA_POLL_INTERVAL = 60_000;

export const SUPPORTED_LOCALES = ['en', 'fr'] as const satisfies readonly SupportedLocale[];
export const SUPPORTED_THEMES = ['dark', 'light', 'amoled', 'auto'] as const satisfies readonly Theme[];
export const SUPPORTED_TIME_FORMATS = ['24h', '12h'] as const satisfies readonly TimeFormat[];
export const SUPPORTED_MARQUEE_SPEEDS = ['slow', 'normal', 'fast'] as const satisfies readonly MarqueeSpeed[];
export const SUPPORTED_SORT_MODES = ['smart', 'alpha', 'group'] as const satisfies readonly SortMode[];
export const SUPPORTED_ADAPTER_TYPES = [
	'mock',
	'uptimerobot',
	'uptimekuma'
] as const satisfies readonly AdapterProviderType[];

/**
 * Strict boolean env parser:
 * - absent / blank -> defaultValue
 * - true/1/yes -> true
 * - false/0/no -> false
 * - anything else -> validation error
 */
export function strictBooleanEnv(defaultValue: boolean) {
	return z.string().optional().transform((raw, ctx) => {
		const trimmed = raw?.trim();
		if (!trimmed) return defaultValue;
		const lower = trimmed.toLowerCase();
		if (lower === 'true' || lower === '1' || lower === 'yes') return true;
		if (lower === 'false' || lower === '0' || lower === 'no') return false;
		ctx.addIssue({
			code: 'custom',
			message: `Invalid boolean "${trimmed}" (expected true, false, 1, 0, yes, or no)`
		});
		return z.NEVER;
	});
}

/**
 * Strict case-insensitive enum env parser:
 * - absent / blank -> defaultValue
 * - invalid value -> validation error
 */
export function strictEnumEnv<const T extends readonly [string, ...string[]]>(
	values: T,
	defaultValue: T[number]
) {
	const allowed = new Set<string>(values);
	return z.string().optional().transform((raw, ctx): T[number] => {
		const trimmed = raw?.trim();
		if (!trimmed) return defaultValue;
		const lower = trimmed.toLowerCase();
		if (allowed.has(lower)) return lower as T[number];
		ctx.addIssue({
			code: 'custom',
			message: `Invalid value "${trimmed}" (expected one of: ${values.join(', ')})`
		});
		return z.NEVER;
	});
}

/**
 * Strict positive integer env parser with inclusive bounds.
 */
export function strictIntEnv(
	defaultValue: number,
	bounds: { min: number; max?: number } = { min: 1 }
) {
	return z.string().optional().transform((raw, ctx): number => {
		const trimmed = raw?.trim();
		if (!trimmed) return defaultValue;
		if (!/^-?\d+$/.test(trimmed)) {
			ctx.addIssue({
				code: 'custom',
				message: `Invalid integer "${trimmed}"`
			});
			return z.NEVER;
		}
		const parsed = Number.parseInt(trimmed, 10);
		if (parsed < bounds.min || (bounds.max !== undefined && parsed > bounds.max)) {
			const range = bounds.max !== undefined ? `${bounds.min}..${bounds.max}` : `>= ${bounds.min}`;
			ctx.addIssue({
				code: 'custom',
				message: `Value ${parsed} out of range (expected ${range})`
			});
			return z.NEVER;
		}
		return parsed;
	});
}

/**
 * Strict optional positive integer env parser (returns undefined when absent/blank).
 */
export function optionalPositiveIntEnv(min = 1) {
	return z.string().optional().transform((raw, ctx): number | undefined => {
		const trimmed = raw?.trim();
		if (!trimmed) return undefined;
		if (!/^-?\d+$/.test(trimmed)) {
			ctx.addIssue({
				code: 'custom',
				message: `Invalid integer "${trimmed}"`
			});
			return z.NEVER;
		}
		const parsed = Number.parseInt(trimmed, 10);
		if (parsed < min) {
			ctx.addIssue({
				code: 'custom',
				message: `Value ${parsed} out of range (expected >= ${min})`
			});
			return z.NEVER;
		}
		return parsed;
	});
}

/**
 * Validates 'local', 'UTC', or any valid IANA timezone supported by Intl.DateTimeFormat.
 */
export function isValidTimeZone(value: string): boolean {
	if (value === 'local' || value === 'UTC') return true;
	try {
		Intl.DateTimeFormat(undefined, { timeZone: value });
		return true;
	} catch {
		return false;
	}
}

export const strictTimeZoneEnv = z.string().optional().transform((raw, ctx): string => {
	const trimmed = raw?.trim();
	if (!trimmed) return DEFAULT_CLIENT_SETTINGS.timeZone;
	if (isValidTimeZone(trimmed)) return trimmed;
	ctx.addIssue({
		code: 'custom',
		message: `Invalid timezone "${trimmed}" (expected "local", "UTC", or a valid IANA timezone)`
	});
	return z.NEVER;
});

/**
 * Validates an HTTP or HTTPS URL string.
 */
export function isValidHttpUrl(value: string): boolean {
	try {
		const parsed = new URL(value);
		return parsed.protocol === 'http:' || parsed.protocol === 'https:';
	} catch {
		return false;
	}
}

export const clientDefaultsEnvSchema = z.object({
	KATO_DEFAULT_LOCALE: strictEnumEnv(SUPPORTED_LOCALES, DEFAULT_CLIENT_SETTINGS.locale),
	KATO_DEFAULT_THEME: strictEnumEnv(SUPPORTED_THEMES, DEFAULT_CLIENT_SETTINGS.theme),
	KATO_DEFAULT_TIME_FORMAT: strictEnumEnv(SUPPORTED_TIME_FORMATS, DEFAULT_CLIENT_SETTINGS.timeFormat),
	KATO_DEFAULT_TIME_ZONE: strictTimeZoneEnv,
	KATO_DEFAULT_SHOW_SECONDS: strictBooleanEnv(DEFAULT_CLIENT_SETTINGS.showSeconds),
	KATO_DEFAULT_SOUND_ENABLED: strictBooleanEnv(DEFAULT_CLIENT_SETTINGS.soundEnabled),
	KATO_DEFAULT_NOTIFICATIONS_ENABLED: strictBooleanEnv(
		DEFAULT_CLIENT_SETTINGS.notificationsEnabled
	),
	KATO_DEFAULT_MARQUEE_SPEED: strictEnumEnv(
		SUPPORTED_MARQUEE_SPEEDS,
		DEFAULT_CLIENT_SETTINGS.marqueeSpeed
	),
	KATO_DEFAULT_SORT_MODE: strictEnumEnv(SUPPORTED_SORT_MODES, DEFAULT_CLIENT_SETTINGS.sortMode)
});

export const networkEnvSchema = z.object({
	HOST: z.string().optional().transform((raw) => {
		const trimmed = raw?.trim();
		return trimmed && trimmed.length > 0 ? trimmed : DEFAULT_SERVER_HOST;
	}),
	PORT: strictIntEnv(DEFAULT_SERVER_PORT, { min: 1, max: 65_535 })
});

export const authEnvSchema = z
	.object({
		KATO_AUTH_ENABLED: strictBooleanEnv(false),
		KATO_AUTH_PASSWORD: z.string().optional().transform((raw) => {
			const trimmed = raw?.trim();
			return trimmed && trimmed.length > 0 ? trimmed : null;
		})
	})
	.superRefine((val, ctx) => {
		if (val.KATO_AUTH_ENABLED && !val.KATO_AUTH_PASSWORD) {
			ctx.addIssue({
				code: 'custom',
				path: ['KATO_AUTH_PASSWORD'],
				message: 'KATO_AUTH_PASSWORD is required when KATO_AUTH_ENABLED is true'
			});
		}
	});
