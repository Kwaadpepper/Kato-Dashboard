import crypto from 'node:crypto';

/**
 * Standardized session cookie name.
 */
export const SESSION_COOKIE_NAME = 'kato-session';

/** Session lifetime in seconds (30 days, aligned with cookie maxAge) */
export const SESSION_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;
const SESSION_TTL_MS = SESSION_MAX_AGE_SECONDS * 1000;

/** Upper bound on concurrent in-memory sessions to prevent unbounded RAM growth */
export const MAX_ACTIVE_SESSIONS = 1000;

/** Cryptographic salt length (16 bytes) */
const SALT_LEN = 16;
/** Scrypt derived key length (64 bytes) */
const KEY_LEN = 64;

/**
 * Hashes a plaintext password using crypto.scryptSync.
 * Output format: `<salt_hex>:<hash_hex>`
 *
 * @param password Plaintext password to hash
 * @returns String containing salt and derived hash
 */
export function hashPassword(password: string): string {
	const salt = crypto.randomBytes(SALT_LEN).toString('hex');
	const derivedKey = crypto.scryptSync(password, salt, KEY_LEN);
	return `${salt}:${derivedKey.toString('hex')}`;
}

/**
 * Verifies a submitted password against a stored `<salt_hex>:<hash_hex>` fingerprint
 * in constant time (timingSafeEqual) to prevent timing attacks.
 *
 * @param input Submitted plaintext password
 * @param hash  Stored `<salt_hex>:<hash_hex>` fingerprint
 * @returns true if password matches, false otherwise
 */
export function verifyPassword(input: string, hash: string): boolean {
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

// ============================================================================
// SERVER BOOT PASSWORD MANAGEMENT
// ============================================================================

/** In-memory cached hash of KATO_AUTH_PASSWORD */
let configuredPasswordHash: string | null = null;

/**
 * Initializes password hashing configured in environment.
 * Executed once during server initialization.
 */
export function initAuth(): void {
	const rawPassword = process.env.KATO_AUTH_PASSWORD;
	if (rawPassword) {
		configuredPasswordHash = hashPassword(rawPassword);
		console.log('[Auth] Configured password hashed successfully on startup.');
	} else {
		configuredPasswordHash = null;
	}
}

// Immediate initialization upon module load
initAuth();

/**
 * Indicates whether password authentication is enabled on the server.
 * Accepts 'true', '1', or 'yes' (case-insensitive, trimmed), matching config.ts.
 */
export function isAuthEnabled(env: Record<string, string | undefined> = process.env): boolean {
	const raw = env.KATO_AUTH_ENABLED?.trim().toLowerCase();
	return raw === 'true' || raw === '1' || raw === 'yes';
}

/**
 * Verifies submitted password against configured master password hash.
 */
export function verifyConfiguredPassword(input: string): boolean {
	if (!configuredPasswordHash) {
		const envPass = process.env.KATO_AUTH_PASSWORD;
		if (!envPass) return false;
		configuredPasswordHash = hashPassword(envPass);
	}
	return verifyPassword(input, configuredPasswordHash);
}

// ============================================================================
// IN-MEMORY SESSIONS (RAM)
// ============================================================================

/**
 * In-memory (RAM) registry of active session tokens mapped to their expiration timestamp (ms).
 * Complies with project rule: restart = reset, while bounding RAM via TTL and max capacity.
 */
const activeSessions = new Map<string, number>();

/**
 * Removes expired sessions from the in-memory registry.
 */
function pruneExpiredSessions(now = Date.now()): void {
	for (const [token, expiresAt] of activeSessions) {
		if (expiresAt <= now) {
			activeSessions.delete(token);
		}
	}
}

/**
 * Generates a new secure random session token (UUID v4) and registers it with a 30-day TTL.
 *
 * @param now Optional reference timestamp (ms), primarily for testing
 * @returns Created session token
 */
export function createSession(now = Date.now()): string {
	pruneExpiredSessions(now);

	while (activeSessions.size >= MAX_ACTIVE_SESSIONS) {
		const oldestToken = activeSessions.keys().next().value;
		if (!oldestToken) break;
		activeSessions.delete(oldestToken);
	}

	const token = crypto.randomUUID();
	activeSessions.set(token, now + SESSION_TTL_MS);
	return token;
}

/**
 * Verifies whether a given session token is active and not expired.
 *
 * @param token Session token to check
 * @param now   Optional reference timestamp (ms), primarily for testing
 * @returns true if valid, false otherwise
 */
export function isValidSession(token: string | undefined | null, now = Date.now()): boolean {
	if (!token) return false;
	const expiresAt = activeSessions.get(token);
	if (expiresAt === undefined) return false;
	if (expiresAt <= now) {
		activeSessions.delete(token);
		return false;
	}
	return true;
}

/**
 * Removes a session from the in-memory registry (logout).
 */
export function invalidateSession(token: string): void {
	activeSessions.delete(token);
}

/**
 * Returns the number of currently registered in-memory sessions.
 */
export function getActiveSessionCount(): number {
	return activeSessions.size;
}

/**
 * Clears all in-memory sessions (useful in test suites).
 */
export function clearSessions(): void {
	activeSessions.clear();
}

/**
 * Determines whether the incoming request arrived over HTTPS,
 * either directly or via a TLS-terminating reverse proxy.
 *
 * @param url     Request URL
 * @param headers Request headers
 * @returns true if the request is HTTPS, false otherwise
 */
export function isSecureRequest(url: URL, headers: Headers): boolean {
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
