import type { Cookies } from '@sveltejs/kit';
import { generateSessionToken, type Session } from '../../types/session.type.ts';
import { sessionCookieRequest } from '../requests/session-cookie.ts';
import { activeSessions } from '../stores/session.ts';
import { authService } from './auth.ts';

/**
 * Standardized session cookie name.
 */
export const SESSION_COOKIE_NAME = 'kato-session';

/** Session lifetime in seconds (30 days, aligned with cookie maxAge) */
export const SESSION_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;
const SESSION_TTL_MS = SESSION_MAX_AGE_SECONDS * 1000;

/** Upper bound on concurrent in-memory sessions to prevent unbounded RAM growth */
export const MAX_ACTIVE_SESSIONS = 1000;

export class SessionService {
	public hasActiveSession(cookies: Cookies, now = Date.now()): boolean {
		return this.getSessionFrom(cookies, now) !== null;
	}

	public getSessionFrom(cookies: Cookies, now = Date.now()): Session | null {
		const validation = sessionCookieRequest(cookies, SESSION_COOKIE_NAME);
		if (!validation.ok) return null;
		const session = activeSessions.get(validation.value.token) ?? null;
		return this.isValidSession(session, now) ? session : null;
	}

	/**
	 * Creates a new in-memory session and writes the HTTP-Only session cookie.
	 */
	public createSession(
		cookies: Cookies,
		url: URL,
		headers: Headers,
		now = Date.now()
	): Session {
		this.pruneExpiredSessions(now);

		while (activeSessions.size >= MAX_ACTIVE_SESSIONS) {
			const oldest = activeSessions[Symbol.iterator]().next();
			if (oldest.done) break;
			activeSessions.delete(oldest.value[0]);
		}

		const token = generateSessionToken();
		const expiresAt = new Date(now + SESSION_TTL_MS);
		const session: Session = { token, expiresAt };

		activeSessions.set(session);

		cookies.set(SESSION_COOKIE_NAME, token, {
			path: '/',
			httpOnly: true,
			sameSite: 'strict',
			secure: authService.isSecureRequest(url, headers),
			maxAge: SESSION_MAX_AGE_SECONDS
		});

		return session;
	}

	/**
	 * Invalidates the active session from the cookie and clears the cookie.
	 */
	public invalidateSession(cookies: Cookies): void {
		const validation = sessionCookieRequest(cookies, SESSION_COOKIE_NAME);
		if (validation.ok) {
			activeSessions.delete(validation.value.token);
		}
		cookies.delete(SESSION_COOKIE_NAME, { path: '/' });
	}

	public clearSessions(): void {
		activeSessions.clear();
	}

	public getActiveSessionCount(): number {
		return activeSessions.size;
	}

	private isValidSession(session: Session | null, now = Date.now()): boolean {
		if (!session) return false;
		if (session.expiresAt.getTime() <= now) {
			activeSessions.delete(session.token);
			return false;
		}
		return true;
	}

	private pruneExpiredSessions(now = Date.now()): void {
		for (const [token, session] of activeSessions) {
			if (session.expiresAt.getTime() <= now) {
				activeSessions.delete(token);
			}
		}
	}
}

export const sessionService = new SessionService();
