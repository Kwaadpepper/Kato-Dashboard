import type { Session, SessionToken } from '#lib/types/session.type';

class SessionStore implements Iterable<[SessionToken, Session]> {
	private readonly activeSessions: Map<SessionToken, Session> = new Map();

	get(token: SessionToken): Session | undefined {
		return this.activeSessions.get(token);
	}

	set(session: Session): void {
		this.activeSessions.set(session.token, session);
	}

	delete(token: SessionToken): boolean {
		return this.activeSessions.delete(token);
	}

	clear(): void {
		this.activeSessions.clear();
	}

	has(token: SessionToken): boolean {
		return this.activeSessions.has(token);
	}

	values(): IterableIterator<Session> {
		return this.activeSessions.values();
	}

	get size(): number {
		return this.activeSessions.size;
	}

	[Symbol.iterator](): Iterator<[SessionToken, Session]> {
		return this.activeSessions[Symbol.iterator]();
	}
}

export const activeSessions = new SessionStore();
