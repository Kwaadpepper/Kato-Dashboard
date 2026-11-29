import * as z from 'zod';
import type { Brand } from './brand.type.ts';

export type SessionToken = Brand<string, 'SessionToken'>;

export const sessionTokenSchema = z.uuid().refine((_): _ is SessionToken => true);

export interface Session {
	token: SessionToken;
	expiresAt: Date;
}

/** Generates a new cryptographically random SessionToken (UUID v4). */
export function generateSessionToken(): SessionToken {
	return sessionTokenSchema.parse(crypto.randomUUID());
}
