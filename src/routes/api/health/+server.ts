import { toHealthCheckResponseDTO } from '#lib/server/mappers';
import { dashboardService } from '#lib/server/services/dashboard';
import type { RequestHandler } from './$types';

/**
 * Lightweight health check endpoint for container orchestrators (Docker HEALTHCHECK, Kubernetes, Reverse Proxies).
 */
export const GET: RequestHandler = () => {
	const state = dashboardService.getState();
	return Response.json(toHealthCheckResponseDTO(state));
};
