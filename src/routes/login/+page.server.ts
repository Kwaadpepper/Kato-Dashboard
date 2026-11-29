import { authService } from '#lib/server/services/auth';
import { sessionService } from '#lib/server/services/session';
import { fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';

/**
 * Access guard for /login page load.
 * Redirects to dashboard root if auth is not enabled or if
 * the user already holds a valid active session.
 */
export const load: PageServerLoad = ({ cookies }) => {
	if (!authService.isEnabled()) {
		throw redirect(303, '/');
	}

	if (sessionService.hasActiveSession(cookies)) {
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

		if (!authService.verifyConfiguredPassword(password)) {
			return fail(400, { error: true });
		}

		// Create session in memory and write HTTP-Only session cookie
		sessionService.createSession(cookies, url, request.headers);

		throw redirect(303, '/');
	}
};
