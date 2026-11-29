import {
    createSession,
    isAuthEnabled,
    isSecureRequest,
    isValidSession,
    SESSION_COOKIE_NAME,
    SESSION_MAX_AGE_SECONDS,
    verifyConfiguredPassword
} from '#lib/server/auth';
import { fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';

/**
 * Access guard for /login page load.
 * Redirects to dashboard root if auth is not enabled or if
 * the user already holds a valid active session.
 */
export const load: PageServerLoad = ({ cookies }) => {
	if (!isAuthEnabled()) {
		throw redirect(303, '/');
	}

	const token = cookies.get(SESSION_COOKIE_NAME);
	if (isValidSession(token)) {
		throw redirect(303, '/');
	}

	return {};
};

/**
 * SvelteKit form action processing password login submission.
 */
export const actions: Actions = {
	default: async ({ request, cookies, url }) => {
		const formData = await request.formData();
		const password = formData.get('password');

		if (typeof password !== 'string' || !password) {
			return fail(400, { error: true });
		}

		const isValid = verifyConfiguredPassword(password);
		if (!isValid) {
			return fail(400, { error: true });
		}

		// Create random session token in memory
		const token = createSession();

		// Set secure HTTP-Only session cookie (SameSite=Strict, maxAge=30d)
		cookies.set(SESSION_COOKIE_NAME, token, {
			path: '/',
			httpOnly: true,
			sameSite: 'strict',
			secure: isSecureRequest(url, request.headers),
			maxAge: SESSION_MAX_AGE_SECONDS
		});

		throw redirect(303, '/');
	}
};
