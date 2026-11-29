import * as z from 'zod';

export type SessionToken = string & { readonly __brand: unique symbol } & { type: 'SessionToken' };

export const sessionTokenSchema = z.uuid().refine((_): _ is SessionToken => true);

export interface Session {
	token: SessionToken;
	expiresAt: Date;
}

/** Generates a new cryptographically random SessionToken (UUID v4). */
export function generateSessionToken(): SessionToken {
	return crypto.randomUUID() as SessionToken;
}
