import type { DashboardPageDataDTO } from '#lib/dtos';
import { toDashboardStateDTO } from '#lib/server/mappers';
import { dashboardService } from '#lib/server/services/dashboard';
import type { PageServerLoad } from './$types';

/**
 * SSR load function for the dashboard.
 * Retrieves the domain snapshot from DashboardService and maps it to a DashboardStateDTO
 * for SSR hydration before the SSE connection is established.
 */
export const load: PageServerLoad = (): DashboardPageDataDTO => {
	return {
		initialState: toDashboardStateDTO(dashboardService.getState())
	};
};
