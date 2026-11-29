import { toLoginActionErrorDTO } from '#lib/server/mappers';
import { loginRequest } from '#lib/server/requests/login';
import { authService } from '#lib/server/services/auth';
import { loginRateLimitService } from '#lib/server/services/rate-limit';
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
 * SvelteKit form action processing password login submission with per-IP rate limiting.
 */
export const actions: Actions = {
	default: async ({ request, cookies, url, getClientAddress }) => {
		let clientKey = 'unknown';
		try {
			clientKey = getClientAddress();
		} catch {
			// Fallback if adapter does not expose client address
		}

		const rateLimit = loginRateLimitService.check(clientKey);
		if (!rateLimit.allowed) {
			return fail(
				429,
				toLoginActionErrorDTO({
					password: `Too many login attempts. Retry in ${rateLimit.retryAfterSeconds}s.`
				})
			);
		}

		const validation = loginRequest(await request.formData());
		if (!validation.ok) {
			return fail(400, toLoginActionErrorDTO(validation.error));
		}

		if (!(await authService.verifyConfiguredPassword(validation.value.password))) {
			loginRateLimitService.recordFailure(clientKey);
			return fail(400, toLoginActionErrorDTO());
		}

		loginRateLimitService.reset(clientKey);
		sessionService.createSession(cookies, url, request.headers);

		throw redirect(303, '/');
	}
};
