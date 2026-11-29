import crypto from 'node:crypto';
import { logger, type Logger } from './logger.ts';

/** Cryptographic salt length (16 bytes) */
const SALT_LEN = 16;
/** Scrypt derived key length (64 bytes) */
const KEY_LEN = 64;

/**
 * Handles password hashing/verification, authentication configuration,
 * and HTTPS request detection.
 */
export class AuthService {
	/** In-memory cached hash of KATO_AUTH_PASSWORD */
	private configuredPasswordHash: string | null = null;
	private readonly logger: Logger;

	constructor(log: Logger = logger) {
		this.logger = log.withContext('Auth');
		this.init();
	}

	/**
	 * Initializes password hashing configured in environment.
	 * Executed once during server initialization.
	 */
	public init(env: Record<string, string | undefined> = process.env): void {
		const rawPassword = env.KATO_AUTH_PASSWORD;
		if (rawPassword) {
			this.configuredPasswordHash = this.hashPassword(rawPassword);
			this.logger.info('Configured password hashed successfully on startup.');
		} else {
			this.configuredPasswordHash = null;
		}
	}

	/**
	 * Indicates whether password authentication is enabled on the server.
	 * Accepts 'true', '1', or 'yes' (case-insensitive, trimmed), matching config.ts.
	 */
	public isEnabled(env: Record<string, string | undefined> = process.env): boolean {
		const raw = env.KATO_AUTH_ENABLED?.trim().toLowerCase();
		return raw === 'true' || raw === '1' || raw === 'yes';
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
	public verifyConfiguredPassword(
		input: string,
		env: Record<string, string | undefined> = process.env
	): boolean {
		if (!this.configuredPasswordHash) {
			const envPass = env.KATO_AUTH_PASSWORD;
			if (!envPass) return false;
			this.configuredPasswordHash = this.hashPassword(envPass);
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
}

export const authService = new AuthService();
