import type { LayoutDataDTO } from '#lib/dtos';
import { toClientSettingsDTO } from '#lib/server/mappers';
import { configService } from '#lib/server/services/config';
import type { LayoutServerLoad } from './$types';

/**
 * Exposes public client default settings projected from the startup-validated ServerConfig.
 */
export const load: LayoutServerLoad = (): LayoutDataDTO => {
	return {
		defaultSettings: toClientSettingsDTO(configService.getClientDefaults())
	};
};
