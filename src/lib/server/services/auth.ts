import crypto from 'node:crypto';
import type { ServerAuthConfig } from '../../types/config.type.ts';
import { configService, type ConfigService } from './config.ts';
import { logger, type Logger } from './logger.ts';

function scryptAsync(password: string, salt: string, keylen: number): Promise<Buffer> {
	return new Promise((resolve, reject) => {
		crypto.scrypt(password, salt, keylen, (err, derivedKey) => {
			if (err) reject(err);
			else resolve(derivedKey);
		});
	});
}

/** Cryptographic salt length (16 bytes) */
const SALT_LEN = 16;
/** Scrypt derived key length (64 bytes) */
const KEY_LEN = 64;

/**
 * Handles async password hashing/verification (non-blocking scrypt),
 * authentication configuration, and HTTPS request detection.
 * Reads validated ServerAuthConfig from ConfigService (never touches process.env directly).
 */
export class AuthService {
	/** Whether authentication is active */
	private enabled = false;
	/** In-memory cached hash of the configured password */
	private configuredPasswordHash: string | null = null;
	private configured = false;
	private configuringPromise: Promise<void> | null = null;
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
	public async configure(authConfig: ServerAuthConfig): Promise<void> {
		this.enabled = authConfig.enabled;
		if (authConfig.password) {
			this.configuredPasswordHash = await this.hashPassword(authConfig.password);
			this.logger.info('Configured password hashed successfully on startup.');
		} else {
			this.configuredPasswordHash = null;
		}
		this.configured = true;
		this.configuringPromise = null;
	}

	/**
	 * Indicates whether password authentication is enabled on the server.
	 */
	public isEnabled(): boolean {
		if (!this.configured) {
			return this.config.getAuth().enabled;
		}
		return this.enabled;
	}

	/**
	 * Hashes a plaintext password asynchronously using crypto.scrypt (non-blocking).
	 * Output format: `<salt_hex>:<hash_hex>`
	 */
	public async hashPassword(password: string): Promise<string> {
		const salt = crypto.randomBytes(SALT_LEN).toString('hex');
		const derivedKey = await scryptAsync(password, salt, KEY_LEN);
		return `${salt}:${derivedKey.toString('hex')}`;
	}

	/**
	 * Verifies a submitted password against a stored `<salt_hex>:<hash_hex>` fingerprint
	 * asynchronously and in constant time (timingSafeEqual) to prevent timing attacks.
	 */
	public async verifyPassword(input: string, hash: string): Promise<boolean> {
		try {
			const [salt, originalHash] = hash.split(':');
			if (!salt || !originalHash) return false;

			const derivedKey = await scryptAsync(input, salt, KEY_LEN);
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
	public async verifyConfiguredPassword(input: string): Promise<boolean> {
		await this.ensureConfigured();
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

	private async ensureConfigured(): Promise<void> {
		if (this.configured) return;
		if (!this.configuringPromise) {
			this.configuringPromise = this.configure(this.config.getAuth());
		}
		await this.configuringPromise;
	}
}

export const authService = new AuthService();
