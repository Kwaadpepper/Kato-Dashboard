/** Response DTO returned by `GET /api/health`. */
export type HealthCheckResponseDTO = Readonly<{
	status: 'ok';
	probes: number;
	source: string;
	lastUpdate: string;
	timestamp: string;
}>;

/** Standard JSON error DTO returned by API endpoints (400, 401, etc.). */
export type ApiErrorDTO = Readonly<{
	error: string;
	details?: Readonly<Record<string, string>>;
}>;

/** Form action error DTO returned by `/login` via SvelteKit `fail()`. */
export type LoginActionErrorDTO = Readonly<{
	error: true;
	errors?: Readonly<Record<string, string>>;
}>;
