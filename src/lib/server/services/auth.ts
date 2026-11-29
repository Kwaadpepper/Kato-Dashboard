import crypto from 'node:crypto';
import type { ServerAuthConfig } from '../../types/config.type.ts';
import { configService, type ConfigService } from './config.ts';
import { logger, type Logger } from './logger.ts';

/** Cryptographic salt length (16 bytes) */
const SALT_LEN = 16;
/** Scrypt derived key length (64 bytes) */
const KEY_LEN = 64;

/**
 * Handles password hashing/verification, authentication configuration,
 * and HTTPS request detection.
 * Reads validated ServerAuthConfig from ConfigService (never touches process.env directly).
 */
export class AuthService {
	/** Whether authentication is active */
	private enabled = false;
	/** In-memory cached hash of the configured password */
	private configuredPasswordHash: string | null = null;
	private configured = false;
	private readonly config: Pick<ConfigService, 'getAuth'>;
	private readonly logger: Logger;

	constructor(
		config: Pick<ConfigService, 'getAuth'> = configService,
		log: Logger = logger
	) {
		this.config = config;
		this.logger = log.withContext('Auth');
	}

	/**
	 * Applies validated ServerAuthConfig (called once at server startup in hooks.server.ts).
	 */
	public configure(authConfig: ServerAuthConfig): void {
		this.enabled = authConfig.enabled;
		if (authConfig.password) {
			this.configuredPasswordHash = this.hashPassword(authConfig.password);
			this.logger.info('Configured password hashed successfully on startup.');
		} else {
			this.configuredPasswordHash = null;
		}
		this.configured = true;
	}

	/**
	 * Indicates whether password authentication is enabled on the server.
	 */
	public isEnabled(): boolean {
		this.ensureConfigured();
		return this.enabled;
	}

	/**
	 * Hashes a plaintext password using crypto.scryptSync.
	 * Output format: `<salt_hex>:<hash_hex>`
	 */
	public hashPassword(password: string): string {
		const salt = crypto.randomBytes(SALT_LEN).toString('hex');
		const derivedKey = crypto.scryptSync(password, salt, KEY_LEN);
		return `${salt}:${derivedKey.toString('hex')}`;
	}

	/**
	 * Verifies a submitted password against a stored `<salt_hex>:<hash_hex>` fingerprint
	 * in constant time (timingSafeEqual) to prevent timing attacks.
	 */
	public verifyPassword(input: string, hash: string): boolean {
		try {
			const [salt, originalHash] = hash.split(':');
			if (!salt || !originalHash) return false;

			const derivedKey = crypto.scryptSync(input, salt, KEY_LEN);
			const originalBuffer = Buffer.from(originalHash, 'hex');

			if (derivedKey.length !== originalBuffer.length) {
				return false;
			}

			return crypto.timingSafeEqual(derivedKey, originalBuffer);
		} catch {
			return false;
		}
	}

	/**
	 * Verifies submitted password against the configured master password hash.
	 */
	public verifyConfiguredPassword(input: string): boolean {
		this.ensureConfigured();
		if (!this.configuredPasswordHash) {
			return false;
		}
		return this.verifyPassword(input, this.configuredPasswordHash);
	}

	/**
	 * Determines whether the incoming request arrived over HTTPS,
	 * either directly or via a TLS-terminating reverse proxy.
	 */
	public isSecureRequest(url: URL, headers: Headers): boolean {
		if (url.protocol === 'https:') {
			return true;
		}

		const forwardedProto = headers.get('x-forwarded-proto');
		if (!forwardedProto) {
			return false;
		}

		const firstProto = forwardedProto.split(',')[0]?.trim().toLowerCase();
		return firstProto === 'https';
	}

	private ensureConfigured(): void {
		if (!this.configured) {
			this.configure(this.config.getAuth());
		}
	}
}

export const authService = new AuthService();
