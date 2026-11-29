import type { Cookies } from '@sveltejs/kit';
import * as z from 'zod';
import { sessionTokenSchema } from '../../types/session.type.ts';
import { validateWith } from '../utils/validation.ts';

const sessionCookieSchema = z.object({
	token: sessionTokenSchema
});

export function sessionCookieRequest(cookies: Cookies, cookieName: string) {
	return validateWith(sessionCookieSchema)({
		token: cookies.get(cookieName)
	});
}
