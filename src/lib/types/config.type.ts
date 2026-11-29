import type { AdapterInstanceConfig, ClientDefaultSettings } from './index.ts';

/**
 * Immutable HTTP server binding configuration.
 */
export type ServerNetworkConfig = Readonly<{
	host: string;
	port: number;
}>;

/**
 * Immutable server-side authentication configuration.
 * Never exposed directly to the client.
 */
export type ServerAuthConfig = Readonly<{
	enabled: boolean;
	password: string | null;
}>;

/**
 * Immutable public client default settings (safe to map to ClientSettingsDTO).
 */
export type ClientDefaultsConfig = Readonly<ClientDefaultSettings>;

/**
 * Root immutable server configuration built and validated once at startup (fail-fast).
 */
export type ServerConfig = Readonly<{
	server: ServerNetworkConfig;
	auth: ServerAuthConfig;
	adapters: readonly AdapterInstanceConfig[];
	clientDefaults: ClientDefaultsConfig;
}>;
