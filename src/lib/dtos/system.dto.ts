/** Response DTO returned by `GET /api/health`. */
export interface HealthCheckResponseDTO {
	status: 'ok';
	probes: number;
	source: string;
	lastUpdate: string;
	timestamp: string;
}

/** Standard JSON error DTO returned by API endpoints (400, 401, etc.). */
export interface ApiErrorDTO {
	error: string;
	details?: Record<string, string>;
}

/** Form action error DTO returned by `/login` via SvelteKit `fail()`. */
export interface LoginActionErrorDTO {
	error: true;
	errors?: Record<string, string>;
}
