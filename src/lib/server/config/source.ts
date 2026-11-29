/**
 * Read-only environment variable dictionary.
 */
export type EnvRecord = Readonly<Record<string, string | undefined>>;

/**
 * Structured configuration validation issue tied to a resolved key.
 */
export type ConfigIssue = Readonly<{
	key: string;
	message: string;
}>;

/**
 * Queryable configuration source abstraction supporting prefix scoping.
 */
export interface ConfigSource {
	/** Returns the trimmed non-empty string value for `key`, or `undefined` if missing/blank. */
	get(key: string): string | undefined;
	/** Returns `true` when `get(key)` is defined. */
	has(key: string): boolean;
	/** Returns a new ConfigSource scoped under `prefix` concatenated onto the current prefix. */
	scoped(prefix: string): ConfigSource;
	/** Returns the full underlying key name including any active prefix. */
	resolveKey(key: string): string;
}

/**
 * ConfigSource backed by an EnvRecord (e.g. `process.env`) with optional key prefixing.
 */
export class EnvConfigSource implements ConfigSource {
	private readonly env: EnvRecord;
	private readonly prefix: string;

	constructor(env: EnvRecord, prefix = '') {
		this.env = env;
		this.prefix = prefix;
	}

	resolveKey(key: string): string {
		return `${this.prefix}${key}`;
	}

	get(key: string): string | undefined {
		const raw = this.env[this.resolveKey(key)];
		if (raw === undefined) return undefined;
		const trimmed = raw.trim();
		return trimmed.length > 0 ? trimmed : undefined;
	}

	has(key: string): boolean {
		return this.get(key) !== undefined;
	}

	scoped(prefix: string): ConfigSource {
		return new EnvConfigSource(this.env, `${this.prefix}${prefix}`);
	}
}
